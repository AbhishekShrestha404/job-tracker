import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import PDFDocument from 'pdfkit';
import User from '../src/models/User.js';
import Resume from '../src/models/Resume.js';
import { detectResumeType, extractResumeText, extractResumeTextWithTimeout, PDF } from '../src/services/resumeExtraction.js';
import { AI_POLICY_VERSION } from '../src/services/aiPolicy.js';

test('PDF extraction accepts valid content and rejects unusable files', async () => {
    const doc = new PDFDocument();
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    const completed = new Promise((resolve) => doc.on('end', resolve));
    doc.text('Software engineer with ten years of experience delivering reliable systems and leading technical projects. '.repeat(3));
    doc.end();
    await completed;
    const buffer = Buffer.concat(chunks);
    assert.equal(detectResumeType(buffer), PDF);
    assert.match(await extractResumeText(buffer, PDF), /Software engineer/);
    assert.match(await extractResumeTextWithTimeout(buffer, PDF), /Software engineer/);
    assert.equal(detectResumeType(Buffer.from('not a document')), null);
    await assert.rejects(() => extractResumeText(Buffer.from('not a document'), PDF));
});

test('resume and consent routes require authentication and own records', async (t) => {
    process.env.JWT_SECRET = 'resume-route-test-secret';
    process.env.CLIENT_URL = 'http://localhost:5173';
    const { default: app } = await import('../src/app.js');
    const server = await new Promise((resolve) => { const instance = app.listen(0, () => resolve(instance)); });
    const originalUser = User.findById;
    const originalFind = Resume.findOne;
    const originalList = Resume.find;
    t.after(() => { server.close(); User.findById = originalUser; Resume.findOne = originalFind; Resume.find = originalList; });
    const ownId = '507f1f77bcf86cd799439041';
    const otherId = '507f1f77bcf86cd799439042';
    const resumeId = '507f1f77bcf86cd799439043';
    const user = { _id: ownId, sessionVersion: 0, aiPolicyConsent: null, async save() {} };
    User.findById = async (id) => id === ownId ? user : null;
    Resume.findOne = async (filter) => filter.user === ownId && filter._id === resumeId ? { _id: resumeId, name: 'cv.pdf', processingStatus: 'ready' } : null;
    Resume.find = () => ({ sort: async () => [] });
    const base = `http://127.0.0.1:${server.address().port}`;
    const token = (id) => jwt.sign({ id, ver: 0 }, process.env.JWT_SECRET);
    const request = (path, method = 'GET', body, id = ownId) => fetch(`${base}/api${path}`, { method,
        headers: { Origin: 'http://localhost:5173', ...(id ? { Authorization: `Bearer ${token(id)}` } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.equal((await request('/resumes', 'GET', null, null)).status, 401);
    assert.equal((await request(`/resumes/${resumeId}/file`, 'GET', null, otherId)).status, 401);
    assert.equal((await request(`/resumes/${otherId}/file`)).status, 404);
    assert.equal((await request(`/resumes/${otherId}`, 'PATCH', { name: 'stolen' })).status, 404);
    assert.equal((await request('/resumes')).status, 200);
    assert.equal((await request('/ai/policy/accept', 'POST', { version: 'old', accepted: true })).status, 400);
    const accepted = await request('/ai/policy/accept', 'POST', { version: AI_POLICY_VERSION, accepted: true });
    assert.equal(accepted.status, 200);
    assert.equal(user.aiPolicyConsent.version, AI_POLICY_VERSION);
    assert.ok(user.aiPolicyConsent.acceptedAt instanceof Date);
});

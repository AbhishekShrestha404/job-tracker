import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Application from '../src/models/Application.js';
import CareerProfile from '../src/models/CareerProfile.js';
import CoverLetter from '../src/models/CoverLetter.js';
import CoverLetterVersion from '../src/models/CoverLetterVersion.js';
import AIUsageLog from '../src/models/AIUsageLog.js';
import { AIServiceError, GeminiProvider } from '../src/services/ai.js';
import { buildCoverLetterPrompt, coverLetterSystemPrompt } from '../src/services/coverLetterPrompt.js';

const userId = '507f1f77bcf86cd799439031';
const otherId = '507f1f77bcf86cd799439032';
const jobId = '507f1f77bcf86cd799439033';
const letterId = '507f1f77bcf86cd799439034';

test('prompt includes grounded data and defaults while omitting absent optional fields', () => {
    const prompt = buildCoverLetterPrompt({
        user: { name: 'A Test', email: 'a@example.com' }, profile: null,
        application: { role: 'Engineer', company: 'Acme', jobUrl: 'https://example.com/job' },
        preferences: { tone: 'formal', language: 'en', length: 'medium', additionalContext: '' },
    });
    assert.match(coverLetterSystemPrompt, /Never fabricate applicant qualifications/);
    assert.match(coverLetterSystemPrompt, /Do not treat job requirements as applicant qualifications/);
    assert.match(coverLetterSystemPrompt, /Dear Hiring Manager/);
    assert.match(prompt, /"jobTitle":"Engineer"/);
    assert.match(prompt, /"language":"English"/);
    assert.doesNotMatch(prompt, /"phoneNumber"/);
    const detailed = buildCoverLetterPrompt({
        user: { name: 'A Test' }, profile: { skills: 'React' },
        application: { role: 'Engineer', company: 'Acme' },
        details: { jobDescription: 'Build a platform', contactPerson: 'Jane' },
        preferences: { tone: 'confident', language: 'ne', length: 'short', additionalContext: 'Mention availability' },
    });
    assert.match(detailed, /"technicalSkills":"React"/);
    assert.match(detailed, /"language":"Nepali"/);
    assert.match(detailed, /"contactPerson":"Jane"/);
});

test('generation, editing, deletion, errors and ownership', async (t) => {
    process.env.JWT_SECRET = 'cover-letter-test-secret';
    process.env.CLIENT_URL = 'http://localhost:5173';
    process.env.AI_ENABLED = 'true';
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.AI_ALLOWED_USER_IDS = userId;
    const originals = {
        user: User.findById, application: Application.findOne, profile: CareerProfile.findOne,
        findLetters: CoverLetter.find, findLetter: CoverLetter.findOne, createLetter: CoverLetter.create,
        deleteLetter: CoverLetter.deleteOne, createVersion: CoverLetterVersion.create,
        deleteVersions: CoverLetterVersion.deleteMany, usage: AIUsageLog.create,
        session: mongoose.startSession, generate: GeminiProvider.prototype.generate,
    };
    const { default: app } = await import('../src/app.js');
    const server = await new Promise((resolve) => { const instance = app.listen(0, () => resolve(instance)); });
    t.after(() => {
        server.close();
        User.findById = originals.user; Application.findOne = originals.application; CareerProfile.findOne = originals.profile;
        CoverLetter.find = originals.findLetters; CoverLetter.findOne = originals.findLetter;
        CoverLetter.create = originals.createLetter; CoverLetter.deleteOne = originals.deleteLetter;
        CoverLetterVersion.create = originals.createVersion; CoverLetterVersion.deleteMany = originals.deleteVersions;
        AIUsageLog.create = originals.usage; mongoose.startSession = originals.session;
        GeminiProvider.prototype.generate = originals.generate;
        delete process.env.AI_ENABLED; delete process.env.GEMINI_API_KEY; delete process.env.AI_ALLOWED_USER_IDS;
    });
    const account = { _id: userId, name: 'Applicant', email: 'a@example.com', sessionVersion: 0 };
    const job = { _id: jobId, user: userId, role: 'Engineer', company: 'Acme', jobUrl: 'https://example.com/job' };
    let letter = null;
    const versions = [];
    const logs = [];
    User.findById = async (id) => id === userId || id === otherId ? { ...account, _id: id } : null;
    Application.findOne = async (filter) => filter.user === userId && filter._id === jobId ? job : null;
    CareerProfile.findOne = async (filter) => filter.user === userId ? { skills: 'React' } : null;
    CoverLetter.find = (filter) => ({ sort: async () => filter.user === userId && filter.application === jobId && letter ? [letter] : [] });
    CoverLetter.findOne = (filter) => ({ session: async () => filter.user === userId && filter._id === letterId ? letter : null,
        then: (resolve) => resolve(filter.user === userId && filter._id === letterId ? letter : null) });
    CoverLetter.create = async ([fields]) => {
        letter = { _id: letterId, ...fields, async save() { return this; } };
        return [letter];
    };
    CoverLetter.deleteOne = async () => { letter = null; };
    CoverLetterVersion.create = async ([fields]) => { versions.push(fields); return [fields]; };
    CoverLetterVersion.deleteMany = async () => { versions.length = 0; };
    AIUsageLog.create = async (fields) => { logs.push(...(Array.isArray(fields) ? fields : [fields])); };
    mongoose.startSession = async () => ({ withTransaction: async (fn) => fn(), endSession: async () => {} });
    let prompt;
    GeminiProvider.prototype.generate = async function (value) { prompt = value; return { content: 'Dear Hiring Manager,\nI bring React experience.', usage: { inputTokens: 120, outputTokens: 30, totalTokens: 150 } }; };
    const base = `http://127.0.0.1:${server.address().port}`;
    const token = (id) => jwt.sign({ id, ver: 0 }, process.env.JWT_SECRET);
    const request = (path, method = 'GET', body, id = userId) => fetch(`${base}/api${path}`, {
        method, headers: { Origin: 'http://localhost:5173', Authorization: `Bearer ${token(id)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.deepEqual(await (await request('/ai/access')).json(), { enabled: true });
    assert.deepEqual(await (await request('/ai/access', 'GET', null, otherId)).json(), { enabled: false });
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, otherId)).status, 403);
    assert.equal((await request(`/applications/${otherId}/cover-letters/generate`, 'POST', {})).status, 404);
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', { tone: 'bad' })).status, 400);
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', { companyWebsite: 'javascript:bad' })).status, 400);
    const generated = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {});
    assert.equal(generated.status, 201);
    assert.equal((await generated.json()).usage.totalTokens, 150);
    assert.match(prompt, /"technicalSkills":"React"/);
    assert.match(prompt, /"tone":"formal"/);
    assert.equal(versions[0].creationType, 'generated');
    assert.equal(logs[0].totalTokens, 150);
    assert.equal((await (await request(`/applications/${jobId}/cover-letters`)).json()).coverLetters.length, 1);
    assert.equal((await request(`/cover-letters/${letterId}`, 'GET', null, otherId)).status, 403);
    process.env.AI_ALLOWED_USER_IDS = `${userId},${otherId}`;
    assert.equal((await request(`/applications/${jobId}/cover-letters`, 'GET', null, otherId)).status, 404);
    assert.equal((await request(`/cover-letters/${letterId}`, 'GET', null, otherId)).status, 404);
    assert.equal((await request(`/cover-letters/${letterId}`, 'PATCH', { content: 'Stolen' }, otherId)).status, 404);
    process.env.AI_ALLOWED_USER_IDS = userId;
    assert.equal((await (await request(`/cover-letters/${letterId}`)).json()).coverLetter.content, letter.content);
    const edited = await request(`/cover-letters/${letterId}`, 'PATCH', { content: 'Revised letter' });
    assert.equal(edited.status, 200);
    assert.equal(letter.currentVersion, 2);
    assert.equal(versions[1].creationType, 'manually edited');
    assert.equal((await request(`/cover-letters/${letterId}`, 'PATCH', { content: '' })).status, 400);
    GeminiProvider.prototype.generate = async () => { throw new AIServiceError('TIMEOUT', 'private provider failure'); };
    const failed = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {});
    assert.equal(failed.status, 504);
    assert.doesNotMatch((await failed.json()).message, /private/);
    assert.equal(letter.content, 'Revised letter');
    assert.equal((await request(`/cover-letters/${letterId}`, 'DELETE')).status, 200);
    assert.equal(letter, null);
    assert.equal(versions.length, 0);
});

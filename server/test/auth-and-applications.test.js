import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import User from '../src/models/User.js';
import Application from '../src/models/Application.js';
import CareerProfile from '../src/models/CareerProfile.js';
import CoverLetter from '../src/models/CoverLetter.js';
import CoverLetterVersion from '../src/models/CoverLetterVersion.js';
import AIUsageLog from '../src/models/AIUsageLog.js';
import CreditBalance from '../src/models/CreditBalance.js';
import CreditTransaction from '../src/models/CreditTransaction.js';
import AIRequest from '../src/models/AIRequest.js';
import Resume from '../src/models/Resume.js';

process.env.JWT_SECRET = 'test-secret-for-api-route-checks';
process.env.CLIENT_URL = 'http://localhost:5173';
const { default: app } = await import('../src/app.js');

test('authentication, validation, and ownership boundaries', async (t) => {
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, () => resolve(instance));
    });
    t.after(() => server.close());
    const base = `http://127.0.0.1:${server.address().port}`;
    const originals = {
        create: User.create,
        findById: User.findById,
        findByIdAndUpdate: User.findByIdAndUpdate,
        findOneUser: User.findOne,
        findOne: Application.findOne,
        createApplication: Application.create,
        deleteApplication: Application.findOneAndDelete,
        bulkWrite: Application.bulkWrite,
        verifyIdToken: OAuth2Client.prototype.verifyIdToken,
        updateOne: User.updateOne,
        deleteOne: User.deleteOne,
        deleteMany: Application.deleteMany,
        extraDeletes: [CareerProfile, CoverLetter, CoverLetterVersion, AIUsageLog, CreditBalance, CreditTransaction, AIRequest].map((model) => [model, model.deleteMany]),
        findLetters: CoverLetter.find,
        deleteLetters: CoverLetter.deleteMany,
        deleteLetterVersions: CoverLetterVersion.deleteMany,
        findResumes: Resume.find,
        deleteResumes: Resume.deleteMany,
    };
    t.after(() => {
        User.create = originals.create;
        User.findById = originals.findById;
        User.findByIdAndUpdate = originals.findByIdAndUpdate;
        User.findOne = originals.findOneUser;
        Application.findOne = originals.findOne;
        Application.create = originals.createApplication;
        Application.findOneAndDelete = originals.deleteApplication;
        Application.bulkWrite = originals.bulkWrite;
        OAuth2Client.prototype.verifyIdToken = originals.verifyIdToken;
        User.updateOne = originals.updateOne;
        User.deleteOne = originals.deleteOne;
        Application.deleteMany = originals.deleteMany;
        for (const [model, method] of originals.extraDeletes) model.deleteMany = method;
        CoverLetter.find = originals.findLetters;
        CoverLetter.deleteMany = originals.deleteLetters;
        CoverLetterVersion.deleteMany = originals.deleteLetterVersions;
        Resume.find = originals.findResumes;
        Resume.deleteMany = originals.deleteResumes;
    });

    const account = {
        _id: '507f1f77bcf86cd799439011',
        name: 'Test User', email: 'test@example.com', provider: 'password', sessionVersion: 0,
    };
    User.create = async () => account;
    User.findOne = async () => null;
    User.findById = async () => account;
    const request = (path, options = {}) => fetch(`${base}${path}`, {
        ...options,
        headers: {
            Origin: 'http://localhost:5173',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers,
        },
    });

    const register = await request('/api/auth/register', {
        method: 'POST', body: JSON.stringify({ name: 'Test User', email: account.email, password: 'password123' }),
    });
    assert.equal(register.status, 201);
    const cookie = register.headers.get('set-cookie');
    assert.match(cookie, /jt_session=/);
    assert.match(cookie, /httponly/i);
    assert.equal((await register.json()).token, undefined);
    const session = cookie.split(';')[0];

    const me = await request('/api/auth/me', { headers: { Cookie: session } });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.email, account.email);
    const unsentVerification = await request('/api/auth/verification/send', { method: 'POST', headers: { Cookie: session } });
    assert.equal(unsentVerification.status, 503);
    assert.match((await unsentVerification.json()).message, /not configured/);

    const suspendPath = '/api/admin/users/507f1f77bcf86cd799439013/ai-access';
    const forbiddenAdmin = await request(suspendPath, { method: 'PATCH', headers: { Cookie: session }, body: JSON.stringify({ suspended: true }) });
    assert.equal(forbiddenAdmin.status, 403);
    process.env.AI_ADMIN_USER_IDS = account._id;
    let adminUpdate;
    User.findByIdAndUpdate = async (id, update) => {
        adminUpdate = { id, update };
        return { _id: id, aiAccessSuspendedAt: update.$set.aiAccessSuspendedAt };
    };
    const suspended = await request(suspendPath, { method: 'PATCH', headers: { Cookie: session }, body: JSON.stringify({ suspended: true }) });
    assert.equal(suspended.status, 200);
    assert.ok(adminUpdate.update.$set.aiAccessSuspendedAt instanceof Date);
    assert.equal((await suspended.json()).suspended, true);
    const restored = await request(suspendPath, { method: 'PATCH', headers: { Cookie: session }, body: JSON.stringify({ suspended: false }) });
    assert.equal((await restored.json()).suspended, false);
    delete process.env.AI_ADMIN_USER_IDS;

    const noSession = await request('/api/applications');
    assert.equal(noSession.status, 401);

    const invalidVersion = jwt.sign({ id: account._id, ver: 1 }, process.env.JWT_SECRET);
    const expiredSession = await request('/api/auth/me', { headers: { Authorization: `Bearer ${invalidVersion}` } });
    assert.equal(expiredSession.status, 401);

    const requiredFields = await request('/api/applications', {
        method: 'POST', headers: { Cookie: session },
        body: JSON.stringify({ company: 'Acme', role: 'Engineer' }),
    });
    assert.equal(requiredFields.status, 400);
    assert.match((await requiredFields.json()).message, /Job URL/);

    const invalidStatus = await request('/api/applications', {
        method: 'POST', headers: { Cookie: session },
        body: JSON.stringify({ company: 'Acme', role: 'Engineer', jobUrl: 'https://example.com', deadline: '2026-12-01', status: 'invalid' }),
    });
    assert.equal(invalidStatus.status, 400);

    const record = {
        _id: '507f1f77bcf86cd799439012',
        user: account._id,
        status: 'applied',
        set(fields) { Object.assign(this, fields); },
        async save() { return this; },
    };
    Application.findOne = (filter) => filter._id
        ? Promise.resolve(filter.user === account._id && filter._id === record._id ? record : null)
        : { sort: () => ({ select: async () => null }) };
    Application.create = async (fields) => { Object.assign(record, fields); return record; };
    const created = await request('/api/applications', {
        method: 'POST', headers: { Cookie: session },
        body: JSON.stringify({ company: 'Acme', role: 'Engineer', jobUrl: 'https://example.com/job', deadline: '2026-12-01' }),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).application.status, 'applied');
    assert.equal(String(record.user), account._id);

    const changed = await request(`/api/applications/${record._id}`, {
        method: 'PATCH', headers: { Cookie: session },
        body: JSON.stringify({ status: 'interview' }),
    });
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).application.status, 'interview');
    assert.equal(record.status, 'interview');

    let reorderFilters;
    Application.bulkWrite = async (operations) => { reorderFilters = operations.map((op) => op.updateOne.filter); };
    const reordered = await request('/api/applications/reorder', {
        method: 'PATCH', headers: { Cookie: session },
        body: JSON.stringify({ items: [{ id: record._id, status: 'offer', position: 0 }] }),
    });
    assert.equal(reordered.status, 200);
    assert.equal(String(reorderFilters[0].user), account._id);

    Application.findOneAndDelete = async (filter) => filter.user === account._id && filter._id === record._id ? record : null;
    let deletedLetterFilter;
    let deletedVersionFilter;
    CoverLetter.find = () => ({ select: async () => [{ _id: '507f1f77bcf86cd799439099' }] });
    CoverLetter.deleteMany = async (filter) => { deletedLetterFilter = filter; };
    CoverLetterVersion.deleteMany = async (filter) => { deletedVersionFilter = filter; };
    const deleted = await request(`/api/applications/${record._id}`, { method: 'DELETE', headers: { Cookie: session } });
    assert.equal(deleted.status, 200);
    assert.equal(String(deletedLetterFilter.user), account._id);
    assert.equal(String(deletedLetterFilter.application), record._id);
    assert.equal(String(deletedVersionFilter.coverLetter.$in[0]), '507f1f77bcf86cd799439099');

    process.env.GOOGLE_CLIENT_ID = 'test-google-client';
    OAuth2Client.prototype.verifyIdToken = async () => ({
        getPayload: () => ({ sub: 'google-user-id', email: account.email, email_verified: true, name: account.name, picture: 'https://lh3.googleusercontent.com/test-photo' }),
    });
    User.findOne = (filter) => ({ select: async () => filter.googleId ? null : account });
    const googleConflict = await request('/api/auth/google', {
        method: 'POST', body: JSON.stringify({ credential: 'verified-test-credential' }),
    });
    assert.equal(googleConflict.status, 409);
    User.findOne = () => ({ select: async () => null });
    User.create = async (fields) => ({ ...fields, _id: '507f1f77bcf86cd799439013', sessionVersion: 0 });
    const googleCreated = await request('/api/auth/google', {
        method: 'POST', body: JSON.stringify({ credential: 'verified-test-credential' }),
    });
    assert.equal(googleCreated.status, 200);
    const googleUser = (await googleCreated.json()).user;
    assert.equal(googleUser.provider, 'google');
    assert.equal(googleUser.avatarUrl, 'https://lh3.googleusercontent.com/test-photo');
    delete process.env.GOOGLE_CLIENT_ID;

    const invalidReset = await request('/api/auth/reset-password', {
        method: 'POST', body: JSON.stringify({ email: account.email, token: 'bad', password: 'new-password-123' }),
    });
    assert.equal(invalidReset.status, 400);
    let passwordUpdate;
    User.updateOne = async (filter, update) => { passwordUpdate = { filter, update }; return { modifiedCount: 1 }; };
    const reset = await request('/api/auth/reset-password', {
        method: 'POST', body: JSON.stringify({ email: account.email, token: 'a'.repeat(64), password: 'new-password-123' }),
    });
    assert.equal(reset.status, 200);
    assert.equal(passwordUpdate.update.$inc.sessionVersion, 1);
    assert.equal(await bcrypt.compare('new-password-123', passwordUpdate.update.$set.password), true);

    let ownershipFilter;
    Application.findOne = async (filter) => { ownershipFilter = filter; return null; };
    const otherRecord = await request('/api/applications/507f1f77bcf86cd799439012', { headers: { Cookie: session } });
    assert.equal(otherRecord.status, 404);
    assert.equal(String(ownershipFilter.user), account._id);

    const csrf = await request('/api/auth/logout', { method: 'POST', headers: { Cookie: session, Origin: 'https://not-allowed.example' } });
    assert.equal(csrf.status, 403);

    const logout = await request('/api/auth/logout', { method: 'POST', headers: { Cookie: session } });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('set-cookie'), /jt_session=;/);

    const passwordAccount = { ...account, matchPassword: async (value) => value === 'correct-password' };
    User.findById = () => Object.assign(Promise.resolve(passwordAccount), { select: async () => passwordAccount });
    const rejectedDelete = await request('/api/auth/me', {
        method: 'DELETE', headers: { Cookie: session }, body: JSON.stringify({ password: 'wrong' }),
    });
    assert.equal(rejectedDelete.status, 401);
    let deletedApplicationsFor;
    let deletedAccountFor;
    CoverLetter.find = () => ({ select: async () => [] });
    Resume.find = async () => [];
    Resume.deleteMany = async () => ({});
    for (const model of [CareerProfile, CoverLetter, CoverLetterVersion, AIUsageLog, CreditBalance, CreditTransaction, AIRequest])
        model.deleteMany = async () => ({});
    Application.deleteMany = async (filter) => { deletedApplicationsFor = filter.user; };
    User.deleteOne = async (filter) => { deletedAccountFor = filter._id; };
    const accountDeleted = await request('/api/auth/me', {
        method: 'DELETE', headers: { Cookie: session }, body: JSON.stringify({ password: 'correct-password' }),
    });
    assert.equal(accountDeleted.status, 200);
    assert.equal(String(deletedApplicationsFor), account._id);
    assert.equal(String(deletedAccountFor), account._id);
    assert.match(accountDeleted.headers.get('set-cookie'), /jt_session=;/);

    process.env.GOOGLE_CLIENT_ID = 'test-google-client';
    const googleAccount = { ...account, provider: 'google', googleId: 'google-user-id' };
    User.findById = () => Object.assign(Promise.resolve(googleAccount), { select: async () => googleAccount });
    OAuth2Client.prototype.verifyIdToken = async () => ({ getPayload: () => ({ sub: 'other-google-user' }) });
    const wrongGoogleAccount = await request('/api/auth/me', {
        method: 'DELETE', headers: { Cookie: session }, body: JSON.stringify({ credential: 'google-credential' }),
    });
    assert.equal(wrongGoogleAccount.status, 401);
    OAuth2Client.prototype.verifyIdToken = async () => ({ getPayload: () => ({ sub: 'google-user-id' }) });
    const googleAccountDeleted = await request('/api/auth/me', {
        method: 'DELETE', headers: { Cookie: session }, body: JSON.stringify({ credential: 'google-credential' }),
    });
    assert.equal(googleAccountDeleted.status, 200);
    delete process.env.GOOGLE_CLIENT_ID;
});

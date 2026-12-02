import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Application from '../src/models/Application.js';
import CreditBalance from '../src/models/CreditBalance.js';
import { deleteResumeFile, readResume, storeResume } from '../src/services/resumeStorage.js';

const uri = process.env.TEST_MONGODB_URI;
if (!uri) throw new Error('TEST_MONGODB_URI is required for the opt-in MongoDB integration test');
const parsed = new URL(uri);
if (parsed.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost'].includes(parsed.hostname) ||
    !/^jobtracker_qa(?:_[a-z0-9]+)?$/.test(parsed.pathname.slice(1))) {
    throw new Error('MongoDB integration tests require a local jobtracker_qa database');
}

test('real MongoDB enforces account uniqueness, owner isolation, GridFS, and transaction rollback', async (t) => {
    process.env.JWT_SECRET = 'isolated-mongodb-test-session-secret';
    process.env.CLIENT_URL = 'http://localhost:5173';
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    t.after(() => mongoose.disconnect());
    await Promise.all([User.init(), Application.init(), CreditBalance.init()]);

    const { default: app } = await import('../src/app.js');
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const id = randomUUID().replaceAll('-', '');
    const first = await User.create({ name: 'QA First', email: `qa.audit.${id}@gmail.com`, googleId: `qa-first-${id}`, provider: 'google', emailVerifiedAt: new Date() });
    const second = await User.create({ name: 'QA Second', email: `qa-second-${id}@example.com`, googleId: `qa-second-${id}`, provider: 'google', emailVerifiedAt: new Date() });
    await assert.rejects(
        User.create({ name: 'QA Duplicate', email: `qaaudit${id}+alias@gmail.com`, googleId: `qa-duplicate-${id}`, provider: 'google' }),
        (error) => error.code === 11000,
    );

    const cookie = (user) => `jt_session=${jwt.sign({ id: user.id, ver: 0 }, process.env.JWT_SECRET)}`;
    const request = (path, user, options = {}) => fetch(`${base}${path}`, {
        ...options,
        headers: { Origin: 'http://localhost:5173', ...(user ? { Cookie: cookie(user) } : {}),
            ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    const created = await request('/api/applications', first, { method: 'POST', body: JSON.stringify({
        company: 'Synthetic Co', role: 'QA Engineer', jobUrl: 'https://example.com/job',
        deadline: '2027-01-01', location: 'Kathmandu', notes: 'integration search marker',
    }) });
    assert.equal(created.status, 201);
    const applicationId = (await created.json()).application._id;
    assert.equal((await request('/api/applications', null)).status, 401);
    assert.equal((await request(`/api/applications/${applicationId}`, second)).status, 404);
    assert.equal((await request('/api/applications?search=marker', first)).status, 200);
    const searched = await (await request('/api/applications?search=marker', first)).json();
    assert.equal(searched.count, 1);
    assert.equal((await (await request('/api/applications?search=marker', second)).json()).count, 0);

    const sample = Buffer.from('synthetic resume bytes');
    const fileKey = await storeResume(sample, 'application/pdf');
    assert.deepEqual(await readResume(fileKey), sample);
    await deleteResumeFile(fileKey);
    await assert.rejects(readResume(fileKey));

    const session = await mongoose.startSession();
    try {
        await assert.rejects(session.withTransaction(async () => {
            await CreditBalance.create([{
                user: first._id, allocatedCredits: 10, consumedCredits: 0, reservedCredits: 1,
                periodStart: new Date('2027-01-01'), periodEnd: new Date('2027-02-01'),
            }], { session });
            throw new Error('synthetic rollback');
        }), /synthetic rollback/);
    } finally {
        await session.endSession();
    }
    assert.equal(await CreditBalance.countDocuments({ user: first._id }), 0);
    assert.equal(await Application.countDocuments({ user: first._id }), 1);
});

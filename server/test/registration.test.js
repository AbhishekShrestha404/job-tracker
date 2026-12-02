import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import User from '../src/models/User.js';
import PendingRegistration from '../src/models/PendingRegistration.js';

test('manual signup creates an account only after the emailed code is verified', async (t) => {
    process.env.JWT_SECRET = 'registration-test-secret';
    process.env.CLIENT_URL = 'http://localhost:5173';
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.VERIFICATION_EMAIL_FROM = 'JobTracker <verify@example.com>';
    const original = {
        fetch: global.fetch, findUser: User.findOne, createUser: User.create,
        findPending: PendingRegistration.findOne, upsertPending: PendingRegistration.findOneAndUpdate,
        updatePending: PendingRegistration.updateOne, deletePending: PendingRegistration.deleteOne,
    };
    const { default: app } = await import('../src/app.js');
    const server = await new Promise((resolve) => { const instance = app.listen(0, () => resolve(instance)); });
    t.after(() => {
        server.close(); global.fetch = original.fetch;
        User.findOne = original.findUser; User.create = original.createUser;
        PendingRegistration.findOne = original.findPending;
        PendingRegistration.findOneAndUpdate = original.upsertPending;
        PendingRegistration.updateOne = original.updatePending;
        PendingRegistration.deleteOne = original.deletePending;
        delete process.env.RESEND_API_KEY; delete process.env.VERIFICATION_EMAIL_FROM;
    });
    let pending;
    let created;
    let mailedCode;
    User.findOne = async () => null;
    User.create = async (fields) => { created = fields; return { _id: '507f1f77bcf86cd799439099', sessionVersion: 0, ...fields }; };
    PendingRegistration.findOneAndUpdate = (filter, update) => {
        if (filter.codeHash) {
            const match = pending && pending.status === 'pending' && pending.codeHash === filter.codeHash &&
                pending.expiresAt > new Date() && pending.attemptsLeft > 0 ? pending : null;
            if (match) pending = { ...pending, status: 'claiming' };
            return { select: async () => match ? { ...pending } : null };
        }
        if (pending && Date.now() - pending.sentAt.getTime() < 60000) throw Object.assign(new Error('duplicate'), { code: 11000 });
        pending = { _id: '507f1f77bcf86cd799439098', canonicalEmail: filter.canonicalEmail, ...update.$set };
        return Promise.resolve(pending);
    };
    PendingRegistration.findOne = (filter) => ({ select: async () => pending?.resendTokenHash === filter.resendTokenHash ? pending : null });
    PendingRegistration.updateOne = async (_, update) => {
        if (update.$inc) pending.attemptsLeft += update.$inc.attemptsLeft;
        if (update.$set) Object.assign(pending, update.$set);
        return { modifiedCount: 1 };
    };
    PendingRegistration.deleteOne = async () => { pending = null; return { deletedCount: 1 }; };
    global.fetch = async (input, options) => {
        if (String(input).startsWith('https://api.resend.com/')) {
            const body = JSON.parse(options.body);
            mailedCode = body.text.match(/\b\d{6}\b/)?.[0];
            assert.equal(body.to, 'person@example.com');
            return new Response(JSON.stringify({ id: 'email-id' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return original.fetch(input, options);
    };
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (path, body) => global.fetch(`${base}/api/auth${path}`, {
        method: 'POST', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const started = await post('/register', { name: 'Test User', email: ' Person@Example.com ', password: 'password123' });
    assert.equal(started.status, 202);
    const { registrationToken } = await started.json();
    assert.match(registrationToken, /^[a-f0-9]{64}$/);
    assert.equal(started.headers.get('set-cookie'), null);
    assert.equal(created, undefined);
    assert.ok(mailedCode);
    assert.ok(await bcrypt.compare('password123', pending.passwordHash));
    assert.notEqual(pending.codeHash, mailedCode);
    const deniedResend = await post('/register/resend', { email: 'person@example.com', registrationToken: 'f'.repeat(64) });
    assert.equal(deniedResend.status, 400);
    const tooSoon = await post('/register/resend', { email: 'person@example.com', registrationToken });
    assert.equal(tooSoon.status, 429);
    pending.sentAt = new Date(Date.now() - 61000);
    const resent = await post('/register/resend', { email: 'person@example.com', registrationToken });
    assert.equal(resent.status, 202);
    const wrong = await post('/register/verify', { email: 'person@example.com', code: mailedCode === '000000' ? '000001' : '000000' });
    assert.equal(wrong.status, 400);
    assert.equal(pending.attemptsLeft, 4);
    assert.equal(created, undefined);
    const verified = await post('/register/verify', { email: 'person@example.com', code: mailedCode });
    assert.equal(verified.status, 201);
    assert.match(verified.headers.get('set-cookie'), /jt_session=/);
    assert.equal(created.emailVerifiedAt instanceof Date, true);
    assert.equal(created.passwordAlreadyHashed, true);
    assert.ok(await bcrypt.compare('password123', created.password));
    assert.equal(pending, null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalEmail, disposableEmail, normalizeEmail } from '../src/services/emailEligibility.js';
import { aiAllowed } from '../src/middleware/aiAccess.js';
import { requireTurnstile } from '../src/middleware/turnstile.js';
import { verificationDigest, verificationEmailConfigured } from '../src/services/emailVerification.js';
import { confirmVerification } from '../src/controllers/auth.controller.js';
import User from '../src/models/User.js';

test('email normalization, disposable domains, and AI eligibility', () => {
    assert.equal(normalizeEmail('  Alice@Example.COM '), 'alice@example.com');
    assert.equal(canonicalEmail(' A.Lice+work@GoogleMail.com '), 'alice@gmail.com');
    assert.equal(disposableEmail('person@mailinator.com'), true);
    assert.equal(disposableEmail('person@gmail.com'), false);
    const env = { AI_ENABLED: 'true', GEMINI_API_KEY: 'test' };
    const user = { _id: 'u1', email: 'person@gmail.com', emailVerifiedAt: new Date() };
    assert.equal(aiAllowed(user, env), true);
    assert.equal(aiAllowed({ ...user, _id: 'new-google-user', provider: 'google' }, env), true);
    assert.equal(aiAllowed({ ...user, _id: 'new-email-user', email: 'person@example.com', provider: 'password' }, env), true);
    assert.equal(aiAllowed(user, { ...env, AI_ALLOWED_USER_IDS: 'someone-else', AI_PUBLIC_RELEASE_APPROVED: 'false' }), true);
    assert.equal(aiAllowed({ ...user, emailVerifiedAt: null }, env), false);
    assert.equal(aiAllowed({ ...user, aiAccessSuspendedAt: new Date() }, env), false);
    assert.equal(aiAllowed({ ...user, email: 'person@mailinator.com' }, env), false);
    assert.equal(aiAllowed(user, { ...env, AI_ENABLED: 'false' }), false);
});

test('Turnstile requires a valid action and hostname, and fails closed', async () => {
    const oldFetch = global.fetch;
    const oldEnabled = process.env.TURNSTILE_ENABLED;
    const oldSecret = process.env.TURNSTILE_SECRET_KEY;
    const oldClient = process.env.CLIENT_URL;
    process.env.TURNSTILE_ENABLED = 'true';
    process.env.TURNSTILE_SECRET_KEY = 'test-secret';
    process.env.CLIENT_URL = 'https://job.example';
    const request = { body: { turnstileToken: 'token' }, ip: '192.0.2.1' };
    let status;
    const response = { status(code) { status = code; return this; }, json() { return this; } };
    try {
        let called = false;
        global.fetch = async (_, options) => {
            assert.equal(options.body.get('secret'), 'test-secret');
            return { ok: true, json: async () => ({ success: true, action: 'auth', hostname: 'job.example' }) };
        };
        await requireTurnstile(request, response, () => { called = true; });
        assert.equal(called, true);
        global.fetch = async () => ({ ok: true, json: async () => ({ success: true, action: 'other', hostname: 'job.example' }) });
        await requireTurnstile(request, response, () => { throw new Error('Should not pass'); });
        assert.equal(status, 400);
        global.fetch = async () => { throw new Error('timeout'); };
        await requireTurnstile(request, response, () => { throw new Error('Should not pass'); });
        assert.equal(status, 503);
    } finally {
        global.fetch = oldFetch;
        if (oldEnabled === undefined) delete process.env.TURNSTILE_ENABLED; else process.env.TURNSTILE_ENABLED = oldEnabled;
        if (oldSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY; else process.env.TURNSTILE_SECRET_KEY = oldSecret;
        if (oldClient === undefined) delete process.env.CLIENT_URL; else process.env.CLIENT_URL = oldClient;
    }
});

test('verification token is hashed, single use, and expires', async () => {
    assert.equal(verificationEmailConfigured({}), false);
    assert.equal(verificationEmailConfigured({ RESEND_API_KEY: 'test', VERIFICATION_EMAIL_FROM: 'noreply@example.com', CLIENT_URL: 'https://example.com' }), true);
    const original = User.findOneAndUpdate;
    const token = 'a'.repeat(64);
    const expected = verificationDigest(token);
    let accepted = true;
    User.findOneAndUpdate = async (filter, update) => {
        assert.equal(filter.emailVerificationToken, expected);
        assert.ok(filter.emailVerificationExpires.$gt instanceof Date);
        assert.ok(update.$set.emailVerifiedAt instanceof Date);
        if (!accepted) return null;
        accepted = false;
        return { _id: 'user' };
    };
    const req = { body: { token } };
    let code = 200;
    const res = { status(value) { code = value; return this; }, json() { return this; } };
    try {
        await confirmVerification(req, res, (error) => { throw error; });
        assert.equal(code, 200);
        await confirmVerification(req, res, (error) => { throw error; });
        assert.equal(code, 400);
    } finally { User.findOneAndUpdate = original; }
});

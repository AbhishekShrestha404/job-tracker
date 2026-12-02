import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Application from '../src/models/Application.js';
import CareerProfile from '../src/models/CareerProfile.js';
import Resume from '../src/models/Resume.js';
import { AI_POLICY_VERSION } from '../src/services/aiPolicy.js';
import CoverLetter from '../src/models/CoverLetter.js';
import CoverLetterVersion from '../src/models/CoverLetterVersion.js';
import AIUsageLog from '../src/models/AIUsageLog.js';
import AIRequest from '../src/models/AIRequest.js';
import AIQuota from '../src/models/AIQuota.js';
import CreditBalance from '../src/models/CreditBalance.js';
import CreditTransaction from '../src/models/CreditTransaction.js';
import { AIServiceError, GeminiProvider } from '../src/services/ai.js';
import { buildCoverLetterPrompt, buildRegenerationPrompt, coverLetterSystemPrompt } from '../src/services/coverLetterPrompt.js';
import { creditPeriod, getCreditUsage, readUsageConfig, reserveAIRequest, failAIRequest, recoverAbandonedRequests, recordLateUsage } from '../src/services/aiCredits.js';
import { aiAllowed } from '../src/middleware/aiAccess.js';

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
    assert.doesNotMatch(prompt, /a@example.com/);
    assert.doesNotMatch(prompt, /A Test/);
    const detailed = buildCoverLetterPrompt({
        resumeText: 'React experience',
        application: { role: 'Engineer', company: 'Acme' },
        details: { jobDescription: 'Build a platform', contactPerson: 'Jane' },
        preferences: { tone: 'confident', language: 'ne', length: 'short', additionalContext: 'Mention availability' },
    });
    assert.match(detailed, /"resumeText":"React experience"/);
    assert.match(detailed, /"language":"Nepali"/);
    assert.match(detailed, /"contactPerson":"Jane"/);
    const revised = buildRegenerationPrompt({ user: { name: 'A Test', email: 'a@example.com' },
        application: { role: 'Engineer', company: 'Acme' },
        preferences: { tone: 'formal', language: 'en', length: 'short' },
        currentContent: 'A Test. Email a@example.com; call +977 9800000000.', instructions: 'Shorter' });
    assert.doesNotMatch(revised, /A Test|a@example.com|9800000000/);
});

test('calendar-month credit periods and configuration', () => {
    assert.equal(aiAllowed({ _id: userId }, { AI_ENABLED: 'true', GEMINI_API_KEY: 'test-key' }), false);
    assert.equal(aiAllowed({ _id: userId, email: 'a@example.com', emailVerifiedAt: new Date() }, { AI_ENABLED: 'true', GEMINI_API_KEY: 'test-key', AI_ALLOWED_USER_IDS: userId }), true);
    const december = creditPeriod(new Date('2026-12-31T23:59:59Z'));
    assert.equal(december.start.toISOString(), '2026-12-01T00:00:00.000Z');
    assert.equal(december.end.toISOString(), '2027-01-01T00:00:00.000Z');
    const january = creditPeriod(december.end);
    assert.equal(january.start.toISOString(), december.end.toISOString());
    assert.equal(readUsageConfig({}).monthlyCredits, 10);
    assert.throws(() => readUsageConfig({ AI_PAID_FALLBACK_ENABLED: 'true' }), /Paid fallback/);
});

test('generation, editing, deletion, errors and ownership', async (t) => {
    process.env.JWT_SECRET = 'cover-letter-test-secret';
    process.env.CLIENT_URL = 'http://localhost:5173';
    process.env.AI_ENABLED = 'true';
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.AI_ALLOWED_USER_IDS = userId;
    const originals = {
        user: User.findById, application: Application.findOne, profile: CareerProfile.findOne,
        resume: Resume.findOne,
        findLetters: CoverLetter.find, findLetter: CoverLetter.findOne, createLetter: CoverLetter.create,
        deleteLetter: CoverLetter.deleteOne, createVersion: CoverLetterVersion.create,
        deleteVersions: CoverLetterVersion.deleteMany, usage: AIUsageLog.create,
        session: mongoose.startSession, generate: GeminiProvider.prototype.generate,
        userUpdate: User.updateOne, balanceFind: CreditBalance.findOneAndUpdate, balanceUpdate: CreditBalance.updateOne,
        requestFind: AIRequest.find, requestFindOne: AIRequest.findOne, requestCreate: AIRequest.create,
        requestUpdate: AIRequest.updateOne, quotaFind: AIQuota.findOneAndUpdate, quotaUpdate: AIQuota.updateOne,
        usageUpdate: AIUsageLog.updateOne,
        transactionCreate: CreditTransaction.create, versionFind: CoverLetterVersion.find, versionFindOne: CoverLetterVersion.findOne,
    };
    const { default: app } = await import('../src/app.js');
    const server = await new Promise((resolve) => { const instance = app.listen(0, () => resolve(instance)); });
    t.after(() => {
        server.close();
        User.findById = originals.user; Application.findOne = originals.application; CareerProfile.findOne = originals.profile;
        Resume.findOne = originals.resume;
        CoverLetter.find = originals.findLetters; CoverLetter.findOne = originals.findLetter;
        CoverLetter.create = originals.createLetter; CoverLetter.deleteOne = originals.deleteLetter;
        CoverLetterVersion.create = originals.createVersion; CoverLetterVersion.deleteMany = originals.deleteVersions;
        AIUsageLog.create = originals.usage; mongoose.startSession = originals.session;
        User.updateOne = originals.userUpdate; CreditBalance.findOneAndUpdate = originals.balanceFind;
        CreditBalance.updateOne = originals.balanceUpdate; AIRequest.find = originals.requestFind;
        AIRequest.findOne = originals.requestFindOne; AIRequest.create = originals.requestCreate;
        AIRequest.updateOne = originals.requestUpdate; AIQuota.findOneAndUpdate = originals.quotaFind;
        AIQuota.updateOne = originals.quotaUpdate; CreditTransaction.create = originals.transactionCreate;
        AIUsageLog.updateOne = originals.usageUpdate;
        CoverLetterVersion.find = originals.versionFind; CoverLetterVersion.findOne = originals.versionFindOne;
        GeminiProvider.prototype.generate = originals.generate;
        delete process.env.AI_ENABLED; delete process.env.GEMINI_API_KEY; delete process.env.AI_ALLOWED_USER_IDS;
    });
    const account = { _id: userId, name: 'Applicant', email: 'a@example.com', emailVerifiedAt: new Date(), sessionVersion: 0,
        aiPolicyConsent: { version: AI_POLICY_VERSION, acceptedAt: new Date() } };
    const job = { _id: jobId, user: userId, role: 'Engineer', company: 'Acme', jobUrl: 'https://example.com/job' };
    let letter = null;
    const versions = [];
    const logs = [];
    const balances = new Map();
    const quotas = new Map();
    const requests = new Map();
    const transactions = [];
    let activeRequests = 0;
    const query = (value) => ({ then: (resolve, reject) => Promise.resolve(value).then(resolve, reject), session: async () => value });
    User.findById = async (id) => id === userId || id === otherId ? { ...account, _id: id } : null;
    Application.findOne = async (filter) => filter.user === userId && filter._id === jobId ? job : null;
    CareerProfile.findOne = async (filter) => filter.user === userId ? { skills: 'React' } : null;
    CoverLetter.find = (filter) => ({ sort: async () => filter.user === userId && filter.application === jobId && letter ? [letter] : [] });
    CoverLetter.findOne = (filter) => {
        const found = filter.user === userId && filter._id === letterId &&
            (filter.currentVersion === undefined || filter.currentVersion === letter?.currentVersion) ? letter : null;
        return query(found);
    };
    CoverLetter.create = async ([fields]) => {
        letter = { _id: letterId, ...fields, async save() { return this; } };
        return [letter];
    };
    CoverLetter.deleteOne = async () => { letter = null; };
    CoverLetterVersion.create = async ([fields]) => {
        const version = { _id: `507f1f77bcf86cd7994390${String(versions.length + 1).padStart(2, '0')}`,
            createdAt: new Date(), ...fields };
        versions.push(version);
        return [version];
    };
    CoverLetterVersion.find = () => ({ sort: () => ({ select: async () => [...versions].reverse() }) });
    CoverLetterVersion.findOne = (filter) => query(versions.find((item) => item._id === filter._id && item.coverLetter === filter.coverLetter) || null);
    CoverLetterVersion.deleteMany = async () => { versions.length = 0; };
    AIUsageLog.create = async (fields) => { logs.push(...(Array.isArray(fields) ? fields : [fields])); };
    AIUsageLog.updateOne = async (filter, update) => {
        const log = logs.find((item) => item.requestId === filter.requestId);
        if (log) Object.assign(log, update.$set);
        return { matchedCount: log ? 1 : 0 };
    };
    User.updateOne = async (filter, update) => {
        if (filter.$expr && activeRequests >= filter.$expr.$lt[1]) return { matchedCount: 0 };
        activeRequests += update.$inc.aiActiveRequests;
        return { matchedCount: 1 };
    };
    CreditBalance.findOneAndUpdate = async (filter, update) => {
        const key = `${filter.user}:${filter.periodStart.toISOString()}`;
        if (!balances.has(key)) balances.set(key, { ...update.$setOnInsert });
        return balances.get(key);
    };
    CreditBalance.updateOne = async (filter, update) => {
        const balance = balances.get(`${filter.user}:${filter.periodStart.toISOString()}`);
        if (!balance) return { matchedCount: 0 };
        if (filter.$expr && balance.consumedCredits + balance.reservedCredits + update.$inc.reservedCredits > balance.allocatedCredits)
            return { matchedCount: 0 };
        for (const [field, value] of Object.entries(update.$inc)) balance[field] += value;
        return { matchedCount: 1 };
    };
    AIQuota.findOneAndUpdate = async (filter, update) => {
        if (!quotas.has(filter.key)) quotas.set(filter.key, { ...update.$setOnInsert });
        return quotas.get(filter.key);
    };
    AIQuota.updateOne = async (filter, update) => {
        const quota = quotas.get(filter.key);
        if (filter.requests && quota.requests >= filter.requests.$lt) return { matchedCount: 0 };
        if (filter.$expr && quota.spentTokens + quota.reservedTokens + update.$inc.reservedTokens > filter.$expr.$lte[1])
            return { matchedCount: 0 };
        for (const [field, value] of Object.entries(update.$inc)) quota[field] += value;
        return { matchedCount: 1 };
    };
    AIRequest.find = (filter) => ({ limit: async () => [...requests.values()].filter((item) => item.status === filter.status && item.reservationStartedAt <= filter.reservationStartedAt.$lte) });
    AIRequest.findOne = (filter) => query([...requests.values()].find((item) => filter._id ? item._id === filter._id && item.status === filter.status : item.user === filter.user && item.idempotencyKey === filter.idempotencyKey) || null);
    AIRequest.create = async ([fields]) => {
        const request = { ...fields, _id: fields.requestId };
        requests.set(request._id, request);
        return [request];
    };
    AIRequest.updateOne = async (filter, update) => {
        const request = requests.get(filter._id);
        if (!request || request.status !== filter.status) return { matchedCount: 0 };
        Object.assign(request, update.$set);
        return { matchedCount: 1 };
    };
    CreditTransaction.create = async ([fields]) => { transactions.push(fields); return [fields]; };
    mongoose.startSession = async () => ({ withTransaction: async (fn) => {
        const snapshot = {
            balances: [...balances].map(([key, value]) => [key, { ...value }]),
            quotas: [...quotas].map(([key, value]) => [key, { ...value }]),
            requests: [...requests].map(([key, value]) => [key, { ...value }]),
            activeRequests, transactions: transactions.length, logs: logs.length,
            letter: letter ? { ...letter } : null, versions: versions.length,
        };
        try { return await fn(); }
        catch (error) {
            balances.clear(); for (const [key, value] of snapshot.balances) balances.set(key, value);
            quotas.clear(); for (const [key, value] of snapshot.quotas) quotas.set(key, value);
            requests.clear(); for (const [key, value] of snapshot.requests) requests.set(key, value);
            activeRequests = snapshot.activeRequests;
            transactions.length = snapshot.transactions; logs.length = snapshot.logs;
            letter = snapshot.letter; versions.length = snapshot.versions;
            throw error;
        }
    }, endSession: async () => {} });
    let prompt;
    GeminiProvider.prototype.generate = async function (value) { prompt = value; return { content: 'Dear Hiring Manager,\nI bring React experience.', usage: { inputTokens: 120, outputTokens: 30, totalTokens: 150 } }; };
    const base = `http://127.0.0.1:${server.address().port}`;
    const token = (id) => jwt.sign({ id, ver: 0 }, process.env.JWT_SECRET);
    const request = (path, method = 'GET', body, id = userId, key = 'test-idempotency-key-0001') => fetch(`${base}/api${path}`, {
        method, headers: { Origin: 'http://localhost:5173', Authorization: `Bearer ${token(id)}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method === 'POST' && (path.endsWith('/generate') || path.endsWith('/regenerate')) ? { 'Idempotency-Key': key } : {}) },
        ...(body ? { body: JSON.stringify(path.endsWith('/generate') ? { manualApplicantContext: 'Real work experience and achievements '.repeat(6), ...body } : body) } : {}),
    });
    assert.deepEqual(await (await request('/ai/access')).json(), { enabled: true });
    assert.deepEqual(await (await request('/ai/access', 'GET', null, otherId)).json(), { enabled: false });
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, otherId)).status, 403);
    assert.equal((await request(`/applications/${otherId}/cover-letters/generate`, 'POST', {})).status, 404);
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', { tone: 'bad' })).status, 400);
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', { companyWebsite: 'javascript:bad' })).status, 400);
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', { manualApplicantContext: '' })).status, 400);
    Resume.findOne = () => ({ select: async () => null });
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', { resumeId: otherId })).status, 400);
    Resume.findOne = originals.resume;
    account.aiPolicyConsent = null;
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {})).status, 400);
    account.aiPolicyConsent = { version: AI_POLICY_VERSION, acceptedAt: new Date() };
    const generated = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {});
    assert.equal(generated.status, 201);
    assert.equal((await generated.json()).usage.totalTokens, 150);
    assert.match(prompt, /"additionalFacts":"Real work experience/);
    assert.match(prompt, /"tone":"professional"/);
    assert.equal(versions[0].creationType, 'generated');
    assert.equal(logs[0].totalTokens, 150);
    assert.equal(transactions.filter((item) => item.transactionType === 'consume').length, 1);
    assert.ok([...quotas.keys()].some((key) => /^ip:[a-f0-9]{32}:minute:/.test(key)));
    process.env.AI_IP_REQUESTS_PER_MINUTE = '1';
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', { tone: 'formal' }, userId, 'test-idempotency-key-ip-limit')).status, 429);
    delete process.env.AI_IP_REQUESTS_PER_MINUTE;
    const replay = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {});
    assert.equal(replay.status, 200);
    assert.equal(versions.length, 1);
    const changedKey = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', { tone: 'creative' });
    assert.equal(changedKey.status, 409);
    assert.equal((await changedKey.json()).code, 'IDEMPOTENCY_CONFLICT');
    assert.equal((await (await request(`/applications/${jobId}/cover-letters`)).json()).coverLetters.length, 1);
    assert.equal((await request(`/cover-letters/${letterId}`, 'GET', null, otherId)).status, 404);
    assert.equal((await request(`/cover-letters/${letterId}/pdf`, 'GET', null, otherId)).status, 404);
    process.env.AI_ALLOWED_USER_IDS = `${userId},${otherId}`;
    assert.equal((await request(`/applications/${jobId}/cover-letters`, 'GET', null, otherId)).status, 404);
    assert.equal((await request(`/cover-letters/${letterId}`, 'GET', null, otherId)).status, 404);
    assert.equal((await request(`/cover-letters/${letterId}`, 'PATCH', { content: 'Stolen', baseVersion: 1 }, otherId)).status, 404);
    process.env.AI_ALLOWED_USER_IDS = userId;
    assert.equal((await (await request(`/cover-letters/${letterId}`)).json()).coverLetter.content, letter.content);
    const pdf = await request(`/cover-letters/${letterId}/pdf`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    process.env.AI_ENABLED = 'false';
    assert.equal((await request(`/applications/${jobId}/cover-letters`)).status, 200);
    assert.equal((await request(`/cover-letters/${letterId}`)).status, 200);
    assert.equal((await request(`/cover-letters/${letterId}/versions`)).status, 200);
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {})).status, 403);
    process.env.AI_ENABLED = 'true';
    const edited = await request(`/cover-letters/${letterId}`, 'PATCH', { content: 'Revised letter', baseVersion: 1 });
    assert.equal(edited.status, 200);
    assert.equal(letter.currentVersion, 2);
    assert.equal(versions[1].creationType, 'manually edited');
    assert.equal((await request(`/cover-letters/${letterId}`, 'PATCH', { content: '', baseVersion: 2 })).status, 400);
    assert.equal((await request(`/cover-letters/${letterId}`, 'PATCH', { content: 'Stale', baseVersion: 1 })).status, 409);
    const listedVersions = await request(`/cover-letters/${letterId}/versions`);
    assert.equal((await listedVersions.json()).versions.length, 2);
    const firstVersionId = versions[0]._id;
    assert.equal((await (await request(`/cover-letters/${letterId}/versions/${firstVersionId}`)).json()).version.content,
        'Dear Hiring Manager,\nI bring React experience.');
    const restored = await request(`/cover-letters/${letterId}/versions/${firstVersionId}/restore`, 'POST', { baseVersion: 2 });
    assert.equal(restored.status, 200);
    assert.equal(letter.currentVersion, 3);
    assert.equal(versions[2].restoredFromVersion, 1);
    const regenerationBody = {
        currentContent: 'Manually adjusted draft', baseVersion: 3, instructions: 'Make it shorter',
        tone: 'confident', language: 'en', length: 'short',
    };
    const regenerated = await request(`/cover-letters/${letterId}/regenerate`, 'POST', regenerationBody, userId, 'test-idempotency-key-0003');
    assert.equal(regenerated.status, 200);
    assert.equal(letter.currentVersion, 4);
    const regeneratedReplay = await request(`/cover-letters/${letterId}/regenerate`, 'POST', regenerationBody, userId, 'test-idempotency-key-0003');
    assert.equal(regeneratedReplay.status, 200);
    assert.equal(letter.currentVersion, 4);
    assert.match(prompt, /Manually adjusted draft/);
    assert.equal(versions[3].creationType, 'generated');
    const usage = await request('/ai/usage');
    assert.equal((await usage.json()).credits.remaining, 8);
    assert.equal((await request(`/cover-letters/${letterId}/versions/${firstVersionId}/restore`, 'POST', { baseVersion: 2 })).status, 409);
    assert.equal((await request(`/cover-letters/${letterId}/regenerate`, 'POST', {
        currentContent: letter.content, baseVersion: 3, instructions: 'Shorter', tone: 'formal', language: 'en', length: 'short',
    }, userId, 'test-idempotency-key-0012')).status, 409);
    assert.equal((await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, '')).status, 400);
    GeminiProvider.prototype.generate = async () => { throw new AIServiceError('TIMEOUT', 'private provider failure'); };
    const failed = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, 'test-idempotency-key-0002');
    assert.equal(failed.status, 504);
    assert.doesNotMatch((await failed.json()).message, /private/);
    assert.equal(letter.content, 'Dear Hiring Manager,\nI bring React experience.');
    assert.equal(transactions.filter((item) => item.transactionType === 'release').length, 1);
    assert.equal(activeRequests, 0);
    assert.equal((await (await request('/ai/usage')).json()).credits.remaining, 8);

    process.env.AI_USER_REQUESTS_PER_MINUTE = '20';
    const failedRegeneration = await request(`/cover-letters/${letterId}/regenerate`, 'POST', {
        currentContent: letter.content, baseVersion: 4, instructions: 'More concise', tone: 'formal', language: 'en', length: 'short',
    }, userId, 'test-idempotency-key-0013');
    assert.equal(failedRegeneration.status, 504);
    assert.equal(letter.currentVersion, 4);
    assert.equal((await (await request('/ai/usage')).json()).credits.remaining, 8);
    GeminiProvider.prototype.generate = async () => {
        const error = new AIServiceError('RATE_LIMIT', 'private provider rate limit');
        error.usage = { inputTokens: 15, outputTokens: null, totalTokens: 15 };
        throw error;
    };
    const limited = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, 'test-idempotency-key-0004');
    assert.equal(limited.status, 429);
    assert.equal(logs.at(-1).inputTokens, 15);
    assert.equal((await (await request('/ai/usage')).json()).credits.remaining, 8);

    let releaseProvider;
    let providerStarted;
    const providerReady = new Promise((resolve) => { providerStarted = resolve; });
    GeminiProvider.prototype.generate = async () => { providerStarted(); return new Promise((resolve) => { releaseProvider = resolve; }); };
    const inFlight = request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, 'test-idempotency-key-0005');
    await providerReady;
    const duplicateWhileRunning = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, 'test-idempotency-key-0005');
    assert.equal(duplicateWhileRunning.status, 409);
    assert.equal((await duplicateWhileRunning.json()).code, 'IN_PROGRESS');
    const concurrent = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, 'test-idempotency-key-0006');
    assert.equal(concurrent.status, 409);
    assert.equal((await concurrent.json()).code, 'CONCURRENT');
    releaseProvider({ content: 'Another letter', usage: { inputTokens: 20, outputTokens: 10, totalTokens: 30 } });
    assert.equal((await inFlight).status, 201);
    assert.equal(activeRequests, 0);
    assert.equal((await (await request('/ai/usage')).json()).credits.remaining, 7);

    process.env.AI_GLOBAL_REQUESTS_PER_MINUTE = '1';
    const globalLimited = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, 'test-idempotency-key-0010');
    assert.equal(globalLimited.status, 429);
    assert.equal((await globalLimited.json()).code, 'RATE_LIMIT');
    assert.equal(activeRequests, 0);
    delete process.env.AI_GLOBAL_REQUESTS_PER_MINUTE;
    process.env.AI_GLOBAL_TOKENS_PER_DAY = '1000';
    const tokenLimited = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, 'test-idempotency-key-0011');
    assert.equal(tokenLimited.status, 429);
    assert.equal((await tokenLimited.json()).code, 'QUOTA');
    delete process.env.AI_GLOBAL_TOKENS_PER_DAY;

    const decemberTime = new Date('2026-12-31T23:59:30Z');
    const manual = await reserveAIRequest({ userId, key: 'test-idempotency-key-0007', payloadHash: 'hash-7',
        feature: 'generation', applicationId: jobId, aiConfig: { provider: 'gemini', model: 'test', maxInputTokens: 4000, maxOutputTokens: 1500 },
        usageConfig: readUsageConfig({}), now: decemberTime });
    assert.ok(manual.request);
    const januaryUsage = await getCreditUsage(userId, readUsageConfig({}), new Date('2027-01-01T00:00:00Z'));
    assert.equal(januaryUsage.remaining, 10);
    await failAIRequest(manual.request, { errorCode: 'FAILED' });
    assert.equal((await getCreditUsage(userId, readUsageConfig({}), new Date('2027-01-01T00:00:00Z'))).remaining, 10);

    const abandoned = await reserveAIRequest({ userId, key: 'test-idempotency-key-0008', payloadHash: 'hash-8',
        feature: 'generation', applicationId: jobId, aiConfig: { provider: 'gemini', model: 'test', maxInputTokens: 4000, maxOutputTokens: 1500 },
        usageConfig: readUsageConfig({}), now: new Date('2027-01-02T00:00:00Z') });
    assert.equal((await recoverAbandonedRequests(readUsageConfig({}), new Date('2027-01-02T00:03:00Z'))), 1);
    assert.equal(requests.get(abandoned.request._id).status, 'failed');
    assert.equal(activeRequests, 0);
    await recordLateUsage(abandoned.request, { inputTokens: 50, outputTokens: 10, totalTokens: 60 });
    assert.equal(logs.find((item) => item.requestId === abandoned.request.requestId).totalTokens, 60);
    assert.equal(requests.get(abandoned.request._id).resultUsage.totalTokens, 60);

    const currentBalance = balances.get(`${userId}:${creditPeriod().start.toISOString()}`);
    currentBalance.allocatedCredits = currentBalance.consumedCredits;
    const exhausted = await request(`/applications/${jobId}/cover-letters/generate`, 'POST', {}, userId, 'test-idempotency-key-0009');
    assert.equal(exhausted.status, 409);
    assert.equal((await exhausted.json()).code, 'NO_CREDITS');
    assert.equal(activeRequests, 0);
    delete process.env.AI_USER_REQUESTS_PER_MINUTE;
    assert.equal((await request(`/cover-letters/${letterId}`, 'DELETE')).status, 200);
    assert.equal(letter, null);
    assert.equal(versions.length, 0);
});

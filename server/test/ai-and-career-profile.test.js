import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import User from '../src/models/User.js';
import CareerProfile from '../src/models/CareerProfile.js';
import { AIServiceError, GeminiProvider, createAIService, readAIConfig } from '../src/services/ai.js';
import { logAIEvent } from '../src/services/aiTelemetry.js';
import { probeAIProvider, safeProbeFailure } from '../src/services/aiProbe.js';

test('synthetic provider probe keeps keys out of diagnostics', async () => {
    const key = 'AQ.secret-test-key';
    const error = new Error(JSON.stringify({ error: { message: `API key ${key} was rejected` } }));
    error.name = 'ApiError'; error.status = 400;
    const diagnostic = safeProbeFailure(error, key);
    assert.equal(diagnostic.providerStatus, 400);
    assert.match(diagnostic.providerMessage, /API key \[redacted\] was rejected/);
    assert.doesNotMatch(JSON.stringify(diagnostic), /AQ\.secret/);
    await probeAIProvider({ AI_ENABLED: 'false' }, () => { throw new Error('Probe should be skipped'); });
});

test('AI configuration, provider parsing, limits, timeout and mocked calls', async () => {
    assert.equal(readAIConfig({ AI_ENABLED: 'false' }).enabled, false);
    assert.throws(() => readAIConfig({ AI_ENABLED: 'true' }), (err) => err.code === 'CONFIGURATION');
    assert.throws(() => readAIConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'key', AI_PROVIDER: 'other' }), (err) => err.code === 'CONFIGURATION');
    assert.throws(() => readAIConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'key', AI_REQUEST_TIMEOUT_MS: 'no' }), (err) => err.code === 'CONFIGURATION');
    const config = readAIConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'test-key', AI_MODEL: 'test-model', AI_MAX_INPUT_TOKENS: '100', AI_REQUEST_TIMEOUT_MS: '50' });
    assert.equal(typeof createAIService(config).generate, 'function');
    let generateArgs;
    let countArgs;
    const client = { models: {
        countTokens: async (args) => { countArgs = args; return { totalTokens: 12 }; },
        generateContent: async (args) => {
            generateArgs = args;
            return { text: '  Generated text  ', usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 7, totalTokenCount: 19 } };
        },
    } };
    const service = createAIService(config, { gemini: new GeminiProvider(config, client) });
    assert.deepEqual(await service.generate({ prompt: 'Draft a letter' }), {
        content: 'Generated text', usage: { inputTokens: 12, outputTokens: 7, totalTokens: 19 },
    });
    assert.equal(generateArgs.model, 'test-model');
    assert.equal(generateArgs.config.httpOptions.timeout, 50);
    assert.equal(generateArgs.config.maxOutputTokens, 1500);
    assert.equal(generateArgs.config.automaticContinuation, false);
    await service.generate({ prompt: 'Draft a letter', systemInstruction: 'Be accurate' });
    assert.equal(generateArgs.config.systemInstruction, 'Be accurate');
    assert.equal(countArgs.contents, 'Be accurate\n\nDraft a letter');
    assert.equal(countArgs.config, undefined);
    await assert.rejects(() => createAIService(readAIConfig({ AI_ENABLED: 'false' })).generate({ prompt: 'text' }), (err) => err.code === 'DISABLED');
    await assert.rejects(() => service.generate({ prompt: '' }), (err) => err.code === 'INVALID_INPUT');
    client.models.countTokens = async () => ({ totalTokens: 101 });
    await assert.rejects(() => service.generate({ prompt: 'too long' }), (err) => err.code === 'INPUT_LIMIT');
    client.models.countTokens = async () => ({ totalTokens: 12 });
    client.models.generateContent = async () => ({ text: '', usageMetadata: {} });
    await assert.rejects(() => service.generate({ prompt: 'text' }), (err) => err.code === 'EMPTY_RESPONSE');
    client.models.generateContent = async () => ({ text: 'No usage reported' });
    assert.deepEqual((await service.generate({ prompt: 'text' })).usage, { inputTokens: 12, outputTokens: null, totalTokens: null });
    client.models.countTokens = async () => ({});
    await assert.rejects(() => service.generate({ prompt: 'text' }), (err) => err.code === 'PROVIDER_ERROR');
    client.models.countTokens = async () => ({ totalTokens: 12 });
    client.models.generateContent = async () => { const err = new Error('request timed out'); err.name = 'TimeoutError'; throw err; };
    await assert.rejects(() => service.generate({ prompt: 'text' }), (err) => err.code === 'TIMEOUT' && !err.message.includes('test-key'));
    client.models.generateContent = async () => { const err = new Error('private details'); err.status = 429;
        err.usageMetadata = { promptTokenCount: 12, totalTokenCount: 12 }; throw err; };
    await assert.rejects(() => service.generate({ prompt: 'text' }), (err) => err.code === 'RATE_LIMIT' &&
        err.usage.totalTokens === 12 && err.providerStatus === 429 && err.providerStage === 'generate_content' && !err.message.includes('private'));
    client.models.countTokens = async () => { const err = new Error('private model details'); err.status = 404; throw err; };
    await assert.rejects(() => service.generate({ prompt: 'text' }), (err) => err.code === 'PROVIDER_ERROR' &&
        err.providerStatus === 404 && err.providerStage === 'count_tokens' && !err.message.includes('private'));
    client.models.countTokens = async () => {
        const err = new Error(JSON.stringify({ error: { message: 'API key not valid. Private prompt: test applicant details',
            details: [{ reason: 'API_KEY_INVALID' }] } }));
        err.name = 'ApiError'; err.status = 400; throw err;
    };
    let diagnostic;
    await assert.rejects(() => service.generate({ prompt: 'text' }), (err) => {
        diagnostic = err;
        return err.providerStatus === 400 && err.providerStage === 'count_tokens' &&
            err.providerReason === 'API_KEY_INVALID' && err.providerIssue === 'INVALID_API_KEY' &&
            !err.message.includes('Private prompt');
    });
    const originalInfo = console.info;
    let logged;
    try {
        console.info = (value) => { logged = JSON.parse(value); };
        logAIEvent({ requestId: 'test', feature: 'generation', status: 'failed', durationMs: 1,
            errorCode: diagnostic.code, providerStatus: diagnostic.providerStatus, providerStage: diagnostic.providerStage,
            providerReason: diagnostic.providerReason, providerIssue: diagnostic.providerIssue });
    } finally { console.info = originalInfo; }
    assert.equal(logged.providerReason, 'API_KEY_INVALID');
    assert.equal(logged.providerIssue, 'INVALID_API_KEY');
    assert.doesNotMatch(JSON.stringify(logged), /Private prompt|test applicant details/);
    assert.ok(AIServiceError);
});

test('career profile is authenticated, validated and scoped to the signed-in user', async (t) => {
    process.env.JWT_SECRET = 'profile-test-secret';
    process.env.CLIENT_URL = 'http://localhost:5173';
    const { default: app } = await import('../src/app.js');
    const server = await new Promise((resolve) => { const instance = app.listen(0, () => resolve(instance)); });
    const originalFindUser = User.findById;
    const originalFind = CareerProfile.findOne;
    const originalUpdate = CareerProfile.findOneAndUpdate;
    t.after(() => { server.close(); User.findById = originalFindUser; CareerProfile.findOne = originalFind; CareerProfile.findOneAndUpdate = originalUpdate; });
    const userId = '507f1f77bcf86cd799439021';
    const otherId = '507f1f77bcf86cd799439022';
    User.findById = async (id) => id === userId ? { _id: userId, name: 'Applicant', email: 'a@example.com', sessionVersion: 0 } : null;
    let record = null;
    let lastFilter;
    CareerProfile.findOne = async (filter) => { lastFilter = filter; return record; };
    CareerProfile.findOneAndUpdate = async (filter, update) => {
        lastFilter = filter;
        record = { _id: '507f1f77bcf86cd799439023', ...record, ...update.$set, professionalLinks: {
            ...record?.professionalLinks,
            ...Object.fromEntries(Object.entries(update.$set).filter(([key]) => key.startsWith('professionalLinks.')).map(([key, value]) => [key.split('.')[1], value])),
        } };
        return record;
    };
    const base = `http://127.0.0.1:${server.address().port}`;
    const request = (method, body, token) => fetch(`${base}/api/career-profile`, {
        method, headers: { Origin: 'http://localhost:5173', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const ownToken = jwt.sign({ id: userId, ver: 0 }, process.env.JWT_SECRET);
    const otherToken = jwt.sign({ id: otherId, ver: 0 }, process.env.JWT_SECRET);
    assert.equal((await request('GET')).status, 401);
    assert.equal((await request('GET', null, otherToken)).status, 401);
    const empty = await request('GET', null, ownToken);
    assert.equal((await empty.json()).profile.fullName, 'Applicant');
    assert.equal(lastFilter.user, userId);
    const invalid = await request('PATCH', { user: otherId }, ownToken);
    assert.equal(invalid.status, 400);
    const invalidUrl = await request('PATCH', { portfolioUrl: 'javascript:alert(1)' }, ownToken);
    assert.equal(invalidUrl.status, 400);
    const saved = await request('PATCH', { professionalSummary: '  Engineer  ', portfolioUrl: 'https://example.com' }, ownToken);
    assert.equal(saved.status, 200);
    assert.equal(lastFilter.user, userId);
    assert.equal((await saved.json()).profile.professionalSummary, 'Engineer');
    const cleared = await request('PATCH', { professionalSummary: '', portfolioUrl: '' }, ownToken);
    assert.equal(cleared.status, 200);
    assert.equal((await cleared.json()).profile.professionalSummary, '');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import { createAIService, readAIConfig } from '../src/services/ai.js';

if (process.env.TEST_LIVE_GEMINI !== 'true')
    throw new Error('Set TEST_LIVE_GEMINI=true to run the opt-in live provider check');

test('configured Gemini project answers a synthetic prompt and reports token usage', async () => {
    const config = readAIConfig({ ...process.env, AI_ENABLED: 'true', AI_MAX_INPUT_TOKENS: '100', AI_MAX_OUTPUT_TOKENS: '12' });
    const result = await createAIService(config).generate({
        prompt: 'Reply with exactly READY.',
        systemInstruction: 'This is a synthetic connectivity test; return only READY.',
    });
    assert.equal(result.content.trim(), 'READY');
    assert.ok(Number.isInteger(result.usage.inputTokens) && result.usage.inputTokens > 0);
    assert.ok(Number.isInteger(result.usage.outputTokens) && result.usage.outputTokens > 0);
    assert.ok(Number.isInteger(result.usage.totalTokens) && result.usage.totalTokens > 0);
});

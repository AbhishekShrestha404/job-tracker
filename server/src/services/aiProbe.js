import { GoogleGenAI } from '@google/genai';
import { buildCoverLetterPrompt, coverLetterSystemPrompt } from './coverLetterPrompt.js';
import { readAIConfig } from './ai.js';

const syntheticPrompt = buildCoverLetterPrompt({
    application: { role: 'Designer', company: 'Example', location: 'Kathmandu' },
    details: { jobDescription: 'Design accessible interfaces and collaborate with engineers.' },
    preferences: { tone: 'professional', language: 'en', length: 'short' },
    manualApplicantContext: 'A fictional designer practiced research, prototyping, accessibility, and teamwork across several imaginary projects.',
});

export function safeProbeFailure(error, apiKey) {
    let providerMessage = '';
    if (error?.name === 'ApiError' && typeof error.message === 'string') {
        try { providerMessage = JSON.parse(error.message)?.error?.message || ''; }
        catch { /* Ignore unexpected provider responses. */ }
    }
    if (typeof providerMessage !== 'string') providerMessage = '';
    // This probe sends only fixed, fictional text. Redact credentials before logging provider diagnostics.
    if (apiKey) providerMessage = providerMessage.replaceAll(apiKey, '[redacted]');
    providerMessage = providerMessage.replace(/AQ\.[A-Za-z0-9._-]+|AIza[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 300);
    return { event: 'ai_provider_probe', status: 'failed', providerStatus: error?.status || null,
        providerMessage: providerMessage || 'No provider error message' };
}

export async function probeAIProvider(env = process.env, log = console.info) {
    if (env.AI_ENABLED !== 'true') return;
    const config = readAIConfig(env);
    const client = new GoogleGenAI({ apiKey: config.apiKey, httpOptions: { timeout: config.timeoutMs, retryOptions: { attempts: 1 } } });
    try {
        const count = await client.models.countTokens({ model: config.model,
            contents: `${coverLetterSystemPrompt}\n\n${syntheticPrompt}` });
        log(JSON.stringify({ event: 'ai_provider_probe', status: 'success', model: config.model,
            totalTokens: count.totalTokens }));
    } catch (error) { log(JSON.stringify(safeProbeFailure(error, config.apiKey))); }
}

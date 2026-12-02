import { GoogleGenAI } from '@google/genai';

export class AIServiceError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'AIServiceError';
        this.code = code;
    }
}

function positiveInteger(value, fallback, name) {
    const number = value === undefined || value === '' ? fallback : Number(value);
    if (!Number.isSafeInteger(number) || number <= 0) throw new AIServiceError('CONFIGURATION', `${name} must be a positive integer`);
    return number;
}

export function readAIConfig(env = process.env) {
    const enabled = env.AI_ENABLED === 'true';
    if (env.AI_ENABLED && !['true', 'false'].includes(env.AI_ENABLED))
        throw new AIServiceError('CONFIGURATION', 'AI_ENABLED must be true or false');
    const provider = env.AI_PROVIDER || 'gemini';
    const model = env.AI_MODEL || 'gemini-3.5-flash-lite';
    const maxInputTokens = positiveInteger(env.AI_MAX_INPUT_TOKENS, 4000, 'AI_MAX_INPUT_TOKENS');
    const maxOutputTokens = positiveInteger(env.AI_MAX_OUTPUT_TOKENS, 1500, 'AI_MAX_OUTPUT_TOKENS');
    const timeoutMs = positiveInteger(env.AI_REQUEST_TIMEOUT_MS, 30000, 'AI_REQUEST_TIMEOUT_MS');
    if (enabled && provider !== 'gemini') throw new AIServiceError('CONFIGURATION', 'Unsupported AI provider');
    if (enabled && !env.GEMINI_API_KEY?.trim()) throw new AIServiceError('CONFIGURATION', 'GEMINI_API_KEY is required when AI is enabled');
    if (env.AI_PAID_FALLBACK_ENABLED && env.AI_PAID_FALLBACK_ENABLED !== 'false')
        throw new AIServiceError('CONFIGURATION', 'Paid AI fallback is not supported');
    return { enabled, provider, model, apiKey: env.GEMINI_API_KEY, maxInputTokens, maxOutputTokens, timeoutMs };
}

function providerError(error) {
    if (error instanceof AIServiceError) return error;
    const metadata = error?.usageMetadata || error?.response?.usageMetadata;
    const usage = metadata ? {
        inputTokens: metadata.promptTokenCount ?? null,
        outputTokens: metadata.candidatesTokenCount ?? null,
        totalTokens: metadata.totalTokenCount ?? null,
    } : undefined;
    let mapped;
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError' || /timeout/i.test(error?.message || ''))
        mapped = new AIServiceError('TIMEOUT', 'AI provider request timed out');
    else if ([401, 403].includes(error?.status)) mapped = new AIServiceError('AUTHENTICATION', 'AI provider authentication failed');
    else if (error?.status === 429) mapped = new AIServiceError('RATE_LIMIT', 'AI provider rate limit reached');
    else mapped = new AIServiceError('PROVIDER_ERROR', 'AI provider request failed');
    const status = error?.status ?? error?.statusCode;
    if (Number.isInteger(status) && status >= 400 && status <= 599) mapped.providerStatus = status;
    if (error?.name === 'ApiError' && typeof error.message === 'string') {
        try {
            const response = JSON.parse(error.message).error;
            const reason = response?.details?.find((detail) => typeof detail?.reason === 'string')?.reason;
            if (typeof reason === 'string' && /^[A-Z_]{3,64}$/.test(reason)) mapped.providerReason = reason;
            const message = response?.message;
            if (typeof message === 'string') {
                if (/api key not valid|invalid api key/i.test(message)) mapped.providerIssue = 'INVALID_API_KEY';
                else if (/model.*(?:not found|not supported|unavailable)/i.test(message)) mapped.providerIssue = 'MODEL_UNAVAILABLE';
                else if (/token.*(?:exceed|limit)/i.test(message)) mapped.providerIssue = 'TOKEN_LIMIT';
            }
        } catch { /* Only structured, allowlisted diagnostics may enter logs. */ }
    }
    mapped.usage = usage;
    return mapped;
}

export class GeminiProvider {
    constructor(config, client = new GoogleGenAI({ apiKey: config.apiKey, httpOptions: { timeout: config.timeoutMs, retryOptions: { attempts: 1 } } })) {
        this.config = config;
        this.client = client;
    }

    async generate(prompt, systemInstruction) {
        let stage = 'count_tokens';
        try {
            const contents = prompt;
            // Gemini Developer API countTokens rejects config.systemInstruction; count its text with the prompt instead.
            const countContents = systemInstruction ? `${systemInstruction}\n\n${contents}` : contents;
            const count = await this.client.models.countTokens({ model: this.config.model, contents: countContents });
            if (!Number.isSafeInteger(count.totalTokens))
                throw new AIServiceError('PROVIDER_ERROR', 'AI provider did not return an input token count');
            if (count.totalTokens + (systemInstruction ? 16 : 0) > this.config.maxInputTokens)
                throw new AIServiceError('INPUT_LIMIT', 'AI input exceeds the configured token limit');
            stage = 'generate_content';
            const response = await this.client.models.generateContent({
                model: this.config.model,
                contents,
                config: { maxOutputTokens: this.config.maxOutputTokens, automaticContinuation: false, httpOptions: { timeout: this.config.timeoutMs, retryOptions: { attempts: 1 } }, ...(systemInstruction ? { systemInstruction } : {}) },
            });
            const content = response.text?.trim();
            if (!content) throw new AIServiceError('EMPTY_RESPONSE', 'AI provider returned no text');
            const usage = response.usageMetadata;
            return {
                content,
                usage: {
                    inputTokens: usage?.promptTokenCount ?? count.totalTokens ?? null,
                    outputTokens: usage?.candidatesTokenCount ?? null,
                    totalTokens: usage?.totalTokenCount ?? null,
                },
            };
        } catch (error) {
            const mapped = providerError(error);
            mapped.providerStage = stage;
            throw mapped;
        }
    }
}

export function createAIService(config = readAIConfig(), providers = {}) {
    if (!config.enabled) return {
        async generate() { throw new AIServiceError('DISABLED', 'AI features are disabled'); },
    };
    const provider = providers[config.provider] || (config.provider === 'gemini' ? new GeminiProvider(config) : null);
    if (!provider) throw new AIServiceError('CONFIGURATION', 'Unsupported AI provider');
    return {
        async generate({ prompt, systemInstruction }) {
            if (typeof prompt !== 'string' || !prompt.trim()) throw new AIServiceError('INVALID_INPUT', 'AI prompt is required');
            if (systemInstruction !== undefined && (typeof systemInstruction !== 'string' || !systemInstruction.trim()))
                throw new AIServiceError('INVALID_INPUT', 'AI system instruction must be text');
            return provider.generate(prompt.trim(), systemInstruction?.trim());
        },
    };
}

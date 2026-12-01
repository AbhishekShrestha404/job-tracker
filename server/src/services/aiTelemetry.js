const safeCodes = new Set(['TIMEOUT', 'RATE_LIMIT', 'INPUT_LIMIT', 'EMPTY_RESPONSE', 'PROVIDER_ERROR', 'AUTHENTICATION', 'ABANDONED', 'DISABLED', 'EXPIRED', 'STALE_VERSION']);

export function logAIEvent({ requestId, feature, status, durationMs, usage, errorCode, providerStatus, providerStage }) {
    console.info(JSON.stringify({
        event: 'ai_request', requestId, feature, status, durationMs,
        inputTokens: usage?.inputTokens ?? null,
        outputTokens: usage?.outputTokens ?? null,
        totalTokens: usage?.totalTokens ?? null,
        ...(errorCode ? { errorCode: safeCodes.has(errorCode) ? errorCode : 'OTHER' } : {}),
        ...(Number.isInteger(providerStatus) ? { providerStatus } : {}),
        ...(['count_tokens', 'generate_content'].includes(providerStage) ? { providerStage } : {}),
    }));
}

import { createHmac, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import User from '../models/User.js';
import CreditBalance from '../models/CreditBalance.js';
import CreditTransaction from '../models/CreditTransaction.js';
import AIRequest from '../models/AIRequest.js';
import AIQuota from '../models/AIQuota.js';
import AIUsageLog from '../models/AIUsageLog.js';
import { logAIEvent } from './aiTelemetry.js';

export class UsageError extends Error {
    constructor(code, message, status = 409) {
        super(message);
        this.name = 'UsageError';
        this.code = code;
        this.status = status;
    }
}

function limit(value, fallback, name) {
    const number = value === undefined || value === '' ? fallback : Number(value);
    if (!Number.isSafeInteger(number) || number <= 0) throw new UsageError('CONFIGURATION', `${name} must be a positive integer`, 503);
    return number;
}

export function readUsageConfig(env = process.env) {
    const config = {
        monthlyCredits: limit(env.AI_MONTHLY_USER_CREDITS, 10, 'AI_MONTHLY_USER_CREDITS'),
        generationCost: limit(env.AI_GENERATION_CREDIT_COST, 1, 'AI_GENERATION_CREDIT_COST'),
        regenerationCost: limit(env.AI_REGENERATION_CREDIT_COST, 1, 'AI_REGENERATION_CREDIT_COST'),
        maxConcurrent: limit(env.AI_MAX_CONCURRENT_REQUESTS_PER_USER, 1, 'AI_MAX_CONCURRENT_REQUESTS_PER_USER'),
        userPerMinute: limit(env.AI_USER_REQUESTS_PER_MINUTE, 3, 'AI_USER_REQUESTS_PER_MINUTE'),
        ipPerMinute: limit(env.AI_IP_REQUESTS_PER_MINUTE, 6, 'AI_IP_REQUESTS_PER_MINUTE'),
        globalPerMinute: limit(env.AI_GLOBAL_REQUESTS_PER_MINUTE, 10, 'AI_GLOBAL_REQUESTS_PER_MINUTE'),
        globalPerDay: limit(env.AI_GLOBAL_REQUESTS_PER_DAY, 200, 'AI_GLOBAL_REQUESTS_PER_DAY'),
        globalTokensPerDay: limit(env.AI_GLOBAL_TOKENS_PER_DAY, 100000, 'AI_GLOBAL_TOKENS_PER_DAY'),
        reservationTimeoutMs: limit(env.AI_RESERVATION_TIMEOUT_MS, 120000, 'AI_RESERVATION_TIMEOUT_MS'),
    };
    if (env.AI_PAID_FALLBACK_ENABLED && env.AI_PAID_FALLBACK_ENABLED !== 'false')
        throw new UsageError('CONFIGURATION', 'Paid fallback is not supported', 503);
    if (config.generationCost > config.monthlyCredits || config.regenerationCost > config.monthlyCredits)
        throw new UsageError('CONFIGURATION', 'AI credit cost exceeds monthly allowance', 503);
    if (config.reservationTimeoutMs > 24 * 60 * 60 * 1000)
        throw new UsageError('CONFIGURATION', 'AI reservation timeout must be at most one day', 503);
    return config;
}

export function creditPeriod(date = new Date()) {
    const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
    return { start, end };
}

function quotaKeys(date, userId) {
    const minute = date.toISOString().slice(0, 16);
    const day = date.toISOString().slice(0, 10);
    return { minuteKey: `global:minute:${minute}`, userMinuteKey: `user:${userId}:minute:${minute}`, dayKey: `global:day:${day}` };
}

async function transaction(action) {
    const session = await mongoose.startSession();
    try {
        let result;
        await session.withTransaction(async () => { result = await action(session); });
        return result;
    } finally { await session.endSession(); }
}

async function currentBalance(userId, config, session, now = new Date()) {
    const { start, end } = creditPeriod(now);
    return CreditBalance.findOneAndUpdate(
        { user: userId, periodStart: start },
        { $setOnInsert: { user: userId, allocatedCredits: config.monthlyCredits, consumedCredits: 0,
            reservedCredits: 0, periodStart: start, periodEnd: end } },
        { upsert: true, new: true, ...(session ? { session } : {}) }
    );
}

export async function getCreditUsage(userId, config = readUsageConfig(), now = new Date()) {
    await recoverAbandonedRequests(config, now);
    const balance = await currentBalance(userId, config, undefined, now);
    return {
        allocated: balance.allocatedCredits,
        consumed: balance.consumedCredits,
        reserved: balance.reservedCredits,
        remaining: Math.max(0, balance.allocatedCredits - balance.consumedCredits - balance.reservedCredits),
        renewsAt: balance.periodEnd,
        generationCost: config.generationCost,
        regenerationCost: config.regenerationCost,
    };
}

async function ensureQuota(key, expiresAt, session) {
    await AIQuota.findOneAndUpdate({ key }, { $setOnInsert: { key, requests: 0, spentTokens: 0, reservedTokens: 0, expiresAt } }, { upsert: true, session });
}

async function incrementRequestQuota(key, max, session) {
    const result = await AIQuota.updateOne({ key, requests: { $lt: max } }, { $inc: { requests: 1 } }, { session });
    if (!result.matchedCount) throw new UsageError('RATE_LIMIT', 'AI request limit reached. Try again later.', 429);
}

export async function findIdempotentRequest(userId, key, payloadHash) {
    const existing = await AIRequest.findOne({ user: userId, idempotencyKey: key });
    if (!existing) return null;
    if (existing.payloadHash !== payloadHash) throw new UsageError('IDEMPOTENCY_CONFLICT', 'This request key was already used for different content');
    if (existing.status === 'processing') throw new UsageError('IN_PROGRESS', 'This AI request is already processing');
    if (existing.status === 'failed') throw new UsageError(existing.errorCode || 'FAILED', 'The earlier request failed. Try again with a new request key');
    return existing;
}

export async function reserveAIRequest({ userId, ip, key, payloadHash, feature, applicationId, coverLetterId, baseVersion, aiConfig, usageConfig = readUsageConfig(), now = new Date() }) {
    await recoverAbandonedRequests(usageConfig, now);
    const existing = await findIdempotentRequest(userId, key, payloadHash);
    if (existing) return { existing };
    const { start, end } = creditPeriod(now);
    const { minuteKey, userMinuteKey, dayKey } = quotaKeys(now, userId);
    const ipHash = ip ? createHmac('sha256', process.env.JWT_SECRET).update(ip).digest('hex').slice(0, 32) : null;
    const ipMinuteKey = ipHash ? `ip:${ipHash}:minute:${now.toISOString().slice(0, 16)}` : null;
    const cost = feature === 'regeneration' ? usageConfig.regenerationCost : usageConfig.generationCost;
    const tokenBudget = aiConfig.maxInputTokens + aiConfig.maxOutputTokens;
    if (tokenBudget > usageConfig.globalTokensPerDay) throw new UsageError('QUOTA', 'AI token capacity is unavailable', 429);
    const requestId = randomUUID();
    try {
        const request = await transaction(async (session) => {
            await currentBalance(userId, usageConfig, session, now);
            const gate = await User.updateOne({ _id: userId, emailVerifiedAt: { $ne: null }, aiAccessSuspendedAt: null,
                $expr: { $lt: [{ $ifNull: ['$aiActiveRequests', 0] }, usageConfig.maxConcurrent] } },
            { $inc: { aiActiveRequests: 1 } }, { session });
            if (!gate.matchedCount) throw new UsageError('CONCURRENT', 'Another AI request is still running');
            const balance = await CreditBalance.updateOne({ user: userId, periodStart: start,
                $expr: { $lte: [{ $add: ['$consumedCredits', '$reservedCredits', cost] }, '$allocatedCredits'] } },
            { $inc: { reservedCredits: cost } }, { session });
            if (!balance.matchedCount) throw new UsageError('NO_CREDITS', 'Not enough credits. Credits renew next month');
            await ensureQuota(minuteKey, new Date(now.getTime() + 2 * 86400000), session);
            await ensureQuota(userMinuteKey, new Date(now.getTime() + 2 * 86400000), session);
            if (ipMinuteKey) await ensureQuota(ipMinuteKey, new Date(now.getTime() + 2 * 86400000), session);
            await ensureQuota(dayKey, new Date(now.getTime() + 3 * 86400000), session);
            await incrementRequestQuota(minuteKey, usageConfig.globalPerMinute, session);
            await incrementRequestQuota(userMinuteKey, usageConfig.userPerMinute, session);
            if (ipMinuteKey) await incrementRequestQuota(ipMinuteKey, usageConfig.ipPerMinute, session);
            await incrementRequestQuota(dayKey, usageConfig.globalPerDay, session);
            const tokens = await AIQuota.updateOne({ key: dayKey,
                $expr: { $lte: [{ $add: ['$spentTokens', '$reservedTokens', tokenBudget] }, usageConfig.globalTokensPerDay] } },
            { $inc: { reservedTokens: tokenBudget } }, { session });
            if (!tokens.matchedCount) throw new UsageError('QUOTA', 'AI token capacity is unavailable', 429);
            const [created] = await AIRequest.create([{ user: userId, idempotencyKey: key, requestId, payloadHash,
                feature, provider: aiConfig.provider, model: aiConfig.model, status: 'processing', application: applicationId, coverLetter: coverLetterId,
                baseVersion, creditCost: cost, periodStart: start, tokenBudget,
                minuteKey, userMinuteKey, dayKey, reservationStartedAt: now }], { session });
            await CreditTransaction.create([{ user: userId, requestId, transactionType: 'reservation', creditAmount: cost, periodStart: start }], { session });
            return created;
        });
        return { request };
    } catch (error) {
        if (error.code === 11000) {
            const duplicate = await findIdempotentRequest(userId, key, payloadHash);
            if (duplicate) return { existing: duplicate };
        }
        throw error;
    }
}

function usageFields(usage) {
    return {
        inputTokens: usage?.inputTokens ?? undefined,
        outputTokens: usage?.outputTokens ?? undefined,
        totalTokens: usage?.totalTokens ?? undefined,
    };
}

async function settleQuota(request, usage, session) {
    // Unknown provider usage is charged to the safety quota at the reserved maximum; it is not logged as measured usage.
    const spent = Number.isSafeInteger(usage?.totalTokens) ? usage.totalTokens : request.tokenBudget;
    await AIQuota.updateOne({ key: request.dayKey }, { $inc: { reservedTokens: -request.tokenBudget, spentTokens: spent } }, { session });
}

export async function completeAIRequest(request, { content, usage, aiConfig, started, persist }) {
    return transaction(async (session) => {
        const current = await AIRequest.findOne({ _id: request._id, status: 'processing' }).session(session);
        if (!current) throw new UsageError('EXPIRED', 'AI request expired. Try again with a new request key');
        const result = await persist(session);
        await CreditBalance.updateOne({ user: request.user, periodStart: request.periodStart },
            { $inc: { reservedCredits: -request.creditCost, consumedCredits: request.creditCost } }, { session });
        await User.updateOne({ _id: request.user }, { $inc: { aiActiveRequests: -1 } }, { session });
        await settleQuota(request, usage, session);
        await CreditTransaction.create([{ user: request.user, requestId: request.requestId, transactionType: 'consume',
            creditAmount: request.creditCost, periodStart: request.periodStart }], { session });
        await AIUsageLog.create([{ user: request.user, requestId: request.requestId, feature: request.feature,
            provider: aiConfig.provider, model: aiConfig.model, ...usageFields(usage),
            requestStatus: 'success', requestDurationMs: Date.now() - started }], { session });
        await AIRequest.updateOne({ _id: request._id, status: 'processing' }, { $set: {
            status: 'succeeded', coverLetter: result.coverLetterId, resultVersion: result.version,
            resultContent: result.content, resultUsage: usage,
        } }, { session });
        return result;
    });
}

export async function failAIRequest(request, { errorCode = 'FAILED', usage, aiConfig, started = Date.now(), providerStatus, providerStage }) {
    return transaction(async (session) => {
        const current = await AIRequest.findOne({ _id: request._id, status: 'processing' }).session(session);
        if (!current) return false;
        await CreditBalance.updateOne({ user: request.user, periodStart: request.periodStart },
            { $inc: { reservedCredits: -request.creditCost } }, { session });
        await User.updateOne({ _id: request.user }, { $inc: { aiActiveRequests: -1 } }, { session });
        await settleQuota(request, usage, session);
        await CreditTransaction.create([{ user: request.user, requestId: request.requestId, transactionType: 'release',
            creditAmount: request.creditCost, periodStart: request.periodStart }], { session });
        await AIUsageLog.create([{ user: request.user, requestId: request.requestId, feature: request.feature,
            provider: aiConfig?.provider || request.provider, model: aiConfig?.model || request.model, ...usageFields(usage),
            requestStatus: 'failed', requestDurationMs: Date.now() - started }], { session });
        await AIRequest.updateOne({ _id: request._id, status: 'processing' }, { $set: {
            status: 'failed', errorCode, resultUsage: usage,
            ...(providerStatus ? { providerStatus } : {}),
            ...(providerStage ? { providerStage } : {}),
        } }, { session });
        return true;
    });
}

export async function recordLateUsage(request, usage) {
    if (!usage || Object.values(usageFields(usage)).every((value) => value === undefined)) return;
    await transaction(async (session) => {
        const current = await AIRequest.findOne({ _id: request._id, status: 'failed' }).session(session);
        if (!current || current.resultUsage) return;
        await AIUsageLog.updateOne({ requestId: request.requestId }, { $set: usageFields(usage) }, { session });
        if (Number.isSafeInteger(usage.totalTokens)) {
            await AIQuota.updateOne({ key: request.dayKey },
                { $inc: { spentTokens: usage.totalTokens - request.tokenBudget } }, { session });
        }
        await AIRequest.updateOne({ _id: request._id, status: 'failed' }, { $set: { resultUsage: usage } }, { session });
    });
}

export async function recoverAbandonedRequests(config = readUsageConfig(), now = new Date()) {
    const cutoff = new Date(now.getTime() - config.reservationTimeoutMs);
    const abandoned = await AIRequest.find({ status: 'processing', reservationStartedAt: { $lte: cutoff } }).limit(50);
    for (const request of abandoned) {
        if (await failAIRequest(request, { errorCode: 'ABANDONED' }))
            logAIEvent({ requestId: request.requestId, feature: request.feature, status: 'failed', durationMs: now - request.reservationStartedAt, errorCode: 'ABANDONED' });
    }
    return abandoned.length;
}

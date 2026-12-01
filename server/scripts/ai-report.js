import 'dotenv/config';
import mongoose from 'mongoose';
import AIUsageLog from '../src/models/AIUsageLog.js';
import AIRequest from '../src/models/AIRequest.js';
import AIQuota from '../src/models/AIQuota.js';
import CreditTransaction from '../src/models/CreditTransaction.js';
import { readUsageConfig } from '../src/services/aiCredits.js';

if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
const now = new Date();
const since = new Date(now.getTime() - 86400000);
await mongoose.connect(process.env.MONGODB_URI);
try {
    const [usage, failed, credits, quota, processing] = await Promise.all([
        AIUsageLog.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: {
            _id: { feature: '$feature', status: '$requestStatus' }, count: { $sum: 1 },
            averageDurationMs: { $avg: '$requestDurationMs' }, inputTokens: { $sum: '$inputTokens' },
            outputTokens: { $sum: '$outputTokens' }, totalTokens: { $sum: '$totalTokens' },
        } }]),
        AIRequest.aggregate([{ $match: { updatedAt: { $gte: since }, status: 'failed' } }, { $group: { _id: '$errorCode', count: { $sum: 1 } } }]),
        CreditTransaction.aggregate([{ $match: { createdAt: { $gte: since }, transactionType: 'consume' } }, { $group: { _id: null, consumed: { $sum: '$creditAmount' } } }]),
        AIQuota.findOne({ key: `global:day:${now.toISOString().slice(0, 10)}` }).lean(),
        AIRequest.countDocuments({ status: 'processing', reservationStartedAt: { $lt: new Date(now.getTime() - readUsageConfig().reservationTimeoutMs) } }),
    ]);
    const config = readUsageConfig();
    console.log(JSON.stringify({ periodStart: since.toISOString(), periodEnd: now.toISOString(), usage,
        failedByCode: failed, creditsConsumed: credits[0]?.consumed || 0, abandonedReservationsPending: processing,
        globalQuota: { remainingRequests: config.globalPerDay - (quota?.requests || 0),
            remainingTokens: config.globalTokensPerDay - (quota?.spentTokens || 0) - (quota?.reservedTokens || 0) } }, null, 2));
} finally { await mongoose.disconnect(); }

import mongoose from 'mongoose';

const aiUsageLogSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestId: { type: String, required: true, unique: true },
    feature: { type: String, required: true },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    inputTokens: { type: Number, min: 0 },
    outputTokens: { type: Number, min: 0 },
    totalTokens: { type: Number, min: 0 },
    requestStatus: { type: String, required: true },
    requestDurationMs: { type: Number, required: true, min: 0 },
    estimatedCost: { type: Number, min: 0 },
    createdAt: { type: Date, default: Date.now, immutable: true },
});

aiUsageLogSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model('AIUsageLog', aiUsageLogSchema);

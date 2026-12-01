import mongoose from 'mongoose';

const aiRequestSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKey: { type: String, required: true },
    requestId: { type: String, required: true, unique: true },
    payloadHash: { type: String, required: true },
    feature: { type: String, enum: ['generation', 'regeneration'], required: true },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    status: { type: String, enum: ['processing', 'succeeded', 'failed'], required: true },
    application: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    coverLetter: { type: mongoose.Schema.Types.ObjectId, ref: 'CoverLetter' },
    baseVersion: { type: Number },
    resultVersion: { type: Number },
    resultContent: { type: String },
    resultUsage: { type: mongoose.Schema.Types.Mixed },
    errorCode: { type: String },
    providerStatus: { type: Number, min: 400, max: 599 },
    providerStage: { type: String, enum: ['count_tokens', 'generate_content'] },
    creditCost: { type: Number, required: true, min: 0 },
    periodStart: { type: Date, required: true },
    tokenBudget: { type: Number, required: true, min: 0 },
    minuteKey: { type: String, required: true },
    userMinuteKey: { type: String, required: true },
    dayKey: { type: String, required: true },
    reservationStartedAt: { type: Date, required: true },
}, { timestamps: true });

aiRequestSchema.index({ user: 1, idempotencyKey: 1 }, { unique: true });
aiRequestSchema.index({ status: 1, reservationStartedAt: 1 });

export default mongoose.model('AIRequest', aiRequestSchema);

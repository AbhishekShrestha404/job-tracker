import mongoose from 'mongoose';

const aiQuotaSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    requests: { type: Number, required: true, default: 0, min: 0 },
    spentTokens: { type: Number, required: true, default: 0, min: 0 },
    reservedTokens: { type: Number, required: true, default: 0, min: 0 },
    expiresAt: { type: Date, required: true },
});

aiQuotaSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('AIQuota', aiQuotaSchema);

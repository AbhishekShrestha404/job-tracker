import mongoose from 'mongoose';

const pendingRegistrationSchema = new mongoose.Schema({
    canonicalEmail: { type: String, required: true, unique: true },
    email: { type: String, required: true },
    name: { type: String, required: true },
    passwordHash: { type: String, required: true, select: false },
    codeHash: { type: String, required: true, select: false },
    resendTokenHash: { type: String, required: true, select: false },
    attemptsLeft: { type: Number, required: true, min: 0 },
    sentAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    status: { type: String, enum: ['pending', 'claiming'], default: 'pending' },
}, { timestamps: true });

pendingRegistrationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('PendingRegistration', pendingRegistrationSchema);

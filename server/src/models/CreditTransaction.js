import mongoose from 'mongoose';

const creditTransactionSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestId: { type: String, required: true },
    transactionType: { type: String, required: true },
    creditAmount: { type: Number, required: true, min: 0 },
    periodStart: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now, immutable: true },
});

creditTransactionSchema.index({ user: 1, createdAt: -1 });
creditTransactionSchema.index({ requestId: 1, transactionType: 1 }, { unique: true });

export default mongoose.model('CreditTransaction', creditTransactionSchema);

import mongoose from 'mongoose';

const creditBalanceSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    allocatedCredits: { type: Number, required: true, min: 0, default: 0 },
    consumedCredits: { type: Number, required: true, min: 0, default: 0 },
    reservedCredits: { type: Number, required: true, min: 0, default: 0 },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
});

export default mongoose.model('CreditBalance', creditBalanceSchema);

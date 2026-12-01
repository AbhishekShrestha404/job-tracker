import mongoose from 'mongoose';

const coverLetterSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    application: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    content: { type: String, required: true },
    sourceDetails: { type: mongoose.Schema.Types.Mixed, default: {} },
    currentVersion: { type: Number, required: true, min: 1 },
}, { timestamps: true });

coverLetterSchema.index({ user: 1, application: 1 });

export default mongoose.model('CoverLetter', coverLetterSchema);

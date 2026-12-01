import mongoose from 'mongoose';

const coverLetterVersionSchema = new mongoose.Schema({
    coverLetter: { type: mongoose.Schema.Types.ObjectId, ref: 'CoverLetter', required: true },
    versionNumber: { type: Number, required: true, min: 1 },
    content: { type: String, required: true },
    tone: { type: String, trim: true },
    language: { type: String, trim: true },
    length: { type: String, trim: true },
    additionalContext: { type: String, trim: true },
    revisionInstructions: { type: String, trim: true },
    creationType: { type: String, enum: ['generated', 'manually edited'], required: true },
    restoredFromVersion: { type: Number, min: 1 },
    createdAt: { type: Date, default: Date.now, immutable: true },
});

coverLetterVersionSchema.index({ coverLetter: 1, versionNumber: 1 }, { unique: true });

export default mongoose.model('CoverLetterVersion', coverLetterVersionSchema);

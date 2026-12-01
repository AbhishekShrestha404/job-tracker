import mongoose from 'mongoose';

const resumeSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    fileKey: { type: mongoose.Schema.Types.ObjectId, required: true },
    mimeType: { type: String, enum: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], required: true },
    size: { type: Number, required: true },
    extractedText: { type: String, default: '', select: false },
    isDefault: { type: Boolean, default: false },
    processingStatus: { type: String, enum: ['processing', 'ready', 'failed'], default: 'processing' },
}, { timestamps: true });

resumeSchema.index({ user: 1, isDefault: 1 }, { unique: true, partialFilterExpression: { isDefault: true } });
export default mongoose.model('Resume', resumeSchema);

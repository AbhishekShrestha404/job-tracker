import mongoose from 'mongoose';

const careerProfileSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    phoneNumber: { type: String, trim: true, maxlength: 30 },
    professionalSummary: { type: String, trim: true, maxlength: 4000 },
    skills: { type: String, trim: true, maxlength: 4000 },
    workExperience: { type: String, trim: true, maxlength: 12000 },
    education: { type: String, trim: true, maxlength: 6000 },
    projects: { type: String, trim: true, maxlength: 8000 },
    achievements: { type: String, trim: true, maxlength: 6000 },
    professionalLinks: {
        portfolioUrl: { type: String, trim: true, maxlength: 2048 },
        linkedinUrl: { type: String, trim: true, maxlength: 2048 },
    },
}, { timestamps: true });

export default mongoose.model('CareerProfile', careerProfileSchema);

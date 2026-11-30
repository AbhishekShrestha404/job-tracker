import mongoose from 'mongoose';

export const STATUSES = ['wishlist', 'applied', 'interview', 'offer', 'rejected'];

const applicationSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        company: {
            type: String,
            required: [true, 'Company is required'],
            trim: true,
            maxlength: 100,
        },
        role: {
            type: String,
            required: [true, 'Role is required'],
            trim: true,
            maxlength: 100,
        },
        jobUrl: { type: String, trim: true },
        status: {
            type: String,
            enum: STATUSES,
            default: 'applied',
        },
        publishedDate: { type: Date },
        deadline: { type: Date },
        salaryRange: { type: String, trim: true },
        salaryMin: { type: Number, min: [0, 'Minimum salary cannot be negative'] },
        salaryMax: {
            type: Number,
            min: [0, 'Maximum salary cannot be negative'],
            validate: {
                validator(value) {
                    return value == null || this.salaryMin == null || value >= this.salaryMin;
                },
                message: 'Maximum salary must be at least the minimum salary',
            },
        },
        salaryCurrency: {
            type: String,
            trim: true,
            uppercase: true,
            match: [/^[A-Z]{3}$/, 'Currency must be a three-letter code'],
        },
        salaryPeriod: {
            type: String,
            enum: ['hour', 'week', 'month', 'year'],
        },
        location: { type: String, trim: true },
        notes: { type: String, maxlength: 2000 },
        position: { type: Number, default: 0 }, // order within a column
    },
    { timestamps: true }
);

applicationSchema.pre('validate', function () {
    if (this.publishedDate && this.deadline && this.deadline < this.publishedDate) {
        this.invalidate('deadline', 'Deadline must be on or after the published date');
    }
    if (this.salaryMin != null || this.salaryMax != null) {
        if (!this.salaryCurrency) this.invalidate('salaryCurrency', 'Currency is required when salary is entered');
        if (!this.salaryPeriod) this.invalidate('salaryPeriod', 'Pay period is required when salary is entered');
    }
});

// Fast lookup of one user's board, grouped by column
applicationSchema.index({ user: 1, status: 1, position: 1 });

export default mongoose.model('Application', applicationSchema);

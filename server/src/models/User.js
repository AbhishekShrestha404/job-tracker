import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { canonicalEmail, normalizeEmail } from '../services/emailEligibility.js';

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, 'Name is required'],
            trim: true,
            maxlength: 50,
        },
        email: {
            type: String,
            required: [true, 'Email is required'],
            unique: true,
            lowercase: true,
            trim: true,
            match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
        },
        canonicalEmail: { type: String, unique: true, sparse: true, select: false },
        emailVerifiedAt: { type: Date, default: null },
        emailVerificationToken: { type: String, select: false },
        emailVerificationExpires: { type: Date, select: false },
        emailVerificationSentAt: { type: Date, select: false },
        aiAccessSuspendedAt: { type: Date, default: null },
        password: {
            type: String,
            required() { return !this.googleId; },
            minlength: 8,
            select: false, // never returned in queries unless asked for
        },
        googleId: { type: String, unique: true, sparse: true, select: false },
        avatarUrl: { type: String, trim: true },
        avatarData: { type: Buffer, select: false },
        avatarMimeType: { type: String, enum: ['image/png', 'image/jpeg', 'image/webp'] },
        hasAvatar: { type: Boolean, default: false },
        avatarHidden: { type: Boolean, default: false },
        provider: { type: String, enum: ['password', 'google'], default: 'password' },
        resetPasswordToken: { type: String, select: false },
        resetPasswordExpires: { type: Date, select: false },
        sessionVersion: { type: Number, default: 0 },
        aiActiveRequests: { type: Number, default: 0, min: 0 },
        aiPolicyConsent: {
            version: { type: String },
            acceptedAt: { type: Date },
        },
    },
    { timestamps: true }
);

// Hash the password before saving, only if it changed
userSchema.pre('save', async function () {
    if (this.isModified('email')) {
        this.email = normalizeEmail(this.email);
        this.canonicalEmail = canonicalEmail(this.email);
    }
    if (!this.isModified('password')) return;
    if (this.$locals.passwordAlreadyHashed) return;
    this.password = await bcrypt.hash(this.password, 12);
});

userSchema.virtual('passwordAlreadyHashed').set(function (value) {
    this.$locals.passwordAlreadyHashed = value === true;
});

// Compare a login attempt with the stored hash
userSchema.methods.matchPassword = function (candidate) {
    return this.password ? bcrypt.compare(candidate, this.password) : false;
};

export default mongoose.model('User', userSchema);

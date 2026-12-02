import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import nodemailer from 'nodemailer';
import User from '../models/User.js';
import PendingRegistration from '../models/PendingRegistration.js';
import Application from '../models/Application.js';
import CareerProfile from '../models/CareerProfile.js';
import CoverLetter from '../models/CoverLetter.js';
import CoverLetterVersion from '../models/CoverLetterVersion.js';
import AIUsageLog from '../models/AIUsageLog.js';
import CreditBalance from '../models/CreditBalance.js';
import CreditTransaction from '../models/CreditTransaction.js';
import AIRequest from '../models/AIRequest.js';
import Resume from '../models/Resume.js';
import { deleteResumeFile } from '../services/resumeStorage.js';
import { clearSession, createSession } from '../auth/session.js';
import { canonicalEmail, disposableEmail, normalizeEmail } from '../services/emailEligibility.js';
import { sendVerificationEmail, verificationDigest, verificationEmailConfigured, registrationCode, registrationCodeDigest, sendRegistrationCode } from '../services/emailVerification.js';

const googleClient = new OAuth2Client();
const publicUser = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    aiAccessSuspended: Boolean(user.aiAccessSuspendedAt),
    provider: user.provider || 'password',
    avatarUrl: user.avatarHidden ? null : user.hasAvatar ? `/api/auth/avatar?v=${new Date(user.updatedAt || Date.now()).getTime()}` : user.avatarUrl || null,
});

const sendAuthResponse = (res, statusCode, user) => {
    createSession(res, user);
    res.status(statusCode).json({ user: publicUser(user) });
};

async function verifiedGooglePayload(credential) {
    const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
    });
    return ticket.getPayload();
}

function googleAvatarUrl(picture) {
    if (typeof picture !== 'string') return null;
    try {
        const url = new URL(picture);
        return url.protocol === 'https:' && (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com'))
            ? url.toString() : null;
    } catch { return null; }
}

async function issueRegistrationCode({ email, name, passwordHash, registrationToken = randomBytes(32).toString('hex') }) {
    const code = registrationCode();
    const canonical = canonicalEmail(email);
    const codeHash = registrationCodeDigest(canonical, code);
    const now = new Date();
    try {
        await PendingRegistration.findOneAndUpdate({ canonicalEmail: canonical,
            status: 'pending', sentAt: { $lte: new Date(now.getTime() - 60000) } },
        { $set: { email, name, passwordHash, codeHash, resendTokenHash: verificationDigest(registrationToken), attemptsLeft: 5, sentAt: now,
            expiresAt: new Date(now.getTime() + 10 * 60000), status: 'pending' } },
        { upsert: true, new: true, runValidators: true });
    } catch (error) {
        if (error.code === 11000) return { status: 429, message: 'Wait a minute before requesting another code' };
        throw error;
    }
    if (!await sendRegistrationCode(email, code)) {
        await PendingRegistration.deleteOne({ canonicalEmail: canonical, codeHash });
        return { status: 503, message: 'Verification code could not be sent. Please try again later.' };
    }
    return { status: 202, message: 'Verification code sent. Enter it within 10 minutes.', registrationToken };
}

export async function register(req, res, next) {
    try {
        const { name, email, password } = req.body;
        const normalized = normalizeEmail(email);
        if (!/^\S+@\S+\.\S+$/.test(normalized)) return res.status(400).json({ message: 'Enter a valid email address' });
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 50 ||
            typeof password !== 'string' || password.length < 8 || password.length > 128)
            return res.status(400).json({ message: 'Name and password of 8 to 128 characters are required' });
        if (disposableEmail(normalized)) return res.status(400).json({ message: 'Use a permanent email address' });
        if (await User.findOne({ $or: [{ email: normalized }, { canonicalEmail: canonicalEmail(normalized) }] }))
            return res.status(409).json({ message: 'An account with this email already exists' });
        if (!verificationEmailConfigured())
            return res.status(503).json({ message: 'Email verification is not configured yet. Please try again later.' });
        const result = await issueRegistrationCode({ email: normalized, name: name.trim(), passwordHash: await bcrypt.hash(password, 12) });
        res.status(result.status).json(result);
    } catch (err) {
        next(err);
    }
}

export async function resendRegistrationCode(req, res, next) {
    try {
        const email = normalizeEmail(req.body?.email);
        if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address' });
        if (!verificationEmailConfigured())
            return res.status(503).json({ message: 'Email verification is not configured yet. Please try again later.' });
        const registrationToken = req.body?.registrationToken;
        if (typeof registrationToken !== 'string' || !/^[a-f0-9]{64}$/.test(registrationToken))
            return res.status(400).json({ message: 'Start registration again to get a code' });
        const pending = await PendingRegistration.findOne({ canonicalEmail: canonicalEmail(email),
            resendTokenHash: verificationDigest(registrationToken), status: 'pending' }).select('+passwordHash');
        if (!pending) return res.status(400).json({ message: 'Start registration again to get a code' });
        const result = await issueRegistrationCode({ email: pending.email, name: pending.name,
            passwordHash: pending.passwordHash, registrationToken });
        res.status(result.status).json(result);
    } catch (error) { next(error); }
}

export async function verifyRegistration(req, res, next) {
    try {
        const email = normalizeEmail(req.body?.email);
        const code = req.body?.code;
        if (!/^\S+@\S+\.\S+$/.test(email) || typeof code !== 'string' || !/^\d{6}$/.test(code))
            return res.status(400).json({ message: 'Enter the six-digit code sent to your email' });
        const canonical = canonicalEmail(email);
        const pending = await PendingRegistration.findOneAndUpdate({ canonicalEmail: canonical,
            codeHash: registrationCodeDigest(canonical, code), status: 'pending',
            expiresAt: { $gt: new Date() }, attemptsLeft: { $gt: 0 } },
        { $set: { status: 'claiming' } }, { new: true }).select('+passwordHash');
        if (!pending) {
            await PendingRegistration.updateOne({ canonicalEmail: canonical, status: 'pending',
                expiresAt: { $gt: new Date() }, attemptsLeft: { $gt: 0 } }, { $inc: { attemptsLeft: -1 } });
            return res.status(400).json({ message: 'Code is invalid, expired, or has too many attempts' });
        }
        let user;
        try {
            user = await User.create({ name: pending.name, email: pending.email,
                password: pending.passwordHash, passwordAlreadyHashed: true, emailVerifiedAt: new Date() });
        } catch (error) {
            await PendingRegistration.updateOne({ _id: pending._id, status: 'claiming' }, { $set: { status: 'pending' } });
            if (error.code === 11000) return res.status(409).json({ message: 'An account with this email already exists' });
            throw error;
        }
        await PendingRegistration.deleteOne({ _id: pending._id }).catch(() => {});
        sendAuthResponse(res, 201, user);
    } catch (error) { next(error); }
}

export async function login(req, res, next) {
    try {
        const { email, password } = req.body;

        if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
            return res.status(400).json({ message: 'Email and password are required' });
        }

        // password has select:false, so ask for it explicitly
        const user = await User.findOne({ email: normalizeEmail(email) }).select('+password +googleId');

        if (!user || !(await user.matchPassword(password))) {
            // same message for both cases, so attackers can't tell which emails exist
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        sendAuthResponse(res, 200, user);
    } catch (err) {
        next(err);
    }
}

export function getMe(req, res) {
    res.json({ user: publicUser(req.user) });
}

export async function getAvatar(req, res, next) {
    try {
        const user = await User.findById(req.user._id).select('+avatarData');
        if (!user?.hasAvatar || !user.avatarData) return res.status(404).json({ message: 'Profile picture not found' });
        res.set({ 'Content-Type': user.avatarMimeType, 'X-Content-Type-Options': 'nosniff' });
        res.send(user.avatarData);
    } catch (error) { next(error); }
}

export async function updateAvatar(req, res, next) {
    try {
        const buffer = req.file?.buffer;
        if (!buffer) return res.status(400).json({ message: 'Choose a PNG, JPEG, or WebP picture' });
        const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        const jpeg = buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
        const webp = buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP';
        const mime = png ? 'image/png' : jpeg ? 'image/jpeg' : webp ? 'image/webp' : null;
        if (!mime) return res.status(400).json({ message: 'Picture must be a valid PNG, JPEG, or WebP' });
        const user = await User.findByIdAndUpdate(req.user._id,
            { $set: { avatarData: buffer, avatarMimeType: mime, hasAvatar: true, avatarHidden: false } }, { new: true });
        res.json({ user: publicUser(user) });
    } catch (error) { next(error); }
}

export async function deleteAvatar(req, res, next) {
    try {
        const user = await User.findByIdAndUpdate(req.user._id,
            { $unset: { avatarData: 1, avatarMimeType: 1 }, $set: { hasAvatar: false, avatarHidden: true } }, { new: true });
        res.json({ user: publicUser(user) });
    } catch (error) { next(error); }
}

export function logout(req, res) {
    clearSession(res);
    res.json({ message: 'Signed out' });
}

export async function googleLogin(req, res, next) {
    try {
        if (!process.env.GOOGLE_CLIENT_ID)
            return res.status(503).json({ message: 'Google sign in is not configured' });
        if (typeof req.body.credential !== 'string' || !req.body.credential)
            return res.status(400).json({ message: 'Google credential is required' });

        let payload;
        try {
            payload = await verifiedGooglePayload(req.body.credential);
        } catch {
            return res.status(401).json({ message: 'Google sign in could not be verified' });
        }
        if (!payload?.sub || !payload.email || payload.email_verified !== true)
            return res.status(401).json({ message: 'A verified Google email is required' });

        const email = normalizeEmail(payload.email);
        if (disposableEmail(email)) return res.status(400).json({ message: 'Use a permanent email address' });
        const avatarUrl = googleAvatarUrl(payload.picture);
        let user = await User.findOne({ googleId: payload.sub }).select('+googleId');
        if (!user) {
            const existing = await User.findOne({ $or: [{ email }, { canonicalEmail: canonicalEmail(email) }] }).select('+googleId');
            if (existing) {
                return res.status(409).json({ message: 'An account with this email already exists. Sign in using its original method.' });
            }
            user = await User.create({
                googleId: payload.sub,
                provider: 'google',
                email,
                emailVerifiedAt: new Date(),
                name: (payload.name || email.split('@')[0]).slice(0, 50),
                avatarUrl,
            });
        } else {
            if (user.email !== email) return res.status(409).json({ message: 'Google account email changed. Contact support.' });
            const updates = { emailVerifiedAt: new Date() };
            if (avatarUrl) updates.avatarUrl = avatarUrl;
            await User.updateOne({ _id: user._id }, { $set: updates });
            Object.assign(user, updates);
        }
        sendAuthResponse(res, 200, user);
    } catch (err) {
        next(err);
    }
}

export async function resendVerification(req, res, next) {
    try {
        if (req.user.emailVerifiedAt) return res.json({ message: 'Email is already verified' });
        if (disposableEmail(req.user.email)) return res.status(400).json({ message: 'Use a permanent email address' });
        if (!verificationEmailConfigured())
            return res.status(503).json({ message: 'Email verification is not configured yet. Please try again later.' });
        const user = await User.findById(req.user._id).select('+emailVerificationSentAt');
        if (user.emailVerificationSentAt && Date.now() - user.emailVerificationSentAt.getTime() < 60000)
            return res.status(429).json({ message: 'Wait a minute before requesting another email' });
        const sent = await sendVerificationEmail(user);
        if (!sent) return res.status(503).json({ message: 'Verification email is temporarily unavailable' });
        res.json({ message: 'Verification email sent' });
    } catch (error) { next(error); }
}

export async function confirmVerification(req, res, next) {
    try {
        const token = req.body?.token;
        if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
            return res.status(400).json({ message: 'Verification link is invalid' });
        const user = await User.findOneAndUpdate({
            emailVerificationToken: verificationDigest(token),
            emailVerificationExpires: { $gt: new Date() }, emailVerifiedAt: null,
        }, { $set: { emailVerifiedAt: new Date() }, $unset: {
            emailVerificationToken: 1, emailVerificationExpires: 1, emailVerificationSentAt: 1,
        } }, { new: true });
        if (!user) return res.status(400).json({ message: 'Verification link is invalid or expired' });
        res.json({ message: 'Email verified' });
    } catch (error) { next(error); }
}

export async function forgotPassword(req, res, next) {
    try {
        const email = req.body.email;
        if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim()))
            return res.status(400).json({ message: 'Enter a valid email address' });
        if (!process.env.SMTP_URL || !process.env.MAIL_FROM || !process.env.CLIENT_URL)
            return res.status(503).json({ message: 'Password recovery is not configured' });

        const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+googleId');
        if (user && !user.googleId) {
            const token = randomBytes(32).toString('hex');
            const digest = createHash('sha256').update(token).digest('hex');
            await User.updateOne({ _id: user._id }, { $set: {
                resetPasswordToken: digest,
                resetPasswordExpires: new Date(Date.now() + 60 * 60 * 1000),
            } });

            const link = new URL('/reset-password', process.env.CLIENT_URL);
            link.searchParams.set('token', token);
            link.searchParams.set('email', user.email);
            try {
                const transport = nodemailer.createTransport(process.env.SMTP_URL);
                await transport.sendMail({
                    from: process.env.MAIL_FROM,
                    to: user.email,
                    subject: 'Reset your JobTracker password',
                    text: `Use this link to reset your password within one hour:\n\n${link.toString()}\n\nIf you did not request this, you can ignore this message.`,
                });
            } catch (err) {
                await User.updateOne({ _id: user._id, resetPasswordToken: digest }, {
                    $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 },
                });
                return res.status(503).json({ message: 'Password recovery is temporarily unavailable' });
            }
        }
        res.json({ message: 'If this email has a password account, a reset link has been sent.' });
    } catch (err) {
        next(err);
    }
}

export async function resetPassword(req, res, next) {
    try {
        const { email, token, password } = req.body;
        if (typeof email !== 'string' || typeof token !== 'string' ||
            !/^[a-f0-9]{64}$/.test(token) || typeof password !== 'string' || password.length < 8)
            return res.status(400).json({ message: 'Valid email, reset token, and password of at least 8 characters are required' });

        const digest = createHash('sha256').update(token).digest('hex');
        const filter = {
            email: email.trim().toLowerCase(),
            resetPasswordToken: digest,
            resetPasswordExpires: { $gt: new Date() },
        };
        const hash = await bcrypt.hash(password, 12);
        const result = await User.updateOne(filter, {
            $set: { password: hash },
            $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 },
            $inc: { sessionVersion: 1 },
        });
        if (!result.modifiedCount) return res.status(400).json({ message: 'Reset link is invalid or expired' });
        clearSession(res);
        res.json({ message: 'Password updated. Sign in with your new password.' });
    } catch (err) {
        next(err);
    }
}

export async function updateProfile(req, res, next) {
    try {
        if (typeof req.body.name !== 'string' || !req.body.name.trim())
            return res.status(400).json({ message: 'Name is required' });
        const user = await User.findByIdAndUpdate(
            req.user._id,
            { $set: { name: req.body.name.trim() } },
            { new: true, runValidators: true }
        );
        res.json({ user: publicUser(user) });
    } catch (err) {
        next(err);
    }
}

export async function changePassword(req, res, next) {
    try {
        const { currentPassword, newPassword } = req.body;
        if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8)
            return res.status(400).json({ message: 'Current password and a new password of at least 8 characters are required' });
        const user = await User.findById(req.user._id).select('+password +googleId');
        if (!user.password) return res.status(400).json({ message: 'This account uses Google sign in' });
        if (!(await user.matchPassword(currentPassword)))
            return res.status(401).json({ message: 'Current password is incorrect' });
        user.password = newPassword;
        user.sessionVersion += 1;
        await user.save();
        sendAuthResponse(res, 200, user);
    } catch (err) {
        next(err);
    }
}

export async function deleteAccount(req, res, next) {
    try {
        const proof = req.body || {};
        const user = await User.findById(req.user._id).select('+password +googleId');
        if (!user) return res.status(401).json({ message: 'Account no longer exists' });

        if (user.provider === 'google') {
            if (!process.env.GOOGLE_CLIENT_ID || typeof proof.credential !== 'string' || !proof.credential)
                return res.status(400).json({ message: 'Confirm your Google account to continue' });
            let payload;
            try { payload = await verifiedGooglePayload(proof.credential); }
            catch { return res.status(401).json({ message: 'Google account could not be verified' }); }
            if (payload?.sub !== user.googleId)
                return res.status(401).json({ message: 'Confirm with the Google account linked to JobTracker' });
        } else {
            if (typeof proof.password !== 'string' || !(await user.matchPassword(proof.password)))
                return res.status(401).json({ message: 'Current password is incorrect' });
        }

        const letters = await CoverLetter.find({ user: user._id }).select('_id');
        await CoverLetterVersion.deleteMany({ coverLetter: { $in: letters.map((letter) => letter._id) } });
        await CoverLetter.deleteMany({ user: user._id });
        await CareerProfile.deleteMany({ user: user._id });
        const resumes = await Resume.find({ user: user._id });
        for (const resume of resumes) await deleteResumeFile(resume.fileKey);
        await Resume.deleteMany({ user: user._id });
        await AIUsageLog.deleteMany({ user: user._id });
        await CreditBalance.deleteMany({ user: user._id });
        await CreditTransaction.deleteMany({ user: user._id });
        await AIRequest.deleteMany({ user: user._id });
        await Application.deleteMany({ user: user._id });
        await User.deleteOne({ _id: user._id });
        clearSession(res);
        res.json({ message: 'Account deleted' });
    } catch (err) { next(err); }
}

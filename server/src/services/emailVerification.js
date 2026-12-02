import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { Resend } from 'resend';
import User from '../models/User.js';

export const verificationDigest = (token) => createHash('sha256').update(token).digest('hex');
export const registrationCode = () => String(randomInt(0, 1000000)).padStart(6, '0');
export const registrationCodeDigest = (email, code) => createHmac('sha256', process.env.JWT_SECRET)
    .update(`${email}:${code}`).digest('hex');

export function verificationEmailConfigured(env = process.env) {
    return Boolean(env.RESEND_API_KEY && env.VERIFICATION_EMAIL_FROM && env.CLIENT_URL);
}

export async function sendRegistrationCode(email, code) {
    if (!verificationEmailConfigured()) return false;
    try {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const { error } = await resend.emails.send({
            from: process.env.VERIFICATION_EMAIL_FROM,
            to: email,
            subject: 'Your JobTracker verification code',
            text: `Your JobTracker verification code is ${code}. It expires in 10 minutes.\n\nIf you did not request this, you can ignore this message.`,
        });
        if (error) throw error;
        return true;
    } catch (error) {
        const providerCode = typeof error?.name === 'string' && /^[a-z_]{1,60}$/i.test(error.name) ? error.name : 'unknown';
        console.warn('Registration code delivery failed', {
            providerCode, providerStatus: Number.isInteger(error?.statusCode) ? error.statusCode : undefined,
        });
        return false;
    }
}

export async function sendVerificationEmail(user) {
    if (!verificationEmailConfigured()) return false;
    const token = randomBytes(32).toString('hex');
    const digest = verificationDigest(token);
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const link = new URL('/verify-email', process.env.CLIENT_URL);
    link.searchParams.set('token', token);
    await User.updateOne({ _id: user._id, emailVerifiedAt: null }, { $set: {
        emailVerificationToken: digest, emailVerificationExpires: expires,
        emailVerificationSentAt: new Date(),
    } });
    try {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const { error } = await resend.emails.send({
            from: process.env.VERIFICATION_EMAIL_FROM,
            to: user.email,
            subject: 'Verify your JobTracker email',
            text: `Verify your email within 24 hours: ${link.toString()}\n\nIf you did not create this account, you can ignore this message.`,
        });
        if (error) throw error;
        return true;
    } catch (error) {
        const providerCode = typeof error?.name === 'string' && /^[a-z_]{1,60}$/i.test(error.name) ? error.name : 'unknown';
        console.warn('Verification email delivery failed', {
            providerCode, providerStatus: Number.isInteger(error?.statusCode) ? error.statusCode : undefined,
        });
        await User.updateOne({ _id: user._id, emailVerificationToken: digest }, { $unset: {
            emailVerificationToken: 1, emailVerificationExpires: 1, emailVerificationSentAt: 1,
        } });
        return false;
    }
}

import { createHash, randomBytes } from 'node:crypto';
import { Resend } from 'resend';
import User from '../models/User.js';

export const verificationDigest = (token) => createHash('sha256').update(token).digest('hex');

export async function sendVerificationEmail(user) {
    if (!process.env.RESEND_API_KEY || !process.env.VERIFICATION_EMAIL_FROM || !process.env.CLIENT_URL)
        return false;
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
        if (error) throw new Error('Email delivery failed');
        return true;
    } catch {
        await User.updateOne({ _id: user._id, emailVerificationToken: digest }, { $unset: {
            emailVerificationToken: 1, emailVerificationExpires: 1, emailVerificationSentAt: 1,
        } });
        return false;
    }
}

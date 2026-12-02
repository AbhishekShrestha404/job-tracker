import { disposableEmail } from '../services/emailEligibility.js';

export function aiAllowed(user, env = process.env) {
    if (env.AI_ENABLED !== 'true' || !env.GEMINI_API_KEY?.trim() || env.AI_PAID_FALLBACK_ENABLED === 'true') return false;
    if (!user?.emailVerifiedAt || user.aiAccessSuspendedAt || disposableEmail(user.email)) return false;
    return true;
}

export function requireAIAccess(req, res, next) {
    if (!aiAllowed(req.user)) return res.status(403).json({ message: req.user.aiAccessSuspendedAt
        ? 'AI access is suspended for this account' : !req.user.emailVerifiedAt
            ? 'Verify your email to use AI writing' : 'Cover letters are not available for this account yet' });
    next();
}

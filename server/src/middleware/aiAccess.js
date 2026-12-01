import rateLimit from 'express-rate-limit';

export function aiAllowed(user, env = process.env) {
    if (env.AI_ENABLED !== 'true' || !env.GEMINI_API_KEY?.trim()) return false;
    const allowedIds = (env.AI_ALLOWED_USER_IDS || '').split(',').map((id) => id.trim()).filter(Boolean);
    return allowedIds.includes(String(user._id));
}

export function requireAIAccess(req, res, next) {
    if (!aiAllowed(req.user)) return res.status(403).json({ message: 'Cover letters are not available for this account yet' });
    next();
}

export const generationLimiter = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    limit: 20,
    keyGenerator: () => 'global',
    validate: { keyGeneratorIpFallback: false },
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Cover letter generation is temporarily at capacity. Try again later.' },
});

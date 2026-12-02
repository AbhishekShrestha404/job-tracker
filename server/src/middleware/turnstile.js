export async function requireTurnstile(req, res, next) {
    if (process.env.TURNSTILE_ENABLED !== 'true') return next();
    if (!process.env.TURNSTILE_SECRET_KEY)
        return res.status(503).json({ message: 'Bot protection is not configured' });
    const token = req.body?.turnstileToken;
    if (typeof token !== 'string' || !token || token.length > 2048)
        return res.status(400).json({ message: 'Complete the security check' });
    try {
        const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: token });
        if (req.ip) body.set('remoteip', req.ip);
        const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST', body, signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw new Error('Turnstile unavailable');
        const result = await response.json();
        const hostname = new URL(process.env.CLIENT_URL || 'http://localhost:5173').hostname;
        if (!result.success || result.action !== 'auth' || result.hostname !== hostname)
            return res.status(400).json({ message: 'Security check expired. Please try again.' });
        next();
    } catch {
        res.status(503).json({ message: 'Security check is temporarily unavailable' });
    }
}

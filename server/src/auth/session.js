import jwt from 'jsonwebtoken';

const COOKIE_NAME = 'jt_session';
const WEEK = 7 * 24 * 60 * 60 * 1000;

const cookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api',
});

export function createSession(res, user) {
    const token = jwt.sign(
        { id: user._id, ver: user.sessionVersion || 0 },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );
    res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: WEEK });
}

export function clearSession(res) {
    res.clearCookie(COOKIE_NAME, cookieOptions());
}

export function readSession(req) {
    const cookies = req.headers.cookie?.split(';') || [];
    const session = cookies.find((part) => part.trim().startsWith(`${COOKIE_NAME}=`));
    if (session) return decodeURIComponent(session.trim().slice(COOKIE_NAME.length + 1));
    const header = req.headers.authorization;
    return header?.startsWith('Bearer ') ? header.slice(7) : null;
}

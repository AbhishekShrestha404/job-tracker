import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { readSession } from '../auth/session.js';

export async function protect(req, res, next) {
    try {
        const token = readSession(req);
        if (!token) return res.status(401).json({ message: 'Not signed in' });
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        const user = await User.findById(decoded.id);
        if (!user || (decoded.ver || 0) !== (user.sessionVersion || 0))
            return res.status(401).json({ message: 'Session expired' });

        req.user = user;
        next();
    } catch (err) {
        return res.status(401).json({ message: 'Not authorized, invalid token' });
    }
}

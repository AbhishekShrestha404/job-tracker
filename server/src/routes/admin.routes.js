import { Router } from 'express';
import mongoose from 'mongoose';
import { protect } from '../middleware/auth.js';
import User from '../models/User.js';

const router = Router();
router.use(protect);
router.patch('/users/:userId/ai-access', async (req, res, next) => {
    try {
        const admins = (process.env.AI_ADMIN_USER_IDS || '').split(',').map((id) => id.trim());
        if (!admins.includes(String(req.user._id))) return res.status(403).json({ message: 'Admin access required' });
        if (!mongoose.isValidObjectId(req.params.userId) || typeof req.body?.suspended !== 'boolean')
            return res.status(400).json({ message: 'Valid user ID and suspended flag are required' });
        const user = await User.findByIdAndUpdate(req.params.userId, {
            $set: { aiAccessSuspendedAt: req.body.suspended ? new Date() : null },
        }, { new: true });
        if (!user) return res.status(404).json({ message: 'User not found' });
        res.json({ userId: String(user._id), suspended: Boolean(user.aiAccessSuspendedAt) });
    } catch (error) { next(error); }
});

export default router;

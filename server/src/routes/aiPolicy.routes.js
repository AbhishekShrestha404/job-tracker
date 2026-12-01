import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { AI_POLICY_VERSION } from '../services/aiPolicy.js';

const router = Router();
router.use(protect);
router.get('/', (req, res) => res.json({ version: AI_POLICY_VERSION, consent: req.user.aiPolicyConsent || null }));
router.post('/accept', async (req, res, next) => {
    try {
        if (!req.body || req.body.version !== AI_POLICY_VERSION || req.body.accepted !== true ||
            Object.keys(req.body).some((key) => !['version', 'accepted'].includes(key)))
            return res.status(400).json({ message: 'Accept the current AI writing policy to continue' });
        req.user.aiPolicyConsent = { version: AI_POLICY_VERSION, acceptedAt: new Date() };
        await req.user.save();
        res.json({ version: AI_POLICY_VERSION, consent: req.user.aiPolicyConsent });
    } catch (error) { next(error); }
});
export default router;

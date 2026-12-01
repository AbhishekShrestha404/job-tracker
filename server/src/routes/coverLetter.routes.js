import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { aiAllowed, requireAIAccess } from '../middleware/aiAccess.js';
import { generateCoverLetter, regenerateCoverLetter, getAIUsage, listCoverLetters, getCoverLetter, updateCoverLetter, deleteCoverLetter, listCoverLetterVersions, getCoverLetterVersion, restoreCoverLetterVersion } from '../controllers/coverLetter.controller.js';

const router = Router();
router.use(protect);
router.get('/ai/access', (req, res) => res.json({ enabled: aiAllowed(req.user) }));
router.get('/ai/usage', requireAIAccess, getAIUsage);
router.post('/applications/:jobId/cover-letters/generate', requireAIAccess, generateCoverLetter);
router.get('/applications/:jobId/cover-letters', requireAIAccess, listCoverLetters);
router.post('/cover-letters/:id/regenerate', requireAIAccess, regenerateCoverLetter);
router.get('/cover-letters/:id/versions', requireAIAccess, listCoverLetterVersions);
router.get('/cover-letters/:id/versions/:versionId', requireAIAccess, getCoverLetterVersion);
router.post('/cover-letters/:id/versions/:versionId/restore', requireAIAccess, restoreCoverLetterVersion);
router.get('/cover-letters/:id', requireAIAccess, getCoverLetter);
router.patch('/cover-letters/:id', requireAIAccess, updateCoverLetter);
router.delete('/cover-letters/:id', requireAIAccess, deleteCoverLetter);

export default router;

import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { aiAllowed, requireAIAccess } from '../middleware/aiAccess.js';
import { generateCoverLetter, regenerateCoverLetter, getAIUsage, listCoverLetters, listAllCoverLetters, downloadCoverLetterPDF, getCoverLetter, updateCoverLetter, deleteCoverLetter, listCoverLetterVersions, getCoverLetterVersion, restoreCoverLetterVersion } from '../controllers/coverLetter.controller.js';

const router = Router();
router.use(protect);
router.get('/ai/access', (req, res) => res.json({ enabled: aiAllowed(req.user) }));
router.get('/ai/usage', getAIUsage);
router.get('/cover-letters', listAllCoverLetters);
router.post('/applications/:jobId/cover-letters/generate', requireAIAccess, generateCoverLetter);
router.get('/applications/:jobId/cover-letters', listCoverLetters);
router.post('/cover-letters/:id/regenerate', requireAIAccess, regenerateCoverLetter);
router.get('/cover-letters/:id/versions', listCoverLetterVersions);
router.get('/cover-letters/:id/versions/:versionId', getCoverLetterVersion);
router.post('/cover-letters/:id/versions/:versionId/restore', restoreCoverLetterVersion);
router.get('/cover-letters/:id', getCoverLetter);
router.get('/cover-letters/:id/pdf', downloadCoverLetterPDF);
router.patch('/cover-letters/:id', updateCoverLetter);
router.delete('/cover-letters/:id', deleteCoverLetter);

export default router;

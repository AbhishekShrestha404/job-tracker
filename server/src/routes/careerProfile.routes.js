import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { getCareerProfile, updateCareerProfile } from '../controllers/careerProfile.controller.js';

const router = Router();
router.use(protect);
router.get('/', getCareerProfile);
router.patch('/', updateCareerProfile);

export default router;

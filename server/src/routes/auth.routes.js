import { Router } from 'express';
import { register, login, googleLogin, logout, forgotPassword, resetPassword, getMe, updateProfile, changePassword, deleteAccount } from '../controllers/auth.controller.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/google', googleLogin);
router.post('/logout', logout);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.get('/me', protect, getMe);
router.patch('/me', protect, updateProfile);
router.delete('/me', protect, deleteAccount);
router.patch('/password', protect, changePassword);

export default router;

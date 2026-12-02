import { Router } from 'express';
import { register, resendRegistrationCode, verifyRegistration, login, googleLogin, logout, forgotPassword, resetPassword, getMe, getAvatar, updateAvatar, deleteAvatar, updateProfile, changePassword, deleteAccount, resendVerification, confirmVerification } from '../controllers/auth.controller.js';
import { protect } from '../middleware/auth.js';
import { requireTurnstile } from '../middleware/turnstile.js';
import multer from 'multer';

const router = Router();
const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 * 1024, files: 1, fields: 0 } }).single('picture');

router.post('/register', requireTurnstile, register);
router.post('/register/resend', requireTurnstile, resendRegistrationCode);
router.post('/register/verify', verifyRegistration);
router.post('/login', requireTurnstile, login);
router.post('/google', requireTurnstile, googleLogin);
router.post('/verification/send', protect, resendVerification);
router.post('/verification/confirm', confirmVerification);
router.post('/logout', logout);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.get('/me', protect, getMe);
router.get('/avatar', protect, getAvatar);
router.post('/avatar', protect, (req, res, next) => avatarUpload(req, res, (error) => error
    ? res.status(400).json({ message: 'Picture exceeds 1 MB or is invalid' }) : next()), updateAvatar);
router.delete('/avatar', protect, deleteAvatar);
router.patch('/me', protect, updateProfile);
router.delete('/me', protect, deleteAccount);
router.patch('/password', protect, changePassword);

export default router;

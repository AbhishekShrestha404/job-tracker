import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import authRoutes from './routes/auth.routes.js';
import applicationRoutes from './routes/application.routes.js';
import careerProfileRoutes from './routes/careerProfile.routes.js';
import coverLetterRoutes from './routes/coverLetter.routes.js';
import resumeRoutes from './routes/resume.routes.js';
import aiPolicyRoutes from './routes/aiPolicy.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();
const allowedOrigins = [new URL(process.env.CLIENT_URL || 'http://localhost:5173').origin];

if (process.env.NODE_ENV !== 'production') {
    allowedOrigins.push('http://localhost:5173');
    allowedOrigins.push('http://127.0.0.1:5173');
}

app.set('trust proxy', 1); // needed so rate limiting sees real IPs behind Render's proxy

app.use(helmet());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use(express.json({ limit: '100kb' }));
app.use(morgan('dev'));

// Cookies are sent automatically by browsers. Reject writes from other origins.
app.use((req, res, next) => {
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
        const origin = req.get('Origin');
        if (origin && !allowedOrigins.includes(origin))
            return res.status(403).json({ message: 'Origin not allowed' });
    }
    next();
});

// Slow down password guessing
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many attempts, please try again later' },
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/google', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);
app.use('/api/auth/verification/send', authLimiter);
app.use('/api/auth/verification/confirm', authLimiter);

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/career-profile', careerProfileRoutes);
app.use('/api/resumes', resumeRoutes);
app.use('/api/ai/policy', aiPolicyRoutes);
app.use('/api', coverLetterRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;

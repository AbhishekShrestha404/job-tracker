import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import Resume from '../models/Resume.js';
import CoverLetter from '../models/CoverLetter.js';
import { protect } from '../middleware/auth.js';
import { deleteResumeFile, readResume, storeResume } from '../services/resumeStorage.js';
import { detectResumeType, extractResumeTextWithTimeout, PDF, DOCX } from '../services/resumeExtraction.js';

const router = Router();
router.use(protect);
const maxBytes = Number(process.env.RESUME_MAX_FILE_BYTES || 5 * 1024 * 1024);
if (!Number.isSafeInteger(maxBytes) || maxBytes < 1024 || maxBytes > 20 * 1024 * 1024) throw new Error('Invalid RESUME_MAX_FILE_BYTES');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1, fields: 0 } }).single('file');
const publicResume = (resume) => ({ _id: resume._id, name: resume.name, isDefault: resume.isDefault,
    processingStatus: resume.processingStatus, mimeType: resume.mimeType, size: resume.size,
    createdAt: resume.createdAt, updatedAt: resume.updatedAt });
const findMine = (req) => mongoose.isValidObjectId(req.params.id)
    ? Resume.findOne({ _id: req.params.id, user: req.user._id }) : null;

async function processResume(resume, buffer) {
    try {
        const extractedText = await extractResumeTextWithTimeout(buffer, resume.mimeType);
        await Resume.updateOne({ _id: resume._id, processingStatus: 'processing' }, { $set: { extractedText, processingStatus: 'ready' } });
        resume.processingStatus = 'ready';
    } catch {
        await Resume.updateOne({ _id: resume._id }, { $set: { extractedText: '', processingStatus: 'failed' } });
        resume.processingStatus = 'failed';
    }
}

router.get('/', async (req, res, next) => {
    try { res.json({ resumes: (await Resume.find({ user: req.user._id }).sort({ createdAt: -1 })).map(publicResume) }); }
    catch (error) { next(error); }
});
router.post('/', (req, res, next) => upload(req, res, (error) => {
    if (error) return res.status(400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'Resume exceeds the file size limit' : 'Invalid resume upload' });
    next();
}), async (req, res, next) => {
    let fileKey;
    let createdResume;
    try {
        if (!req.file?.buffer?.length) return res.status(400).json({ message: 'Choose a PDF or DOCX resume' });
        const mimeType = detectResumeType(req.file.buffer);
        const extension = mimeType === PDF ? '.pdf' : mimeType === DOCX ? '.docx' : null;
        if (!extension || !req.file.originalname.toLowerCase().endsWith(extension))
            return res.status(400).json({ message: 'The file must be a valid PDF or DOCX' });
        const name = req.file.originalname.replace(/[\u0000-\u001F\u007F/\\]/g, '').trim().slice(0, 150);
        if (!name) return res.status(400).json({ message: 'Invalid file name' });
        fileKey = await storeResume(req.file.buffer, mimeType);
        const hasDefault = await Resume.exists({ user: req.user._id, isDefault: true });
        const resume = await Resume.create({ user: req.user._id, name, fileKey, mimeType,
            size: req.file.size, isDefault: !hasDefault });
        createdResume = resume;
        await processResume(resume, req.file.buffer);
        res.status(201).json({ resume: publicResume(resume) });
    } catch (error) {
        if (createdResume) await Resume.deleteOne({ _id: createdResume._id }).catch(() => {});
        if (fileKey) await deleteResumeFile(fileKey).catch(() => {});
        next(error);
    }
});
router.patch('/:id', async (req, res, next) => {
    try {
        const resume = await findMine(req);
        if (!resume) return res.status(404).json({ message: 'Resume not found' });
        if (!req.body || Object.keys(req.body).some((field) => !['name', 'isDefault'].includes(field)) || !Object.keys(req.body).length)
            return res.status(400).json({ message: 'Invalid update' });
        if (req.body.name !== undefined) {
            if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.length > 150)
                return res.status(400).json({ message: 'Name must be 1–150 characters' });
            const name = req.body.name.replace(/[\u0000-\u001F\u007F/\\]/g, '').trim();
            if (!name) return res.status(400).json({ message: 'Invalid resume name' });
            resume.name = name;
        }
        if (req.body.isDefault !== undefined) {
            if (req.body.isDefault !== true) return res.status(400).json({ message: 'Choose another default resume instead' });
            await Resume.updateMany({ user: req.user._id, isDefault: true }, { $set: { isDefault: false } });
            resume.isDefault = true;
        }
        await resume.save();
        res.json({ resume: publicResume(resume) });
    } catch (error) { next(error); }
});
router.post('/:id/retry', async (req, res, next) => {
    let resume;
    try {
        resume = await findMine(req);
        if (!resume) return res.status(404).json({ message: 'Resume not found' });
        if (resume.processingStatus !== 'failed') return res.status(409).json({ message: 'Only failed resumes can be retried' });
        resume.processingStatus = 'processing';
        await resume.save();
        await processResume(resume, await readResume(resume.fileKey));
        res.json({ resume: publicResume(resume) });
    } catch (error) {
        if (resume) await Resume.updateOne({ _id: resume._id }, { $set: { processingStatus: 'failed', extractedText: '' } }).catch(() => {});
        next(error);
    }
});
router.get('/:id/file', async (req, res, next) => {
    try {
        const resume = await findMine(req);
        if (!resume) return res.status(404).json({ message: 'Resume not found' });
        const buffer = await readResume(resume.fileKey);
        res.set({ 'Content-Type': resume.mimeType, 'Content-Disposition': `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${resume.name.replace(/["\\]/g, '')}"`, 'X-Content-Type-Options': 'nosniff' });
        res.send(buffer);
    } catch (error) { next(error); }
});
router.delete('/:id', async (req, res, next) => {
    try {
        const resume = await findMine(req);
        if (!resume) return res.status(404).json({ message: 'Resume not found' });
        await deleteResumeFile(resume.fileKey);
        await CoverLetter.updateMany({ user: req.user._id, resume: resume._id }, { $set: { resume: null } });
        await Resume.deleteOne({ _id: resume._id, user: req.user._id });
        if (resume.isDefault) {
            const replacement = await Resume.findOne({ user: req.user._id }).sort({ createdAt: -1 });
            if (replacement) { replacement.isDefault = true; await replacement.save(); }
        }
        res.json({ message: 'Resume deleted' });
    } catch (error) { next(error); }
});

export default router;

import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import Application from '../models/Application.js';
import CareerProfile from '../models/CareerProfile.js';
import CoverLetter from '../models/CoverLetter.js';
import CoverLetterVersion from '../models/CoverLetterVersion.js';
import AIUsageLog from '../models/AIUsageLog.js';
import { AIServiceError, createAIService, readAIConfig } from '../services/ai.js';
import { buildCoverLetterPrompt, coverLetterOptions, coverLetterSystemPrompt } from '../services/coverLetterPrompt.js';

const detailLimits = {
    jobDescription: 12000, companyWebsite: 2048, companyAddress: 500,
    contactPerson: 150, contactDesignation: 150, contactEmail: 254, contactPhone: 50,
};
const preferenceFields = ['tone', 'language', 'length', 'additionalContext'];
class InputError extends Error {}

function parseRequest(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new InputError('Invalid request');
    const allowed = [...Object.keys(detailLimits), ...preferenceFields];
    const extra = Object.keys(body).find((key) => !allowed.includes(key));
    if (extra) throw new InputError(`Unsupported field: ${extra}`);
    const details = {};
    for (const [field, limit] of Object.entries(detailLimits)) {
        if (body[field] === undefined) continue;
        if (typeof body[field] !== 'string') throw new InputError(`${field} must be text`);
        const value = body[field].replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
        if (value.length > limit) throw new InputError(`${field} is too long`);
        details[field] = value;
    }
    if (details.companyWebsite) {
        try {
            const url = new URL(details.companyWebsite);
            if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error('Invalid URL');
            details.companyWebsite = url.toString();
        } catch { throw new InputError('Company website must be a valid http:// or https:// URL'); }
    }
    if (details.contactEmail && !/^\S+@\S+\.\S+$/.test(details.contactEmail)) throw new InputError('Contact email is invalid');
    const tone = body.tone ?? 'formal';
    const language = body.language ?? 'en';
    const length = body.length ?? 'medium';
    if (!coverLetterOptions.tones.includes(tone)) throw new InputError('Unsupported tone');
    if (!(language in coverLetterOptions.languages)) throw new InputError('Unsupported language');
    if (!(length in coverLetterOptions.lengths)) throw new InputError('Unsupported length');
    const maxContext = Number(process.env.AI_MAX_ADDITIONAL_CONTEXT_CHARS || 2000);
    if (!Number.isSafeInteger(maxContext) || maxContext <= 0) throw new AIServiceError('CONFIGURATION', 'Invalid additional context limit');
    if (body.additionalContext !== undefined && typeof body.additionalContext !== 'string') throw new InputError('Additional context must be text');
    const additionalContext = (body.additionalContext || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    if (additionalContext.length > maxContext) throw new InputError('Additional context is too long');
    return { details, preferences: { tone, language, length, additionalContext } };
}

function sendAIError(res, error) {
    if (!(error instanceof AIServiceError)) return false;
    const errors = {
        DISABLED: [503, 'Cover letter generation is unavailable'],
        CONFIGURATION: [503, 'Cover letter generation is unavailable'],
        AUTHENTICATION: [503, 'Cover letter generation is unavailable'],
        RATE_LIMIT: [429, 'The AI provider is busy. Try again later.'],
        TIMEOUT: [504, 'Cover letter generation timed out. Try again.'],
        INPUT_LIMIT: [400, 'The supplied information exceeds the AI input limit. Shorten the job description or profile.'],
        EMPTY_RESPONSE: [503, 'The AI provider returned no cover letter. Try again.'],
        PROVIDER_ERROR: [503, 'The AI provider is unavailable. Try again later.'],
    };
    const [status, message] = errors[error.code] || [503, 'Cover letter generation failed'];
    res.status(status).json({ message });
    return true;
}

async function recordUsage({ userId, requestId, config, usage, status, started }) {
    try {
        await AIUsageLog.create({
            user: userId, requestId, feature: 'cover_letter', provider: config.provider, model: config.model,
            inputTokens: usage?.inputTokens ?? undefined,
            outputTokens: usage?.outputTokens ?? undefined,
            totalTokens: usage?.totalTokens ?? undefined,
            requestStatus: status, requestDurationMs: Date.now() - started,
        });
    } catch { /* Logging must not discard a saved letter or expose private input. */ }
}

export async function generateCoverLetter(req, res, next) {
    const started = Date.now();
    const requestId = randomUUID();
    let config;
    try {
        if (!mongoose.isValidObjectId(req.params.jobId)) return res.status(400).json({ message: 'Invalid application ID' });
        const application = await Application.findOne({ _id: req.params.jobId, user: req.user._id });
        if (!application) return res.status(404).json({ message: 'Application not found' });
        if (!application.role?.trim() || !application.company?.trim())
            return res.status(400).json({ message: 'Add a job title and company name to the application first' });
        const { details, preferences } = parseRequest(req.body);
        const profile = await CareerProfile.findOne({ user: req.user._id });
        config = readAIConfig();
        const prompt = buildCoverLetterPrompt({ user: req.user, profile, application, details, preferences });
        const { content, usage } = await createAIService(config).generate({ prompt, systemInstruction: coverLetterSystemPrompt });
        if (typeof content !== 'string' || !content.trim() || content.length > 15000)
            throw new AIServiceError('EMPTY_RESPONSE', 'Invalid AI response');

        const session = await mongoose.startSession();
        let letter;
        try {
            await session.withTransaction(async () => {
                [letter] = await CoverLetter.create([{ user: req.user._id, application: application._id, content: content.trim(), currentVersion: 1 }], { session });
                await CoverLetterVersion.create([{ coverLetter: letter._id, versionNumber: 1, content: content.trim(),
                    tone: preferences.tone, language: preferences.language, length: preferences.length,
                    additionalContext: preferences.additionalContext, creationType: 'generated' }], { session });
                await AIUsageLog.create([{
                    user: req.user._id, requestId, feature: 'cover_letter', provider: config.provider, model: config.model,
                    inputTokens: usage?.inputTokens ?? undefined,
                    outputTokens: usage?.outputTokens ?? undefined,
                    totalTokens: usage?.totalTokens ?? undefined,
                    requestStatus: 'success', requestDurationMs: Date.now() - started,
                }], { session });
            });
        } finally { await session.endSession(); }
        return res.status(201).json({ coverLetterId: letter._id, version: 1, content: letter.content, usage });
    } catch (error) {
        if (config) await recordUsage({ userId: req.user._id, requestId, config, status: 'failed', started });
        if (error instanceof InputError)
            return res.status(400).json({ message: error.message });
        if (sendAIError(res, error)) return;
        next(error);
    }
}

export async function listCoverLetters(req, res, next) {
    try {
        if (!mongoose.isValidObjectId(req.params.jobId)) return res.status(400).json({ message: 'Invalid application ID' });
        const application = await Application.findOne({ _id: req.params.jobId, user: req.user._id });
        if (!application) return res.status(404).json({ message: 'Application not found' });
        const letters = await CoverLetter.find({ user: req.user._id, application: application._id }).sort({ updatedAt: -1 });
        res.json({ coverLetters: letters });
    } catch (error) { next(error); }
}

export async function getCoverLetter(req, res, next) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid cover letter ID' });
        const letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        res.json({ coverLetter: letter });
    } catch (error) { next(error); }
}

export async function updateCoverLetter(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid cover letter ID' });
    if (!req.body || Object.keys(req.body).some((key) => key !== 'content') || typeof req.body.content !== 'string' || !req.body.content.trim() || req.body.content.length > 15000)
        return res.status(400).json({ message: 'Cover letter content must be between 1 and 15,000 characters' });
    const session = await mongoose.startSession();
    try {
        let letter;
        await session.withTransaction(async () => {
            letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id }).session(session);
            if (!letter) return;
            const nextVersion = letter.currentVersion + 1;
            await CoverLetterVersion.create([{ coverLetter: letter._id, versionNumber: nextVersion,
                content: req.body.content.trim(), creationType: 'manually edited' }], { session });
            letter.content = req.body.content.trim();
            letter.currentVersion = nextVersion;
            await letter.save({ session });
        });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        res.json({ coverLetter: letter });
    } catch (error) { next(error); }
    finally { await session.endSession(); }
}

export async function deleteCoverLetter(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid cover letter ID' });
    const session = await mongoose.startSession();
    try {
        let letter;
        await session.withTransaction(async () => {
            letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id }).session(session);
            if (!letter) return;
            await CoverLetterVersion.deleteMany({ coverLetter: letter._id }, { session });
            await CoverLetter.deleteOne({ _id: letter._id, user: req.user._id }, { session });
        });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        res.json({ message: 'Cover letter deleted' });
    } catch (error) { next(error); }
    finally { await session.endSession(); }
}

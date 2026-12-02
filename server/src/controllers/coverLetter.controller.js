import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import Application from '../models/Application.js';
import User from '../models/User.js';
import Resume from '../models/Resume.js';
import CoverLetter from '../models/CoverLetter.js';
import CoverLetterVersion from '../models/CoverLetterVersion.js';
import { AIServiceError, createAIService, readAIConfig } from '../services/ai.js';
import { buildCoverLetterPrompt, buildRegenerationPrompt, coverLetterOptions, coverLetterSystemPrompt, regenerationSystemPrompt } from '../services/coverLetterPrompt.js';
import { UsageError, completeAIRequest, failAIRequest, findIdempotentRequest, getCreditUsage, readUsageConfig, reserveAIRequest, recordLateUsage } from '../services/aiCredits.js';
import { logAIEvent } from '../services/aiTelemetry.js';
import { AI_POLICY_VERSION } from '../services/aiPolicy.js';
import { aiAllowed } from '../middleware/aiAccess.js';
import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const devanagariFont = require.resolve('@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf');

const detailLimits = {
    jobTitle: 150, companyName: 150,
    jobDescription: 12000, companyWebsite: 2048, companyAddress: 500,
    contactPerson: 150, contactDesignation: 150, contactEmail: 254, contactPhone: 50,
};
const preferenceFields = ['tone', 'language', 'length', 'additionalContext', 'resumeId', 'manualApplicantContext'];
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
    const tone = body.tone ?? 'professional';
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
    if (body.resumeId !== undefined && body.resumeId !== null && (typeof body.resumeId !== 'string' || !mongoose.isValidObjectId(body.resumeId)))
        throw new InputError('Invalid resume ID');
    if (body.manualApplicantContext !== undefined && typeof body.manualApplicantContext !== 'string')
        throw new InputError('Applicant context must be text');
    const manualApplicantContext = (body.manualApplicantContext || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    if (manualApplicantContext.length > 5000) throw new InputError('Applicant context is too long');
    return { details, preferences: { tone, language, length, additionalContext }, resumeId: body.resumeId || null, manualApplicantContext };
}

async function applicantSource(userId, resumeId, manualApplicantContext, allowDraftOnly = false) {
    let resume = null;
    if (resumeId) {
        resume = await Resume.findOne({ _id: resumeId, user: userId }).select('+extractedText');
        if (!resume) throw new InputError('Resume not found');
        if (resume.processingStatus !== 'ready' || !resume.extractedText?.trim()) throw new InputError('Resume is not ready. Retry extraction or choose another resume');
    }
    if (!resume && !allowDraftOnly && (manualApplicantContext.length < 150 || manualApplicantContext.split(/\s+/).length < 20))
        throw new InputError('Add at least 150 characters and 20 words of professional facts or choose a ready resume');
    return { resume, resumeText: resume?.extractedText || '' };
}

function requirePolicy(req) {
    if (req.user.aiPolicyConsent?.version !== AI_POLICY_VERSION || !req.user.aiPolicyConsent?.acceptedAt)
        throw new InputError('Accept the current AI writing policy before generating');
}

function sendAIError(res, error) {
    if (error instanceof UsageError) {
        res.status(error.status).json({ message: error.message, code: error.code });
        return true;
    }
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

function requestKey(req) {
    const key = req.get('Idempotency-Key');
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(key))
        throw new InputError('A valid Idempotency-Key header is required');
    return key;
}

function payloadHash(feature, resourceId, data) {
    return createHash('sha256').update(JSON.stringify({ feature, resourceId: String(resourceId), data })).digest('hex');
}

function resultResponse(request) {
    return { coverLetterId: request.coverLetter, version: request.resultVersion,
        content: request.resultContent, usage: request.resultUsage || null };
}

async function runAI({ req, res, next, feature, application, letter, prompt, systemInstruction, preferences, details, baseVersion, hashData, persist }) {
    const started = Date.now();
    let reservation;
    let aiConfig;
    let observedUsage;
    try {
        aiConfig = readAIConfig();
        const usageConfig = readUsageConfig();
        if (usageConfig.reservationTimeoutMs <= 2 * aiConfig.timeoutMs)
            throw new UsageError('CONFIGURATION', 'AI reservation timeout is too short', 503);
        const key = requestKey(req);
        const hash = payloadHash(feature, letter?._id || application._id, hashData);
        const reserved = await reserveAIRequest({ userId: req.user._id, ip: req.ip, key, payloadHash: hash, feature,
            applicationId: application._id, coverLetterId: letter?._id, baseVersion, aiConfig, usageConfig });
        if (reserved.existing) return res.json(resultResponse(reserved.existing));
        reservation = reserved.request;
        const { content, usage } = await createAIService(aiConfig).generate({ prompt, systemInstruction });
        observedUsage = usage;
        if (typeof content !== 'string' || !content.trim() || content.length > 15000)
            throw new AIServiceError('EMPTY_RESPONSE', 'Invalid AI response');
        if (process.env.AI_ENABLED !== 'true') throw new UsageError('DISABLED', 'Cover letter generation is unavailable', 503);
        const currentUser = await User.findById(req.user._id);
        if (!aiAllowed(currentUser)) throw new UsageError('ACCESS_DENIED', 'AI access is unavailable for this account', 403);
        const result = await completeAIRequest(reservation, { content: content.trim(), usage, aiConfig, started,
            persist: (session) => persist(session, content.trim(), preferences, details) });
        logAIEvent({ requestId: reservation.requestId, feature, status: 'success', durationMs: Date.now() - started, usage });
        return res.status(feature === 'generation' ? 201 : 200).json({ ...result, usage });
    } catch (error) {
        if (reservation) {
            try {
                const released = await failAIRequest(reservation, { errorCode: error.code || 'FAILED', usage: error.usage || observedUsage,
                    aiConfig, started, providerStatus: error.providerStatus, providerStage: error.providerStage });
                if (!released) await recordLateUsage(reservation, error.usage || observedUsage);
                if (released) logAIEvent({ requestId: reservation.requestId, feature, status: 'failed', durationMs: Date.now() - started,
                    usage: error.usage || observedUsage, errorCode: error.code, providerStatus: error.providerStatus, providerStage: error.providerStage,
                    providerReason: error.providerReason, providerIssue: error.providerIssue });
            }
            catch (releaseError) { return next(releaseError); }
        }
        if (error instanceof InputError)
            return res.status(400).json({ message: error.message });
        if (sendAIError(res, error)) return;
        next(error);
    }
}

export async function generateCoverLetter(req, res, next) {
    try {
        requirePolicy(req);
        if (!mongoose.isValidObjectId(req.params.jobId)) return res.status(400).json({ message: 'Invalid application ID' });
        const application = await Application.findOne({ _id: req.params.jobId, user: req.user._id });
        if (!application) return res.status(404).json({ message: 'Application not found' });
        const { details, preferences, resumeId, manualApplicantContext } = parseRequest(req.body);
        if (!details.jobTitle) details.jobTitle = application.role;
        if (!details.companyName) details.companyName = application.company;
        if (!details.jobTitle?.trim() || !details.companyName?.trim()) throw new InputError('Job title and company name are required');
        const { resume, resumeText } = await applicantSource(req.user._id, resumeId, manualApplicantContext);
        const prompt = buildCoverLetterPrompt({ application, details, preferences, resumeText, manualApplicantContext });
        return runAI({ req, res, next, feature: 'generation', application, prompt,
            systemInstruction: coverLetterSystemPrompt, preferences, details, hashData: { details, preferences, resumeId, manualApplicantContext },
            persist: async (session, content) => {
                const [letter] = await CoverLetter.create([{ user: req.user._id, application: application._id,
                    content, currentVersion: 1, resume: resume?._id || null,
                    title: `${details.jobTitle} at ${details.companyName}`.slice(0, 200),
                    generationPreferences: preferences,
                    sourceDetails: { ...details, manualApplicantContext } }], { session });
                await CoverLetterVersion.create([{ coverLetter: letter._id, versionNumber: 1, content,
                    tone: preferences.tone, language: preferences.language, length: preferences.length,
                    additionalContext: preferences.additionalContext, creationType: 'generated' }], { session });
                return { coverLetterId: letter._id, version: 1, content };
            } });
    } catch (error) {
        if (error instanceof InputError) return res.status(400).json({ message: error.message });
        if (sendAIError(res, error)) return;
        next(error);
    }
}

export async function regenerateCoverLetter(req, res, next) {
    try {
        requirePolicy(req);
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid cover letter ID' });
        const letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        const application = await Application.findOne({ _id: letter.application, user: req.user._id });
        if (!application) return res.status(404).json({ message: 'Application not found' });
        const body = req.body;
        if (!body || Object.keys(body).some((key) => !['instructions', 'tone', 'language', 'length', 'currentContent', 'baseVersion'].includes(key)))
            throw new InputError('Invalid regeneration request');
        const { preferences } = parseRequest({ tone: body.tone, language: body.language, length: body.length });
        if (!Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1) throw new InputError('baseVersion is required');
        if (typeof body.currentContent !== 'string' || !body.currentContent.trim() || body.currentContent.length > 15000)
            throw new InputError('Current content must be between 1 and 15,000 characters');
        if (body.instructions !== undefined && typeof body.instructions !== 'string') throw new InputError('Revision instructions must be text');
        const instructions = (body.instructions || '').trim();
        if (instructions.length > Number(process.env.AI_MAX_ADDITIONAL_CONTEXT_CHARS || 2000))
            throw new InputError('Revision instructions are too long');
        const hashData = { baseVersion: body.baseVersion, currentContent: body.currentContent.trim(), instructions, preferences };
        const duplicate = await findIdempotentRequest(req.user._id, requestKey(req), payloadHash('regeneration', letter._id, hashData));
        if (duplicate) return res.json(resultResponse(duplicate));
        if (body.baseVersion !== letter.currentVersion) throw new UsageError('STALE_VERSION', 'This cover letter has a newer version. Reload it before refining');
        const details = letter.sourceDetails || {};
        const { resumeText } = await applicantSource(req.user._id, letter.resume, details.manualApplicantContext || '', true);
        const prompt = buildRegenerationPrompt({ user: req.user, application, details, resumeText,
            manualApplicantContext: details.manualApplicantContext || '',
            preferences, currentContent: body.currentContent.trim(), instructions });
        return runAI({ req, res, next, feature: 'regeneration', application, letter, baseVersion: body.baseVersion,
            prompt, systemInstruction: regenerationSystemPrompt, preferences, details,
            hashData,
            persist: async (session, content) => {
                const current = await CoverLetter.findOne({ _id: letter._id, user: req.user._id, currentVersion: body.baseVersion }).session(session);
                if (!current) throw new UsageError('STALE_VERSION', 'This cover letter has a newer version. Reload it before refining');
                const version = body.baseVersion + 1;
                await CoverLetterVersion.create([{ coverLetter: current._id, versionNumber: version, content,
                    tone: preferences.tone, language: preferences.language, length: preferences.length,
                    revisionInstructions: instructions, creationType: 'generated' }], { session });
                current.content = content;
                current.currentVersion = version;
                current.generationPreferences = preferences;
                await current.save({ session });
                return { coverLetterId: current._id, version, content };
            } });
    } catch (error) {
        if (error instanceof InputError) return res.status(400).json({ message: error.message });
        if (sendAIError(res, error)) return;
        next(error);
    }
}

export async function getAIUsage(req, res, next) {
    try { res.json({ credits: await getCreditUsage(req.user._id) }); }
    catch (error) { if (!sendAIError(res, error)) next(error); }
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

export async function listAllCoverLetters(req, res, next) {
    try {
        // The documents list only renders metadata; full text is fetched when opened.
        const letters = await CoverLetter.find({ user: req.user._id })
            .select('application title updatedAt currentVersion')
            .sort({ updatedAt: -1 })
            .populate('application', 'role company')
            .lean();
        res.json({ coverLetters: letters });
    } catch (error) { next(error); }
}

export async function downloadCoverLetterPDF(req, res, next) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid cover letter ID' });
        const letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: letter.title || 'Cover letter' } });
        res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="cover-letter-${letter._id}.pdf"`, 'X-Content-Type-Options': 'nosniff' });
        doc.on('error', next);
        doc.pipe(res);
        if (/[\u0900-\u097F]/.test(letter.content)) doc.font(devanagariFont);
        doc.fontSize(11).text(letter.content, { lineGap: 5 });
        doc.end();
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
    if (!req.body || Object.keys(req.body).some((key) => !['content', 'baseVersion'].includes(key)) ||
        typeof req.body.content !== 'string' || !req.body.content.trim() || req.body.content.length > 15000 ||
        !Number.isSafeInteger(req.body.baseVersion) || req.body.baseVersion < 1)
        return res.status(400).json({ message: 'Cover letter content and baseVersion are required' });
    const session = await mongoose.startSession();
    try {
        let letter;
        await session.withTransaction(async () => {
            letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id }).session(session);
            if (!letter) return;
            if (letter.currentVersion !== req.body.baseVersion)
                throw new UsageError('STALE_VERSION', 'This cover letter has a newer version. Reload it before saving');
            const nextVersion = letter.currentVersion + 1;
            await CoverLetterVersion.create([{ coverLetter: letter._id, versionNumber: nextVersion,
                content: req.body.content.trim(), creationType: 'manually edited' }], { session });
            letter.content = req.body.content.trim();
            letter.currentVersion = nextVersion;
            await letter.save({ session });
        });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        res.json({ coverLetter: letter });
    } catch (error) { if (!sendAIError(res, error)) next(error); }
    finally { await session.endSession(); }
}

export async function listCoverLetterVersions(req, res, next) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid cover letter ID' });
        const letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        const versions = await CoverLetterVersion.find({ coverLetter: letter._id }).sort({ versionNumber: -1 })
            .select('versionNumber creationType createdAt restoredFromVersion');
        res.json({ versions });
    } catch (error) { next(error); }
}

export async function getCoverLetterVersion(req, res, next) {
    try {
        if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.versionId))
            return res.status(400).json({ message: 'Invalid cover letter or version ID' });
        const letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        const version = await CoverLetterVersion.findOne({ _id: req.params.versionId, coverLetter: letter._id });
        if (!version) return res.status(404).json({ message: 'Version not found' });
        res.json({ version });
    } catch (error) { next(error); }
}

export async function restoreCoverLetterVersion(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.versionId))
        return res.status(400).json({ message: 'Invalid cover letter or version ID' });
    if (!req.body || Object.keys(req.body).some((key) => key !== 'baseVersion') ||
        !Number.isSafeInteger(req.body.baseVersion) || req.body.baseVersion < 1)
        return res.status(400).json({ message: 'baseVersion is required' });
    const session = await mongoose.startSession();
    try {
        let letter;
        let version;
        await session.withTransaction(async () => {
            letter = await CoverLetter.findOne({ _id: req.params.id, user: req.user._id }).session(session);
            if (!letter) return;
            if (letter.currentVersion !== req.body.baseVersion)
                throw new UsageError('STALE_VERSION', 'This cover letter has a newer version. Reload it before restoring');
            version = await CoverLetterVersion.findOne({ _id: req.params.versionId, coverLetter: letter._id }).session(session);
            if (!version) return;
            const nextVersion = letter.currentVersion + 1;
            await CoverLetterVersion.create([{ coverLetter: letter._id, versionNumber: nextVersion,
                content: version.content, creationType: 'manually edited', restoredFromVersion: version.versionNumber }], { session });
            letter.content = version.content;
            letter.currentVersion = nextVersion;
            await letter.save({ session });
        });
        if (!letter) return res.status(404).json({ message: 'Cover letter not found' });
        if (!version) return res.status(404).json({ message: 'Version not found' });
        res.json({ coverLetter: letter });
    } catch (error) { if (!sendAIError(res, error)) next(error); }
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

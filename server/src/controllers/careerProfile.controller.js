import CareerProfile from '../models/CareerProfile.js';

const FIELD_LIMITS = {
    phoneNumber: 30,
    professionalSummary: 4000,
    skills: 4000,
    workExperience: 12000,
    education: 6000,
    projects: 8000,
    achievements: 6000,
    portfolioUrl: 2048,
    linkedinUrl: 2048,
};

function cleanText(value, limit, label) {
    if (typeof value !== 'string') throw new Error(`${label} must be text`);
    const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    if (cleaned.length > limit) throw new Error(`${label} is too long`);
    return cleaned;
}

function cleanUrl(value, label) {
    const cleaned = cleanText(value, 2048, label);
    if (!cleaned) return '';
    try {
        const url = new URL(cleaned);
        if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password)
            throw new Error('Invalid URL');
        return url.toString();
    } catch { throw new Error(`${label} must be a valid http:// or https:// URL`); }
}

function parseProfile(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid profile');
    const unknown = Object.keys(body).filter((field) => !(field in FIELD_LIMITS));
    if (unknown.length) throw new Error(`Unsupported profile field: ${unknown[0]}`);
    const update = {};
    for (const [field, limit] of Object.entries(FIELD_LIMITS)) {
        if (!(field in body)) continue;
        const value = field.endsWith('Url')
            ? cleanUrl(body[field], field)
            : cleanText(body[field], limit, field);
        if (field.endsWith('Url')) update[`professionalLinks.${field}`] = value;
        else update[field] = value;
    }
    if (!Object.keys(update).length) throw new Error('Provide at least one profile field');
    return update;
}

function publicProfile(user, profile) {
    return {
        id: profile?._id || null,
        fullName: user.name,
        email: user.email,
        phoneNumber: profile?.phoneNumber || '',
        professionalSummary: profile?.professionalSummary || '',
        skills: profile?.skills || '',
        workExperience: profile?.workExperience || '',
        education: profile?.education || '',
        projects: profile?.projects || '',
        achievements: profile?.achievements || '',
        portfolioUrl: profile?.professionalLinks?.portfolioUrl || '',
        linkedinUrl: profile?.professionalLinks?.linkedinUrl || '',
        createdAt: profile?.createdAt || null,
        updatedAt: profile?.updatedAt || null,
    };
}

export async function getCareerProfile(req, res, next) {
    try {
        const profile = await CareerProfile.findOne({ user: req.user._id });
        res.json({ profile: publicProfile(req.user, profile) });
    } catch (err) { next(err); }
}

export async function updateCareerProfile(req, res, next) {
    let fields;
    try { fields = parseProfile(req.body); }
    catch (err) { return res.status(400).json({ message: err.message }); }
    try {
        const profile = await CareerProfile.findOneAndUpdate(
            { user: req.user._id },
            { $set: fields },
            { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
        );
        res.json({ profile: publicProfile(req.user, profile) });
    } catch (err) { next(err); }
}

import mongoose from 'mongoose';
import Application, { STATUSES } from '../models/Application.js';
import CoverLetter from '../models/CoverLetter.js';
import CoverLetterVersion from '../models/CoverLetterVersion.js';

// Only these fields can be set from the request body.
// This stops clients from setting `user`, `_id`, etc.
const ALLOWED_FIELDS = [
    'company',
    'role',
    'jobUrl',
    'status',
    'publishedDate',
    'deadline',
    'salaryRange',
    'salaryMin',
    'salaryMax',
    'salaryCurrency',
    'salaryPeriod',
    'location',
    'notes',
];

const pick = (obj, keys) =>
    Object.fromEntries(
        keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]])
    );

function validateInput(data, { creating = false } = {}) {
    if (creating && data.status === undefined) data.status = 'applied';
    for (const field of ['role', 'company']) {
        if ((creating || data[field] !== undefined) &&
            (typeof data[field] !== 'string' || !data[field].trim())) {
            return `${field === 'role' ? 'Job title' : 'Company name'} is required`;
        }
    }
    if ((creating || data.status !== undefined) && !STATUSES.includes(data.status)) {
        return 'Status must be a supported application stage';
    }
    if ((creating || data.jobUrl !== undefined) &&
        (typeof data.jobUrl !== 'string' || !data.jobUrl.trim())) {
        return 'Job URL is required';
    }
    if ((creating || data.deadline !== undefined) && !data.deadline) {
        return 'Application deadline is required';
    }
    for (const field of ['publishedDate', 'deadline']) {
        if (data[field] === '') data[field] = null;
        if (data[field] != null) {
            const value = data[field];
            const date = typeof value === 'string' ? new Date(value) : null;
            if (!date || Number.isNaN(date.getTime()) ||
                (/^\d{4}-\d{2}-\d{2}$/.test(value) && date.toISOString().slice(0, 10) !== value)) {
                return `${field} must be a valid date`;
            }
        }
    }
    for (const field of ['salaryMin', 'salaryMax']) {
        if (data[field] === '') data[field] = null;
        if (data[field] != null &&
            (typeof data[field] !== 'number' || !Number.isFinite(data[field]) || data[field] < 0)) {
            return `${field} must be a non-negative number`;
        }
    }
    if (data.jobUrl !== undefined) {
        try {
            const url = new URL(data.jobUrl);
            if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) throw new Error('Invalid URL');
        } catch {
            return 'Job posting URL must be a valid http:// or https:// URL';
        }
    }
    return null;
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function nextPosition(userId, status) {
    const last = await Application.findOne({ user: userId, status })
        .sort({ position: -1 })
        .select('position');
    return last ? last.position + 1 : 0;
}

export async function getApplications(req, res, next) {
    try {
        const { status, search } = req.query;
        const filter = { user: req.user._id };

        if (status) {
            if (!STATUSES.includes(status)) {
                return res.status(400).json({ message: 'Invalid status filter' });
            }
            filter.status = status;
        }

        if (search !== undefined && (typeof search !== 'string' || search.length > 200))
            return res.status(400).json({ message: 'Search must be at most 200 characters' });
        if (search?.trim()) {
            const rx = new RegExp(escapeRegex(search.trim()), 'i');
            filter.$or = [{ company: rx }, { role: rx }, { location: rx }, { notes: rx }];
        }

        const applications = await Application.find(filter).select('-user -__v').sort({
            status: 1,
            position: 1,
            createdAt: -1,
        }).lean();

        res.json({ count: applications.length, applications });
    } catch (err) {
        next(err);
    }
}

export async function getApplication(req, res, next) {
    try {
        const application = await Application.findOne({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!application) {
            return res.status(404).json({ message: 'Application not found' });
        }

        res.json({ application });
    } catch (err) {
        next(err);
    }
}

export async function createApplication(req, res, next) {
    try {
        const data = pick(req.body, ALLOWED_FIELDS);
        const error = validateInput(data, { creating: true });
        if (error) return res.status(400).json({ message: error });

        // Put the new card at the bottom of its column
        const position = await nextPosition(req.user._id, data.status || 'applied');

        const application = await Application.create({
            ...data,
            user: req.user._id,
            position,
        });

        res.status(201).json({ application });
    } catch (err) {
        next(err);
    }
}

export async function updateApplication(req, res, next) {
    try {
        const application = await Application.findOne({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!application) {
            return res.status(404).json({ message: 'Application not found' });
        }

        const data = pick(req.body, ALLOWED_FIELDS);
        const error = validateInput(data);
        if (error) return res.status(400).json({ message: error });

        // Moving to another column: place it at the bottom of that column
        if (data.status && data.status !== application.status) {
            data.position = await nextPosition(req.user._id, data.status);
        }

        application.set(data);
        await application.save(); // runs schema validation

        res.json({ application });
    } catch (err) {
        next(err);
    }
}

export async function deleteApplication(req, res, next) {
    try {
        const application = await Application.findOneAndDelete({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!application) {
            return res.status(404).json({ message: 'Application not found' });
        }

        const letters = await CoverLetter.find({ user: req.user._id, application: application._id }).select('_id');
        await CoverLetterVersion.deleteMany({ coverLetter: { $in: letters.map((letter) => letter._id) } });
        await CoverLetter.deleteMany({ user: req.user._id, application: application._id });

        res.json({ message: 'Application deleted' });
    } catch (err) {
        next(err);
    }
}

export async function reorderApplications(req, res, next) {
    try {
        const { items } = req.body;

        if (!Array.isArray(items) || items.length === 0 || items.length > 500) {
            return res.status(400).json({ message: 'items must be a non-empty array' });
        }

        const valid = items.every(
            (it) =>
                mongoose.isValidObjectId(it.id) &&
                STATUSES.includes(it.status) &&
                Number.isInteger(it.position) &&
                it.position >= 0
        );
        if (!valid) {
            return res.status(400).json({ message: 'Invalid reorder data' });
        }

        // `user` in the filter means you can only reorder your own cards
        await Application.bulkWrite(
            items.map(({ id, status, position }) => ({
                updateOne: {
                    filter: { _id: id, user: req.user._id },
                    update: { $set: { status, position } },
                },
            }))
        );

        res.json({ message: 'Reordered' });
    } catch (err) {
        next(err);
    }
}

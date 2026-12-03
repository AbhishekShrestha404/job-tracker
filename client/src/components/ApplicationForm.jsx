import { useEffect, useRef, useState } from 'react';
import { COLUMNS } from '../constants';
import useDialogFocus from './useDialogFocus';

const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export default function ApplicationForm({ application, onSave, onClose }) {
    const dialogRef = useRef(null);
    const firstFieldRef = useRef(null);
    useDialogFocus(dialogRef, firstFieldRef);
    const initialForm = {
        company: application?.company || '',
        role: application?.role || '',
        jobUrl: application?.jobUrl || '',
        status: application?.status || 'applied',
        publishedDate: toDateInput(application?.publishedDate),
        deadline: toDateInput(application?.deadline),
        salaryMin: application?.salaryMin ?? '',
        salaryMax: application?.salaryMax ?? '',
        salaryCurrency: application?.salaryCurrency || '',
        salaryPeriod: application?.salaryPeriod || '',
        location: application?.location || '',
        notes: application?.notes || '',
    };
    const [form, setForm] = useState(initialForm);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const close = () => {
        if (submitting) return;
        if (JSON.stringify(form) !== JSON.stringify(initialForm) &&
            !window.confirm('Discard your unsaved changes?')) return;
        onClose();
    };

    // Close on Escape
    useEffect(() => {
        const onKey = (e) => e.key === 'Escape' && close();
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    const handleChange = (e) =>
        setForm({ ...form, [e.target.name]: e.target.value });

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submitting) return;
        if (!form.jobUrl.trim() || !form.role.trim() || !form.company.trim() || !form.status || !form.deadline) {
            setError('Fill in the fields marked * before saving.');
            return;
        }
        if (form.publishedDate && form.deadline && form.deadline < form.publishedDate) {
            setError('Deadline must be on or after the published date.');
            return;
        }
        const salaryMin = form.salaryMin === '' ? null : Number(form.salaryMin);
        const salaryMax = form.salaryMax === '' ? null : Number(form.salaryMax);
        if (salaryMin != null && salaryMax != null && salaryMax < salaryMin) {
            setError('Maximum salary must be at least the minimum salary.');
            return;
        }
        if ((salaryMin != null || salaryMax != null) && (!form.salaryCurrency.trim() || !form.salaryPeriod)) {
            setError('Add a currency and pay period for the salary.');
            return;
        }
        setError('');
        setSubmitting(true);
        try {
            await onSave({
                ...form,
                company: form.company.trim(),
                role: form.role.trim(),
                jobUrl: form.jobUrl.trim(),
                publishedDate: form.publishedDate || null,
                deadline: form.deadline || null,
                salaryMin,
                salaryMax,
                salaryCurrency: form.salaryCurrency.trim().toUpperCase() || null,
                salaryPeriod: form.salaryPeriod || null,
            });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save');
            setSubmitting(false);
        }
    };

    return (
        <div className="modal-backdrop" onMouseDown={close}>
            <div ref={dialogRef} className="modal application-form" role="dialog" aria-modal="true" aria-labelledby="application-form-title" onMouseDown={(e) => e.stopPropagation()}>
                <h2 id="application-form-title">{application ? 'Edit application' : 'New application'}</h2>
                {error && <p className="error" role="alert">{error}</p>}

                <form onSubmit={handleSubmit}>
                    <label className="form-field">Job URL *
                        <input ref={firstFieldRef} name="jobUrl" type="url" placeholder="https://company.com/careers/role" value={form.jobUrl} onChange={handleChange} required />
                    </label>
                    <div className="form-grid">
                        <label className="form-field">Job title *
                            <input name="role" placeholder="e.g. Product designer" value={form.role} onChange={handleChange} required maxLength={100} />
                        </label>
                        <label className="form-field">Company name *
                            <input name="company" placeholder="e.g. Acme" value={form.company} onChange={handleChange} required maxLength={100} />
                        </label>
                        <label className="form-field">Location
                            <input name="location" placeholder="City, remote, or hybrid" value={form.location} onChange={handleChange} />
                        </label>
                        <label className="form-field">Status *
                            <select name="status" value={form.status} onChange={handleChange} required>
                                {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                            </select>
                        </label>
                        <label className="form-field">Published date
                            <input type="date" name="publishedDate" value={form.publishedDate} onChange={handleChange} />
                        </label>
                        <label className="form-field">Application deadline *
                            <input type="date" name="deadline" value={form.deadline} onChange={handleChange} required />
                        </label>
                    </div>
                    {!application && <p className="form-help">New applications start in Applied. Choose another status if it fits better.</p>}
                    <fieldset className="salary-fields">
                        <legend>Salary range <span>(optional)</span></legend>
                        <label>Minimum <input type="number" name="salaryMin" min="0" step="0.01" placeholder="0" value={form.salaryMin} onChange={handleChange} /></label>
                        <label>Maximum <input type="number" name="salaryMax" min="0" step="0.01" placeholder="0" value={form.salaryMax} onChange={handleChange} /></label>
                        <label>Currency <input name="salaryCurrency" placeholder="e.g. USD" maxLength={3} pattern="[A-Za-z]{3}" value={form.salaryCurrency} onChange={handleChange} /></label>
                        <label>Pay period <select name="salaryPeriod" value={form.salaryPeriod} onChange={handleChange}>
                            <option value="">Select period</option>
                            <option value="hour">Per hour</option>
                            <option value="week">Per week</option>
                            <option value="month">Per month</option>
                            <option value="year">Per year</option>
                        </select></label>
                    </fieldset>
                    {application?.salaryRange && <p className="legacy-salary">Previous salary details: {application.salaryRange}</p>}
                    <label className="form-field">Notes
                        <textarea name="notes" placeholder="Add details you want to remember" rows={4} maxLength={2000} value={form.notes} onChange={handleChange} />
                    </label>

                    <div className="modal-actions">
                        <button type="button" className="btn btn--secondary" onClick={close}>Cancel</button>
                        <button className="btn btn--primary" disabled={submitting}>
                            {submitting ? 'Saving…' : application ? 'Save changes' : 'Save application'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

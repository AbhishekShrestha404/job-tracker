import { useEffect, useState } from 'react';
import { COLUMNS } from '../constants';

const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export default function ApplicationForm({ application, onSave, onClose }) {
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
        if (!form.company.trim() || !form.role.trim()) {
            setError('Enter a company and job title.');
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
            <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
                <h2>{application ? 'Edit application' : 'Add application'}</h2>
                {error && <p className="error" role="alert">{error}</p>}

                <form onSubmit={handleSubmit}>
                    <input name="company" aria-label="Company" placeholder="Company *" value={form.company}
                        onChange={handleChange} required maxLength={100} />
                    <input name="role" aria-label="Role" placeholder="Role *" value={form.role}
                        onChange={handleChange} required maxLength={100} />
                    <input name="jobUrl" aria-label="Job posting URL" type="url" placeholder="Job posting URL" value={form.jobUrl}
                        onChange={handleChange} />

                    <div className="row">
                        <label>
                            Status
                            <select name="status" value={form.status} onChange={handleChange}>
                                {COLUMNS.map((c) => (
                                    <option key={c.id} value={c.id}>{c.title}</option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Published date
                            <input type="date" name="publishedDate" value={form.publishedDate}
                                onChange={handleChange} />
                        </label>
                        <label>
                            Deadline
                            <input type="date" name="deadline" value={form.deadline}
                                onChange={handleChange} />
                        </label>
                    </div>

                    <fieldset className="salary-fields">
                        <legend>Salary (optional)</legend>
                        <label>Minimum <input type="number" name="salaryMin" min="0" step="0.01" value={form.salaryMin} onChange={handleChange} /></label>
                        <label>Maximum <input type="number" name="salaryMax" min="0" step="0.01" value={form.salaryMax} onChange={handleChange} /></label>
                        <label>Currency <input name="salaryCurrency" placeholder="e.g. NPR" maxLength={3} pattern="[A-Za-z]{3}" value={form.salaryCurrency} onChange={handleChange} /></label>
                        <label>Pay period <select name="salaryPeriod" value={form.salaryPeriod} onChange={handleChange}>
                            <option value="">Select period</option>
                            <option value="hour">Per hour</option>
                            <option value="week">Per week</option>
                            <option value="month">Per month</option>
                            <option value="year">Per year</option>
                        </select></label>
                    </fieldset>
                    {application?.salaryRange && <p className="legacy-salary">Previous salary details: {application.salaryRange}</p>}
                    <input name="location" aria-label="Location" placeholder="Location" value={form.location}
                        onChange={handleChange} />
                    <textarea name="notes" aria-label="Notes" placeholder="Notes" rows={4} maxLength={2000}
                        value={form.notes} onChange={handleChange} />

                    <div className="modal-actions">
                        <button type="button" className="secondary" onClick={close}>Cancel</button>
                        <button disabled={submitting}>
                            {submitting ? 'Saving...' : 'Save'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

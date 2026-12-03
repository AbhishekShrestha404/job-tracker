import { useEffect, useRef, useState } from 'react';
import { COLUMNS } from '../constants';
import useDialogFocus from './useDialogFocus';

const formatDate = (value) => value
    ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
    : 'Not provided';

const formatTimestamp = (value) => value
    ? new Date(value).toLocaleString()
    : 'Not available';

const formatSalary = ({ salaryMin, salaryMax, salaryCurrency, salaryPeriod, salaryRange }) => {
    if (salaryMin == null && salaryMax == null) return salaryRange || 'Not provided';
    const amount = (value) => Number(value).toLocaleString();
    const range = salaryMin != null && salaryMax != null
        ? `${amount(salaryMin)}–${amount(salaryMax)}`
        : salaryMin != null ? `From ${amount(salaryMin)}` : `Up to ${amount(salaryMax)}`;
    return `${salaryCurrency || ''} ${range}${salaryPeriod ? ` / ${salaryPeriod}` : ''}`.trim();
};

export default function ApplicationDetails({ application, onClose, onEdit, onDelete, onStatusChange, canGenerateCoverLetter, onCoverLetter }) {
    const closeButton = useRef(null);
    const dialogRef = useRef(null);
    useDialogFocus(dialogRef, closeButton);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const changeStatus = async (event) => {
        const status = event.target.value;
        if (status === application.status || saving) return;
        setSaving(true);
        setError('');
        try {
            await onStatusChange(application, status);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not update status. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const safeUrl = application.jobUrl && /^https?:\/\//i.test(application.jobUrl);

    return (
        <div className="modal-backdrop details-backdrop" onMouseDown={onClose}>
            <section ref={dialogRef} className="modal application-details" role="dialog" aria-modal="true" aria-labelledby="details-title" onMouseDown={(event) => event.stopPropagation()}>
                <div className="details-header">
                    <div>
                        <h2 id="details-title">{application.role}</h2>
                        <p className="details-company">{application.company}</p>
                    </div>
                    <button ref={closeButton} type="button" className="btn btn--ghost details-close" onClick={onClose} aria-label="Close application details" title="Close">×</button>
                </div>

                {error && <p className="error" role="alert">{error}</p>}
                <div className="details-status">
                    <label htmlFor="application-status">Status</label>
                    <span className="details-status-control">
                        <select id="application-status" value={application.status} onChange={changeStatus} disabled={saving}>
                            {COLUMNS.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
                        </select>
                    </span>
                    {saving && <span role="status">Saving…</span>}
                </div>

                <dl className="details-grid">
                    <div><dt>Location</dt><dd>{application.location || 'Not provided'}</dd></div>
                    <div><dt>Salary</dt><dd>{formatSalary(application)}</dd></div>
                    <div><dt>Published date</dt><dd>{formatDate(application.publishedDate)}</dd></div>
                    <div><dt>Application deadline</dt><dd>{formatDate(application.deadline)}</dd></div>
                </dl>

                <div className="details-section">
                    <h3>Original job posting</h3>
                    {safeUrl ? <><p className="details-url">{application.jobUrl}</p><a href={application.jobUrl} target="_blank" rel="noopener noreferrer">View job posting ↗</a></> : <p>No posting link saved.</p>}
                </div>
                <div className="details-section">
                    <h3>Notes</h3>
                    <p className="details-notes">{application.notes || 'No notes yet.'}</p>
                </div>
                <dl className="details-grid details-record">
                    <div><dt>Date added</dt><dd>{formatTimestamp(application.createdAt)}</dd></div>
                    <div><dt>Last updated</dt><dd>{formatTimestamp(application.updatedAt)}</dd></div>
                </dl>
                <div className="details-actions">
                    <button type="button" className="btn btn--secondary" onClick={() => onEdit(application)}>Edit application</button>
                    <button type="button" className="btn btn--primary" onClick={() => onCoverLetter(application)}>{canGenerateCoverLetter ? 'Generate cover letter' : 'Cover letters'}</button>
                    <button type="button" className="btn btn--danger" onClick={() => onDelete(application)}>Delete application</button>
                </div>
            </section>
        </div>
    );
}

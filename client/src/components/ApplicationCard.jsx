import { getDeadlineInfo } from '../utils/deadline';

function formatSalary({ salaryMin, salaryMax, salaryCurrency, salaryPeriod, salaryRange }) {
    if (salaryMin == null && salaryMax == null) return salaryRange || null;
    const amount = (value) => Number(value).toLocaleString();
    const range = salaryMin != null && salaryMax != null
        ? `${amount(salaryMin)}–${amount(salaryMax)}`
        : salaryMin != null ? `From ${amount(salaryMin)}` : `Up to ${amount(salaryMax)}`;
    return `${salaryCurrency || ''} ${range}${salaryPeriod ? ` / ${salaryPeriod}` : ''}`.trim();
}

export default function ApplicationCard({ application, onView, overlay }) {
    const { company, role, location, deadline, status } = application;
    const deadlineInfo = getDeadlineInfo(deadline, status);
    const salary = formatSalary(application);
    const content = (
        <>
            <strong className="card-title">{role}</strong>
            <span className="card-company">{company}</span>
            {location && <span className="card-meta">{location}</span>}
            {salary && <span className="card-meta">{salary}</span>}
            {deadlineInfo && <span className={`deadline ${deadlineInfo.level}`}>{deadlineInfo.label}</span>}
        </>
    );

    return (
        <article className={`card ${overlay ? 'overlay' : ''}`} data-status={status}>
            {overlay ? <div className="card-content">{content}</div> : (
                <button className="card-content" type="button" onClick={() => onView(application)} aria-label={`View ${role} at ${company}`}>
                    {content}
                </button>
            )}
            <span className="card-drag-cue" aria-hidden="true">
                <svg viewBox="0 0 12 18" fill="currentColor" focusable="false">
                    <circle cx="3" cy="3" r="1.5" /><circle cx="9" cy="3" r="1.5" />
                    <circle cx="3" cy="9" r="1.5" /><circle cx="9" cy="9" r="1.5" />
                    <circle cx="3" cy="15" r="1.5" /><circle cx="9" cy="15" r="1.5" />
                </svg>
            </span>
        </article>
    );
}

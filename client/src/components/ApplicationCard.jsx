import { getDeadlineInfo } from '../utils/deadline';

const isSafeUrl = (url) => /^https?:\/\//i.test(url);

function formatSalary({ salaryMin, salaryMax, salaryCurrency, salaryPeriod, salaryRange }) {
    if (salaryMin == null && salaryMax == null) return salaryRange || null;
    const amount = (value) => Number(value).toLocaleString();
    const range = salaryMin != null && salaryMax != null
        ? `${amount(salaryMin)}–${amount(salaryMax)}`
        : salaryMin != null ? `From ${amount(salaryMin)}` : `Up to ${amount(salaryMax)}`;
    return `${salaryCurrency || ''} ${range}${salaryPeriod ? ` / ${salaryPeriod}` : ''}`.trim();
}

export default function ApplicationCard({ application, onEdit, onDelete, onView, overlay }) {
    const { company, role, location, deadline, jobUrl, notes, status } = application;
    const deadlineInfo = getDeadlineInfo(deadline, status);
    const salary = formatSalary(application);

    return (
        <article className={`card ${overlay ? 'overlay' : ''}`}>
            <h4>{overlay ? role : <button className="card-title" type="button" onClick={() => onView(application)}>{role}</button>}</h4>
            <p className="role">{company}</p>
            {location && <p className="card-meta">{location}</p>}
            {salary && <p className="card-meta">{salary}</p>}
            {deadlineInfo && (
                <p className={`deadline ${deadlineInfo.level}`}>{deadlineInfo.label}</p>
            )}
            {notes && <p className="notes">{notes}</p>}

            {!overlay && (
                <div className="card-actions">
                    <button className="link" type="button" onClick={() => onView(application)}>Details</button>
                    {jobUrl && isSafeUrl(jobUrl) && (
                        <a href={jobUrl} target="_blank" rel="noreferrer">Link</a>
                    )}
                    <button className="link" onClick={() => onEdit(application)}>Edit</button>
                    <button className="link danger" onClick={() => onDelete(application)}>Delete</button>
                </div>
            )}
        </article>
    );
}

import { useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import './CareerProfile.css';

const fields = [
    { key: 'phoneNumber', label: 'Phone number', limit: 30, type: 'tel' },
    { key: 'professionalSummary', label: 'Professional summary', limit: 4000, rows: 4 },
    { key: 'skills', label: 'Technical skills', limit: 4000, rows: 3 },
    { key: 'workExperience', label: 'Work experience', limit: 12000, rows: 6 },
    { key: 'education', label: 'Education', limit: 6000, rows: 4 },
    { key: 'projects', label: 'Projects', limit: 8000, rows: 5 },
    { key: 'achievements', label: 'Achievements', limit: 6000, rows: 4 },
    { key: 'portfolioUrl', label: 'Portfolio URL', limit: 2048, type: 'url' },
    { key: 'linkedinUrl', label: 'LinkedIn URL', limit: 2048, type: 'url' },
];

export default function CareerProfile() {
    const { user, updateProfile } = useAuth();
    const [name, setName] = useState(user.name);
    const [values, setValues] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        api.get('/career-profile')
            .then(({ data }) => setValues(Object.fromEntries(fields.map(({ key }) => [key, data.profile[key] || '']))))
            .catch(() => setError('Could not load your career profile. Reload the page to try again.'))
            .finally(() => setLoading(false));
    }, []);

    async function save(event) {
        event.preventDefault();
        setSaving(true);
        setMessage('');
        setError('');
        try {
            if (name.trim() !== user.name) await updateProfile(name.trim());
            const { data } = await api.patch('/career-profile', values);
            setValues(Object.fromEntries(fields.map(({ key }) => [key, data.profile[key] || ''])));
            setMessage('Career profile saved.');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save your career profile. Try again.');
        } finally { setSaving(false); }
    }

    return <><Navbar /><main className="career-page">
        <div className="career-heading">
            <h1>Career profile</h1>
            <p>Keep your experience and links in one place for future applications.</p>
        </div>
        {loading ? <p role="status">Loading profile…</p> : <form onSubmit={save} className="career-form">
            <section aria-labelledby="career-contact-title">
                <h2 id="career-contact-title">Contact</h2>
                <div className="career-fields">
                    <label htmlFor="career-name">Full name
                        <input id="career-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={50} required />
                    </label>
                    <label htmlFor="career-email">Email
                        <input id="career-email" value={user.email} readOnly aria-describedby="career-email-note" />
                        <small id="career-email-note">From your account</small>
                    </label>
                    <label htmlFor="career-phoneNumber">Phone number
                        <input id="career-phoneNumber" type="tel" maxLength={30} value={values.phoneNumber || ''} onChange={(event) => setValues({ ...values, phoneNumber: event.target.value })} />
                    </label>
                </div>
            </section>
            <section aria-labelledby="career-background-title">
                <h2 id="career-background-title">Background</h2>
                <div className="career-fields">
                    {fields.filter(({ key }) => !['phoneNumber', 'portfolioUrl', 'linkedinUrl'].includes(key)).map(({ key, label, limit, rows }) =>
                        <label key={key} htmlFor={`career-${key}`}>{label}
                            <textarea id={`career-${key}`} rows={rows} maxLength={limit} value={values[key] || ''} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
                        </label>
                    )}
                </div>
            </section>
            <section aria-labelledby="career-links-title">
                <h2 id="career-links-title">Professional links</h2>
                <div className="career-fields">
                    {fields.filter(({ key }) => key.endsWith('Url')).map(({ key, label, limit }) =>
                        <label key={key} htmlFor={`career-${key}`}>{label}
                            <input id={`career-${key}`} type="url" maxLength={limit} placeholder="https://" value={values[key] || ''} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
                        </label>
                    )}
                </div>
            </section>
            <div className="career-actions">
                <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save career profile'}</button>
                {message && <p role="status">{message}</p>}
                {error && <p role="alert">{error}</p>}
            </div>
        </form>}
        {loading && error && <p role="alert">{error}</p>}
    </main></>;
}

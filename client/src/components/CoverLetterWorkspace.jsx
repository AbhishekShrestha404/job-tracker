import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import './CoverLetterWorkspace.css';

const initialForm = {
    jobDescription: '', companyWebsite: '', companyAddress: '', contactPerson: '',
    contactDesignation: '', contactEmail: '', contactPhone: '', tone: 'formal',
    language: 'en', length: 'medium', additionalContext: '',
};

const profileFields = [
    ['professionalSummary', 'Summary'], ['skills', 'Skills'], ['workExperience', 'Experience'],
    ['education', 'Education'], ['projects', 'Projects'], ['achievements', 'Achievements'],
];

export default function CoverLetterWorkspace({ application, onClose }) {
    const closeButton = useRef(null);
    const [form, setForm] = useState(initialForm);
    const [profile, setProfile] = useState(null);
    const [saved, setSaved] = useState([]);
    const [active, setActive] = useState(null);
    const [draft, setDraft] = useState('');
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    useEffect(() => {
        closeButton.current?.focus();
        Promise.all([api.get('/career-profile'), api.get(`/applications/${application._id}/cover-letters`)])
            .then(([profileResponse, lettersResponse]) => {
                setProfile(profileResponse.data.profile);
                setSaved(lettersResponse.data.coverLetters);
            })
            .catch((err) => setError(err.response?.data?.message || 'Could not load cover letters. Try again.'))
            .finally(() => setLoading(false));
    }, [application._id]);

    const dirty = active && draft !== active.content;
    const close = () => {
        if (generating || saving) return;
        if (dirty && !window.confirm('Discard your unsaved cover letter edits?')) return;
        onClose();
    };

    useEffect(() => {
        const onKeyDown = (event) => { if (event.key === 'Escape') close(); };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    const updateForm = (event) => setForm({ ...form, [event.target.name]: event.target.value });
    const loadSaved = async (id) => {
        if (dirty && !window.confirm('Discard your unsaved cover letter edits?')) return;
        setError('');
        setMessage('');
        try {
            const { data } = await api.get(`/cover-letters/${id}`);
            setActive(data.coverLetter);
            setDraft(data.coverLetter.content);
        } catch (err) { setError(err.response?.data?.message || 'Could not load this cover letter.'); }
    };

    const generate = async (event) => {
        event.preventDefault();
        if (generating) return;
        setGenerating(true);
        setError('');
        setMessage('');
        try {
            const { data } = await api.post(`/applications/${application._id}/cover-letters/generate`, form);
            const letter = { _id: data.coverLetterId, content: data.content, currentVersion: data.version };
            setActive(letter);
            setDraft(letter.content);
            setSaved((current) => [letter, ...current]);
            setMessage('Cover letter generated and saved.');
        } catch (err) { setError(err.response?.data?.message || 'Could not generate a cover letter. Check your connection and try again.'); }
        finally { setGenerating(false); }
    };

    const save = async () => {
        if (!dirty || saving) return;
        setSaving(true);
        setError('');
        setMessage('');
        try {
            const { data } = await api.patch(`/cover-letters/${active._id}`, { content: draft });
            setActive(data.coverLetter);
            setSaved((current) => current.map((letter) => letter._id === active._id ? data.coverLetter : letter));
            setMessage('Cover letter saved.');
        } catch (err) { setError(err.response?.data?.message || 'Could not save your edits. Try again.'); }
        finally { setSaving(false); }
    };

    const copy = async () => {
        try { await navigator.clipboard.writeText(draft); setMessage('Cover letter copied.'); }
        catch { setError('Could not copy the letter. Select and copy the text instead.'); }
    };

    const remove = async () => {
        if (!window.confirm('Delete this saved cover letter?')) return;
        setError('');
        try {
            await api.delete(`/cover-letters/${active._id}`);
            setSaved((current) => current.filter((letter) => letter._id !== active._id));
            setActive(null);
            setDraft('');
            setMessage('Cover letter deleted.');
        } catch (err) { setError(err.response?.data?.message || 'Could not delete this cover letter.'); }
    };

    return <div className="modal-backdrop" onMouseDown={close}>
        <section className="modal letter-workspace" role="dialog" aria-modal="true" aria-labelledby="letter-title" onMouseDown={(event) => event.stopPropagation()}>
            <header className="letter-header">
                <div><h2 id="letter-title">Cover letter for {application.role}</h2><p>{application.company}</p></div>
                <button ref={closeButton} type="button" className="details-close" onClick={close} aria-label="Close cover letter">×</button>
            </header>
            {error && <p className="error" role="alert">{error}</p>}
            {message && <p className="board-notice" role="status">{message}</p>}
            {loading ? <p role="status">Loading cover letters…</p> : <>
                {saved.length > 0 && <div className="letter-saved">
                    <h3>Saved letters</h3>
                    <div>{saved.map((letter, index) => <button type="button" key={letter._id} onClick={() => loadSaved(letter._id)} aria-current={active?._id === letter._id ? 'true' : undefined}>Letter {saved.length - index}</button>)}</div>
                </div>}
                {active ? <div className="letter-editor">
                    <label htmlFor="letter-content">Cover letter</label>
                    <textarea id="letter-content" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={15000} rows={17} />
                    <div className="letter-actions">
                        <button type="button" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save edits'}</button>
                        <button type="button" className="secondary" onClick={copy}>Copy text</button>
                        <button type="button" className="secondary" onClick={remove}>Delete letter</button>
                        <button type="button" className="secondary" onClick={() => { if (!dirty || window.confirm('Discard your unsaved cover letter edits?')) { setActive(null); setDraft(''); } }}>New letter</button>
                    </div>
                </div> : <form className="letter-form" onSubmit={generate}>
                    <section><h3>Job information</h3><p><strong>{application.role}</strong> at <strong>{application.company}</strong></p>
                        {application.jobUrl && <p>Posting: {application.jobUrl}</p>}
                        <label>Job description <textarea name="jobDescription" value={form.jobDescription} onChange={updateForm} maxLength={12000} rows={5} /></label>
                        <div className="letter-two"><label>Company website <input name="companyWebsite" type="url" value={form.companyWebsite} onChange={updateForm} maxLength={2048} /></label><label>Company address <input name="companyAddress" value={form.companyAddress} onChange={updateForm} maxLength={500} /></label></div>
                    </section>
                    <section><h3>Company contact</h3><div className="letter-two">
                        <label>Contact person <input name="contactPerson" value={form.contactPerson} onChange={updateForm} maxLength={150} /></label>
                        <label>Designation <input name="contactDesignation" value={form.contactDesignation} onChange={updateForm} maxLength={150} /></label>
                        <label>Contact email <input name="contactEmail" type="email" value={form.contactEmail} onChange={updateForm} maxLength={254} /></label>
                        <label>Contact phone <input name="contactPhone" type="tel" value={form.contactPhone} onChange={updateForm} maxLength={50} /></label>
                    </div></section>
                    <section><h3>Your information</h3><p>{profile?.fullName} {profile?.email && `· ${profile.email}`}{profile?.phoneNumber && ` · ${profile.phoneNumber}`}</p>
                        {profileFields.filter(([key]) => profile?.[key]).map(([key, label]) => <p key={key}><strong>{label}:</strong> {profile[key]}</p>)}
                        {(profile?.portfolioUrl || profile?.linkedinUrl) && <p>{[profile.portfolioUrl, profile.linkedinUrl].filter(Boolean).join(' · ')}</p>}
                        <p><Link to="/app/career-profile">Edit career profile</Link></p>
                    </section>
                    <section><h3>Writing preferences</h3><div className="letter-two">
                        <label>Tone <select name="tone" value={form.tone} onChange={updateForm}><option value="formal">Formal</option><option value="informal">Informal</option><option value="confident">Confident</option><option value="enthusiastic">Enthusiastic</option><option value="fun">Fun</option></select></label>
                        <label>Language <select name="language" value={form.language} onChange={updateForm}><option value="en">English</option><option value="ne">Nepali</option><option value="hi">Hindi</option><option value="fr">French</option><option value="es">Spanish</option><option value="de">German</option></select></label>
                        <label>Length <select name="length" value={form.length} onChange={updateForm}><option value="short">Short · 100–150 words</option><option value="medium">Medium · 200–300 words</option><option value="long">Long · 350–450 words</option></select></label>
                    </div><label>Additional context <textarea name="additionalContext" value={form.additionalContext} onChange={updateForm} maxLength={2000} rows={4} /></label></section>
                    <div className="letter-actions"><button type="submit" disabled={generating}>{generating ? 'Generating…' : 'Generate cover letter'}</button><button type="button" className="secondary" onClick={close}>Close</button></div>
                </form>}
            </>}
        </section>
    </div>;
}

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { downloadCoverLetter } from '../utils/coverLetterExport';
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

export default function CoverLetterWorkspace({ application, aiEnabled, onClose }) {
    const closeButton = useRef(null);
    const dialog = useRef(null);
    const [form, setForm] = useState(initialForm);
    const [profile, setProfile] = useState(null);
    const [saved, setSaved] = useState([]);
    const [credits, setCredits] = useState(null);
    const [versions, setVersions] = useState([]);
    const [preview, setPreview] = useState(null);
    const [instructions, setInstructions] = useState('');
    const [refining, setRefining] = useState(false);
    const generateKey = useRef(null);
    const regenerateKey = useRef(null);
    const [active, setActive] = useState(null);
    const [draft, setDraft] = useState('');
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [noticeAccepted, setNoticeAccepted] = useState(false);

    useEffect(() => {
        closeButton.current?.focus();
        Promise.all([api.get('/career-profile'), api.get(`/applications/${application._id}/cover-letters`)])
            .then(([profileResponse, lettersResponse]) => {
                setProfile(profileResponse.data.profile);
                setSaved(lettersResponse.data.coverLetters);
            })
            .catch((err) => setError(err.response?.data?.message || 'Could not load cover letters. Try again.'))
            .finally(() => setLoading(false));
        if (aiEnabled) api.get('/ai/usage').then(({ data }) => setCredits(data.credits))
            .catch(() => setError('Could not load AI credits. Try reopening cover letters.'));
    }, [application._id, aiEnabled]);

    const dirty = active && draft !== active.content;
    const close = () => {
        if (generating || refining || saving) return;
        if (dirty && !window.confirm('Discard your unsaved cover letter edits?')) return;
        onClose();
    };

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === 'Escape') close();
            if (event.key !== 'Tab' || !dialog.current) return;
            const focusable = [...dialog.current.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')];
            if (!focusable.length) return;
            if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable.at(-1).focus(); }
            else if (!event.shiftKey && document.activeElement === focusable.at(-1)) { event.preventDefault(); focusable[0].focus(); }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    const updateForm = (event) => { setForm({ ...form, [event.target.name]: event.target.value }); generateKey.current = null; regenerateKey.current = null; };
    const refreshUsage = async () => { const { data } = await api.get('/ai/usage'); setCredits(data.credits); };
    const refreshVersions = async (id) => { const { data } = await api.get(`/cover-letters/${id}/versions`); setVersions(data.versions); };
    const loadSaved = async (id) => {
        if (dirty && !window.confirm('Discard your unsaved cover letter edits?')) return;
        setError('');
        setMessage('');
        try {
            const { data } = await api.get(`/cover-letters/${id}`);
            setActive(data.coverLetter);
            setDraft(data.coverLetter.content);
            setPreview(null);
            await refreshVersions(id);
        } catch (err) { setError(err.response?.data?.message || 'Could not load this cover letter.'); }
    };

    const generate = async (event) => {
        event.preventDefault();
        if (!aiEnabled || !noticeAccepted || generating || !credits || credits.remaining < credits.generationCost) return;
        setGenerating(true);
        setError('');
        setMessage('');
        try {
            generateKey.current ||= crypto.randomUUID();
            const { data } = await api.post(`/applications/${application._id}/cover-letters/generate`, form, { headers: { 'Idempotency-Key': generateKey.current } });
            const letter = { _id: data.coverLetterId, content: data.content, currentVersion: data.version };
            setActive(letter);
            setDraft(letter.content);
            setSaved((current) => [letter, ...current]);
            generateKey.current = null;
            await Promise.allSettled([refreshVersions(letter._id), refreshUsage()]);
            setMessage('Cover letter generated and saved.');
        } catch (err) {
            if (err.response) generateKey.current = null;
            setError(err.response?.data?.message || 'Could not generate a cover letter. Check your connection and try again.');
        }
        finally { setGenerating(false); }
    };

    const save = async () => {
        if (!dirty || saving) return;
        setSaving(true);
        setError('');
        setMessage('');
        try {
            const { data } = await api.patch(`/cover-letters/${active._id}`, { content: draft, baseVersion: active.currentVersion });
            setActive(data.coverLetter);
            setSaved((current) => current.map((letter) => letter._id === active._id ? data.coverLetter : letter));
            await refreshVersions(active._id).catch(() => {});
            setMessage('Cover letter saved.');
        } catch (err) { setError(err.response?.data?.message || 'Could not save your edits. Try again.'); }
        finally { setSaving(false); }
    };

    const regenerate = async (event) => {
        event.preventDefault();
        if (!aiEnabled || !noticeAccepted || refining || !credits || credits.remaining < credits.regenerationCost) return;
        setRefining(true);
        setError('');
        setMessage('');
        try {
            regenerateKey.current ||= crypto.randomUUID();
            const { data } = await api.post(`/cover-letters/${active._id}/regenerate`, {
                instructions, tone: form.tone, language: form.language, length: form.length,
                currentContent: draft, baseVersion: active.currentVersion,
            }, { headers: { 'Idempotency-Key': regenerateKey.current } });
            const updated = { ...active, content: data.content, currentVersion: data.version };
            setActive(updated);
            setDraft(data.content);
            setSaved((current) => current.map((letter) => letter._id === active._id ? updated : letter));
            setPreview(null);
            setInstructions('');
            regenerateKey.current = null;
            await Promise.allSettled([refreshVersions(active._id), refreshUsage()]);
            setMessage('Cover letter regenerated and saved.');
        } catch (err) {
            if (err.response) regenerateKey.current = null;
            setError(err.response?.data?.message || 'Could not regenerate the letter. Your current draft is still here.');
            if (err.response?.status === 409) await refreshUsage().catch(() => {});
        } finally { setRefining(false); }
    };

    const previewVersion = async (versionId) => {
        setError('');
        try { const { data } = await api.get(`/cover-letters/${active._id}/versions/${versionId}`); setPreview(data.version); }
        catch (err) { setError(err.response?.data?.message || 'Could not load this version.'); }
    };

    const restoreVersion = async () => {
        if (dirty && !window.confirm('Discard unsaved edits and restore this version?')) return;
        setError('');
        try {
            const { data } = await api.post(`/cover-letters/${active._id}/versions/${preview._id}/restore`, { baseVersion: active.currentVersion });
            setActive(data.coverLetter);
            setDraft(data.coverLetter.content);
            setSaved((current) => current.map((letter) => letter._id === active._id ? data.coverLetter : letter));
            setPreview(null);
            await refreshVersions(active._id).catch(() => {});
            setMessage('Version restored as a new revision.');
        } catch (err) { setError(err.response?.data?.message || 'Could not restore this version.'); }
    };

    const copy = async () => {
        try { await navigator.clipboard.writeText(preview?.content || draft); setMessage('Cover letter copied.'); }
        catch { setError('Could not copy the letter. Select and copy the text instead.'); }
    };

    const download = () => {
        try {
            downloadCoverLetter(preview?.content || active.content, application.company, application.role);
            setMessage(preview ? `Version ${preview.versionNumber} downloaded.` : 'Saved cover letter downloaded.');
        } catch { setError('Could not download the letter. Try copying the text instead.'); }
    };

    const remove = async () => {
        if (!window.confirm('Delete this saved cover letter?')) return;
        setError('');
        try {
            await api.delete(`/cover-letters/${active._id}`);
            setSaved((current) => current.filter((letter) => letter._id !== active._id));
            setActive(null);
            setDraft('');
            setVersions([]);
            setPreview(null);
            setMessage('Cover letter deleted.');
        } catch (err) { setError(err.response?.data?.message || 'Could not delete this cover letter.'); }
    };

    return <div className="modal-backdrop" onMouseDown={close}>
        <section ref={dialog} className="modal letter-workspace" role="dialog" aria-modal="true" aria-labelledby="letter-title" onMouseDown={(event) => event.stopPropagation()}>
            <header className="letter-header">
                <div><h2 id="letter-title">Cover letter for {application.role}</h2><p>{application.company}</p></div>
                <button ref={closeButton} type="button" className="details-close" onClick={close} aria-label="Close cover letter">×</button>
            </header>
            {error && <p className="error" role="alert">{error}</p>}
            {message && <p className="board-notice" role="status">{message}</p>}
            {loading ? <p role="status">Loading cover letters…</p> : <>
                {!aiEnabled && <p className="letter-credits" role="status">AI generation is unavailable for this account. Saved letters can still be read, edited, copied, downloaded, and restored.</p>}
                {aiEnabled && credits && <p className="letter-credits" role="status">{credits.remaining} of {credits.allocated} credits available. Renews {new Date(credits.renewsAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}.</p>}
                {aiEnabled && <div className="letter-notice"><p>Before using AI: Google Gemini processes the job details and career information you provide to write a draft. On an unpaid API tier, Google may use submissions and responses to improve its products, and human reviewers may see them. Do not include sensitive, confidential, or personal information. Review every draft for accuracy before sending it. <Link to="/privacy" target="_blank">Privacy Policy</Link></p><label><input type="checkbox" checked={noticeAccepted} onChange={(event) => setNoticeAccepted(event.target.checked)} /> I understand and want to use AI writing</label></div>}
                {saved.length > 0 && <div className="letter-saved">
                    <h3>Saved letters</h3>
                    <div>{saved.map((letter, index) => <button type="button" key={letter._id} onClick={() => loadSaved(letter._id)} aria-current={active?._id === letter._id ? 'true' : undefined}>Letter {saved.length - index}</button>)}</div>
                </div>}
                {active ? <div className="letter-editor">
                    <label htmlFor="letter-content">Cover letter</label>
                    <textarea id="letter-content" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={15000} rows={17} />
                    <div className="letter-actions">
                        <button type="button" onClick={save} disabled={!dirty || saving || refining}>{saving ? 'Saving…' : 'Save edits'}</button>
                        <button type="button" className="secondary" onClick={copy}>Copy text</button>
                        <button type="button" className="secondary" onClick={download}>Download .txt</button>
                        <button type="button" className="secondary" onClick={remove} disabled={refining}>Delete letter</button>
                        <button type="button" className="secondary" disabled={refining} onClick={() => { if (!dirty || window.confirm('Discard your unsaved cover letter edits?')) { setActive(null); setDraft(''); setVersions([]); setPreview(null); } }}>New letter</button>
                    </div>
                    {aiEnabled && <form className="letter-refine" onSubmit={regenerate}>
                        <h3>Refine with AI</h3>
                        <div className="letter-two">
                            <label>Tone <select name="tone" value={form.tone} onChange={updateForm}><option value="formal">Formal</option><option value="informal">Informal</option><option value="confident">Confident</option><option value="enthusiastic">Enthusiastic</option><option value="fun">Fun</option></select></label>
                            <label>Language <select name="language" value={form.language} onChange={updateForm}><option value="en">English</option><option value="ne">Nepali</option><option value="hi">Hindi</option><option value="fr">French</option><option value="es">Spanish</option><option value="de">German</option></select></label>
                            <label>Length <select name="length" value={form.length} onChange={updateForm}><option value="short">Short · 100–150 words</option><option value="medium">Medium · 200–300 words</option><option value="long">Long · 350–450 words</option></select></label>
                        </div>
                        <label>Revision instructions <textarea value={instructions} onChange={(event) => { setInstructions(event.target.value); regenerateKey.current = null; }} maxLength={2000} rows={3} placeholder="Make it shorter and more confident" /></label>
                        <button type="submit" disabled={refining || !noticeAccepted || !credits || credits.remaining < credits.regenerationCost}>{refining ? 'Regenerating…' : `Regenerate · ${credits?.regenerationCost ?? 1} credit${credits?.regenerationCost === 1 ? '' : 's'}`}</button>
                        {credits && credits.remaining < credits.regenerationCost && <p>Credits are exhausted. You can still edit and restore versions.</p>}
                    </form>}
                    <section className="letter-history"><h3>Version history</h3>
                        {versions.length === 0 ? <p>No versions available.</p> : <ul>{versions.map((version) => <li key={version._id}>
                            <button type="button" onClick={() => previewVersion(version._id)}>Version {version.versionNumber}</button>
                            <span>{version.creationType === 'generated' ? 'AI-generated' : 'Manually edited'} · {new Date(version.createdAt).toLocaleString()}</span>
                        </li>)}</ul>}
                        {preview && <div className="letter-preview"><h4>Version {preview.versionNumber}</h4><textarea readOnly aria-label={`Preview version ${preview.versionNumber}`} value={preview.content} rows={10} /><button type="button" onClick={restoreVersion}>Restore as new revision</button></div>}
                    </section>
                </div> : aiEnabled ? <form className="letter-form" onSubmit={generate}>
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
                    <div className="letter-actions"><button type="submit" disabled={generating || !noticeAccepted || !credits || credits.remaining < credits.generationCost}>{generating ? 'Generating…' : `Generate cover letter · ${credits?.generationCost ?? 1} credit${credits?.generationCost === 1 ? '' : 's'}`}</button><button type="button" className="secondary" onClick={close}>Close</button></div>
                    {credits && credits.remaining < credits.generationCost && <p>Credits are exhausted. Saved letters remain available to edit.</p>}
                </form> : <p>No saved letters for this application yet.</p>}
            </>}
        </section>
    </div>;
}

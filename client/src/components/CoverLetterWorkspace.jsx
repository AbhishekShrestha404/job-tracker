import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import './CoverLetterWorkspace.css';

const physicalLocation = (value) => typeof value === 'string' &&
    !/\b(remote|hybrid|work from home|anywhere)\b/i.test(value) ? value.trim() : '';
const initialForm = (job) => ({ jobTitle: job.role || '', companyName: job.company || '',
    jobDescription: job.description || '', companyAddress: physicalLocation(job.location), contactPerson: '', contactDesignation: '',
    contactEmail: '', resumeId: '', manualApplicantContext: '', tone: 'professional', language: 'en',
    length: 'medium', additionalContext: '' });
const tones = ['professional', 'formal', 'confident', 'enthusiastic', 'conversational', 'creative'];

export default function CoverLetterWorkspace({ application, aiEnabled, onClose }) {
    const { user } = useAuth();
    const dialog = useRef(null);
    const closeButton = useRef(null);
    const resumeFileInput = useRef(null);
    const generateKey = useRef(null);
    const regenerateKey = useRef(null);
    const [step, setStep] = useState(1);
    const [form, setForm] = useState(() => initialForm(application));
    const [resumes, setResumes] = useState([]);
    const [saved, setSaved] = useState([]);
    const [credits, setCredits] = useState(null);
    const [policy, setPolicy] = useState(null);
    const [accepted, setAccepted] = useState(false);
    const [active, setActive] = useState(null);
    const [draft, setDraft] = useState('');
    const [instructions, setInstructions] = useState('');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [showExtraFacts, setShowExtraFacts] = useState(false);

    const dirty = !!active && draft !== active.content;
    const policyCurrent = policy?.consent?.version === policy?.version && !!policy?.consent?.acceptedAt;
    useEffect(() => {
        closeButton.current?.focus();
        Promise.all([api.get(`/applications/${application._id}/cover-letters`), api.get('/resumes'), api.get('/ai/policy')])
            .then(([letters, resumeResult, policyResult]) => {
                setSaved(letters.data.coverLetters);
                setResumes(resumeResult.data.resumes);
                setPolicy(policyResult.data);
                const readyDefault = resumeResult.data.resumes.find((item) => item.isDefault && item.processingStatus === 'ready');
                if (readyDefault) setForm((current) => ({ ...current, resumeId: readyDefault._id }));
                if (policyResult.data.consent?.version === policyResult.data.version) setStep(2);
            }).catch((err) => setError(err.response?.data?.message || 'Could not load cover letter data.'))
            .finally(() => setLoading(false));
        if (aiEnabled) api.get('/ai/usage').then(({ data }) => setCredits(data.credits)).catch(() => {});
    }, [application._id, aiEnabled]);

    const close = () => { if (busy) return; if (dirty && !window.confirm('Discard unsaved cover letter edits?')) return; onClose(); };
    useEffect(() => {
        const onKey = (event) => {
            if (event.key === 'Escape') close();
            if (event.key !== 'Tab' || !dialog.current) return;
            const focusable = [...dialog.current.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')];
            if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable.at(-1)?.focus(); }
            if (!event.shiftKey && document.activeElement === focusable.at(-1)) { event.preventDefault(); focusable[0]?.focus(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });
    useEffect(() => {
        if (!dirty) return;
        const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);
    const change = (event) => { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); generateKey.current = null; };
    const chooseResume = (event) => {
        if (event.target.value === '__upload__') { event.target.value = form.resumeId; resumeFileInput.current?.click(); return; }
        if (event.target.value && form.manualApplicantContext.trim()) setShowExtraFacts(true);
        change(event);
    };
    const refreshCredits = () => api.get('/ai/usage').then(({ data }) => setCredits(data.credits));
    const fail = (err, fallback) => setError(err.response?.data?.message || fallback);
    const acceptPolicy = async () => {
        if (!accepted || !policy) return;
        setBusy(true); setError('');
        try { const { data } = await api.post('/ai/policy/accept', { version: policy.version, accepted: true }); setPolicy(data); setStep(2); }
        catch (err) { fail(err, 'Could not save your consent.'); }
        finally { setBusy(false); }
    };
    const upload = async (file) => {
        if (!file) return;
        setBusy(true); setError('');
        try {
            const data = new FormData(); data.append('file', file);
            const response = await api.post('/resumes', data);
            const { data: list } = await api.get('/resumes'); setResumes(list.resumes);
            if (response.data.resume.processingStatus === 'ready') {
                if (form.manualApplicantContext.trim()) setShowExtraFacts(true);
                setForm((current) => ({ ...current, resumeId: response.data.resume._id }));
            }
            else setError('The resume was saved, but text extraction failed. Retry it in My Documents or add manual facts.');
        } catch (err) { fail(err, 'Could not upload resume.'); }
        finally { setBusy(false); }
    };
    const loadSaved = async (id) => {
        if (dirty && !window.confirm('Discard unsaved cover letter edits?')) return;
        setError(''); setMessage('');
        try { const { data } = await api.get(`/cover-letters/${id}`); setActive(data.coverLetter); setDraft(data.coverLetter.content); }
        catch (err) { fail(err, 'Could not open cover letter.'); }
    };
    const generate = async () => {
        if (!aiEnabled || !policyCurrent || busy || !credits || credits.remaining < credits.generationCost) return;
        setBusy(true); setError(''); setMessage('');
        try {
            generateKey.current ||= crypto.randomUUID();
            const { data } = await api.post(`/applications/${application._id}/cover-letters/generate`, { ...form, resumeId: form.resumeId || null }, { headers: { 'Idempotency-Key': generateKey.current } });
            const letter = { _id: data.coverLetterId, content: data.content, currentVersion: data.version,
                title: `${form.jobTitle} at ${form.companyName}` };
            setActive(letter); setDraft(data.content); setSaved((current) => [letter, ...current]);
            generateKey.current = null; refreshCredits().catch(() => {});
            setMessage('Cover letter generated and saved to My Documents. Review it before sending.');
        } catch (err) { if (err.response) generateKey.current = null; fail(err, 'Could not generate a cover letter.'); }
        finally { setBusy(false); }
    };
    const save = async () => {
        if (!dirty || busy) return;
        setBusy(true); setError('');
        try { const { data } = await api.patch(`/cover-letters/${active._id}`, { content: draft, baseVersion: active.currentVersion });
            setActive(data.coverLetter); setSaved((current) => current.map((item) => item._id === active._id ? data.coverLetter : item)); setMessage('Edits saved.'); }
        catch (err) { fail(err, 'Could not save edits.'); }
        finally { setBusy(false); }
    };
    const regenerate = async (event) => {
        event.preventDefault();
        if (busy || !policyCurrent || !credits || credits.remaining < credits.regenerationCost) return;
        if (dirty && !window.confirm('Replace your unsaved edits with an AI revision?')) return;
        setBusy(true); setError('');
        try {
            regenerateKey.current ||= crypto.randomUUID();
            const { data } = await api.post(`/cover-letters/${active._id}/regenerate`, { instructions,
                tone: form.tone, language: form.language, length: form.length,
                currentContent: draft, baseVersion: active.currentVersion }, { headers: { 'Idempotency-Key': regenerateKey.current } });
            const updated = { ...active, content: data.content, currentVersion: data.version };
            setActive(updated); setDraft(data.content); setSaved((current) => current.map((item) => item._id === active._id ? updated : item));
            setInstructions(''); regenerateKey.current = null; refreshCredits().catch(() => {});
            setMessage('AI revision saved. Review it before sending.');
        } catch (err) { if (err.response) regenerateKey.current = null; fail(err, 'Could not revise this letter.'); }
        finally { setBusy(false); }
    };
    const downloadPDF = async () => {
        if (dirty) { setError('Save your edits before downloading a PDF.'); return; }
        try { const { data } = await api.get(`/cover-letters/${active._id}/pdf`, { responseType: 'blob' });
            const url = URL.createObjectURL(data); const anchor = document.createElement('a'); anchor.href = url;
            anchor.download = `cover-letter-${active._id}.pdf`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
        catch { setError('Could not download PDF.'); }
    };
    const remove = async () => {
        if (!window.confirm('Delete this saved cover letter?')) return;
        setBusy(true); setError('');
        try { await api.delete(`/cover-letters/${active._id}`); setSaved((current) => current.filter((item) => item._id !== active._id)); setActive(null); setDraft(''); setStep(policyCurrent ? 2 : 1); setMessage('Cover letter deleted.'); }
        catch (err) { fail(err, 'Could not delete this letter.'); }
        finally { setBusy(false); }
    };
    const selectedResume = resumes.find((item) => item._id === form.resumeId);
    const readyResumes = resumes.filter((item) => item.processingStatus === 'ready');
    const enoughContext = !!selectedResume && selectedResume.processingStatus === 'ready' ||
        form.manualApplicantContext.trim().length >= 150 && form.manualApplicantContext.trim().split(/\s+/).length >= 20;
    const next = () => {
        if (step === 2 && (!form.jobTitle.trim() || !form.companyName.trim())) { setError('Job title and company name are required.'); return; }
        if (step === 3 && !enoughContext) { setError('Choose a ready resume or add at least 150 characters and 20 words of professional facts.'); return; }
        setError(''); setStep((current) => Math.min(4, current + 1));
    };

    return <div className="modal-backdrop" onMouseDown={close}><section ref={dialog} className="modal letter-workspace" role="dialog" aria-modal="true" aria-labelledby="letter-title" onMouseDown={(event) => event.stopPropagation()}>
        <header className="letter-header"><div><h2 id="letter-title">Cover letter for {application.role}</h2><p>{application.company}</p></div><button ref={closeButton} className="details-close" type="button" onClick={close} aria-label="Close cover letter">×</button></header>
        {error && <p className="error" role="alert">{error}</p>}{message && <p className="board-notice" role="status">{message}</p>}
        {loading ? <p role="status">Loading cover letters…</p> : <>
            {!aiEnabled && <p className="letter-credits" role="status">{user.emailVerified === false
                ? <>Verify your email in <Link to="/app/settings" onClick={onClose}>Account settings</Link> to use AI writing.</>
                : user.aiAccessSuspended ? 'AI access is suspended for this account.' : 'AI writing is unavailable for this account.'} Saved letters can still be read, edited, copied, and downloaded.</p>}
            {aiEnabled && credits && <p className="letter-credits" role="status">{credits.remaining} of {credits.allocated} credits available.</p>}
            {active && aiEnabled && !policyCurrent && <div className="letter-notice"><p>Google Gemini will process the current draft, any selected resume text, and your revision instructions. Review AI output for errors. On an unpaid tier, use fictional test data only. <Link to="/privacy" target="_blank">Privacy Policy</Link></p><label><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /> I understand and consent to this AI writing policy</label><button type="button" disabled={!accepted || busy} onClick={acceptPolicy}>Save consent</button></div>}
            {saved.length > 0 && <div className="letter-saved"><h3>Saved letters</h3><div>{saved.map((item, index) => <button key={item._id} type="button" onClick={() => loadSaved(item._id)} aria-current={active?._id === item._id ? 'true' : undefined}>{item.title || `Letter ${saved.length - index}`}</button>)}</div></div>}
            {active ? <div className="letter-editor"><div className="letter-editor-head"><label htmlFor="letter-content">Cover letter</label><div className="letter-editor-tools">
                    <button type="button" className="letter-new" onClick={() => { if (!dirty || window.confirm('Discard unsaved edits?')) { setActive(null); setDraft(''); setStep(policyCurrent ? 2 : 1); } }}>New letter</button>
                    <button type="button" className="letter-icon-button" aria-label="Copy cover letter" title="Copy cover letter" onClick={() => navigator.clipboard.writeText(draft).then(() => setMessage('Copied.')).catch(() => setError('Could not copy text.'))}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="1" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg></button>
                    <button type="button" className="letter-icon-button letter-delete-button" aria-label="Delete cover letter" title="Delete cover letter" disabled={busy} onClick={remove}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" /></svg></button>
                </div></div><textarea id="letter-content" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={15000} rows={17} />
                <div className="letter-actions letter-editor-actions"><button type="button" onClick={save} disabled={!dirty || busy}>Save edits</button><button type="button" className="secondary" onClick={downloadPDF}>Download PDF</button></div>
                {aiEnabled && <form className="letter-refine" onSubmit={regenerate}><h3>Refine with AI</h3><div className="letter-two">
                    <label>Tone<select name="tone" value={form.tone} onChange={change}>{tones.map((tone) => <option key={tone} value={tone}>{tone[0].toUpperCase() + tone.slice(1)}</option>)}</select></label>
                    <label>Length<select name="length" value={form.length} onChange={change}><option value="short">Short</option><option value="medium">Medium</option><option value="long">Long</option></select></label></div>
                    <label>Revision instructions<textarea value={instructions} onChange={(event) => { setInstructions(event.target.value); regenerateKey.current = null; }} maxLength={2000} rows={3} placeholder="Describe what to change, or leave blank for a fresh take" /></label>
                    <button disabled={busy || !credits || credits.remaining < credits.regenerationCost}>{busy ? 'Writing…' : 'Refine'}</button></form>}
            </div> : aiEnabled ? <div className="letter-form">
                <p className="letter-step">Step {step} of 4 · {['AI writing policy', 'Job details', 'Applicant information', 'Writing preferences'][step - 1]}</p>
                {step === 1 && <section><h3>AI writing policy</h3><p>Google Gemini processes the job and applicant information you choose to submit. AI drafts can contain errors or unsupported claims. Review and edit the letter before sending it. On an unpaid Gemini tier, do not submit real personal, sensitive, or confidential information; use fictional test data only. <Link to="/privacy" target="_blank">Privacy Policy</Link></p>
                    <label className="letter-consent"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /> I understand and consent to this AI writing policy</label><div className="letter-actions"><button type="button" disabled={!accepted || busy} onClick={acceptPolicy}>Continue</button></div></section>}
                {step === 2 && <section><h3>Job details</h3><p>These edits affect this letter only.</p><div className="letter-two"><label>Job title<input name="jobTitle" value={form.jobTitle} onChange={change} maxLength={150} required /></label><label>Company name<input name="companyName" value={form.companyName} onChange={change} maxLength={150} required /></label></div>
                    <label>Job description (recommended)<textarea name="jobDescription" value={form.jobDescription} onChange={change} maxLength={12000} rows={5} /></label>{!form.jobDescription.trim() && <p className="letter-warning">Without a job description, the draft may be less tailored.</p>}
                    <div className="letter-two"><label>Hiring manager<input name="contactPerson" value={form.contactPerson} onChange={change} maxLength={150} /></label><label>Designation<input name="contactDesignation" value={form.contactDesignation} onChange={change} maxLength={150} /></label><label>Company address or location<input name="companyAddress" value={form.companyAddress} onChange={change} maxLength={500} /><span className="letter-field-note">{form.companyAddress && form.companyAddress === physicalLocation(application.location) ? 'From the tracked job. Edit it if you know the full address.' : 'Optional'}</span></label><label>Recipient email<input name="contactEmail" type="email" value={form.contactEmail} onChange={change} maxLength={254} /></label></div><div className="letter-actions"><button type="button" onClick={next}>Continue</button></div></section>}
                {step === 3 && <section className="letter-applicant-step"><h3>Applicant information</h3><p>Choose a resume or provide your experience directly.</p>
                    <label>Resume<select name="resumeId" value={form.resumeId} onChange={chooseResume}><option value="">No resume — use manual facts</option>{readyResumes.map((item) => <option key={item._id} value={item._id}>{item.name}{item.isDefault ? ' · default' : ''}</option>)}<option value="__upload__">Upload a new resume…</option></select></label>
                    <input ref={resumeFileInput} className="letter-hidden-file" type="file" accept=".pdf,.docx" aria-label="Select resume file" disabled={busy} onChange={(event) => { upload(event.target.files?.[0]); event.target.value = ''; }} />
                    {selectedResume ? <p className="letter-resume-note">Using {selectedResume.name}. Its saved text will be used for this draft.</p> : <p className="letter-resume-note">Without a resume, add at least 150 characters and 20 words about your experience below.</p>}
                    {(!selectedResume || showExtraFacts || !!form.manualApplicantContext.trim()) ? <label>Professional facts{selectedResume && <span className="letter-optional">Optional</span>}<textarea name="manualApplicantContext" value={form.manualApplicantContext} onChange={change} maxLength={5000} rows={selectedResume ? 3 : 5} placeholder="Relevant experience, skills, projects, and achievements" /></label>
                        : <button type="button" className="letter-add-facts" onClick={() => setShowExtraFacts(true)}>+ Add optional details</button>}
                    <div className="letter-actions"><button type="button" className="secondary" onClick={() => setStep(2)}>Back</button><button type="button" onClick={next}>Continue</button></div></section>}
                {step === 4 && <section><h3>Writing preferences</h3><div className="letter-two"><label>Tone<select name="tone" value={form.tone} onChange={change}>{tones.map((tone) => <option key={tone} value={tone}>{tone[0].toUpperCase() + tone.slice(1)}</option>)}</select></label><label>Length<select name="length" value={form.length} onChange={change}><option value="short">Short</option><option value="medium">Medium</option><option value="long">Long</option></select></label><label>Language<select name="language" value={form.language} onChange={change}><option value="en">English</option><option value="ne">Nepali</option><option value="hi">Hindi</option><option value="fr">French</option><option value="es">Spanish</option><option value="de">German</option></select></label></div>
                    <label>Additional writing instructions<textarea name="additionalContext" value={form.additionalContext} onChange={change} maxLength={2000} rows={3} /></label><div className="letter-actions"><button type="button" className="secondary" onClick={() => setStep(3)}>Back</button><button type="button" disabled={busy || !credits || credits.remaining < credits.generationCost} onClick={generate}>{busy ? 'Generating…' : 'Generate cover letter'}</button></div></section>}
            </div> : <p>No saved letters for this application yet.</p>}
        </>}
    </section></div>;
}

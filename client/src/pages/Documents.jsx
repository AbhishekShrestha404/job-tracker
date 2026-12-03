import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../api/client';
import './Documents.css';

const loadDocuments = () => Promise.all([api.get('/resumes'), api.get('/cover-letters')]);

export default function Documents() {
    const [tab, setTab] = useState('all');
    const [resumes, setResumes] = useState([]);
    const [letters, setLetters] = useState([]);
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [preview, setPreview] = useState(null);
    const [draft, setDraft] = useState('');
    const previewDirty = !!preview && draft !== preview.content;
    useEffect(() => {
        if (!previewDirty) return;
        const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
        const guardLinks = (event) => {
            if (!event.target.closest('a[href]')) return;
            if (!window.confirm('Discard unsaved cover letter edits?')) event.preventDefault();
        };
        window.addEventListener('beforeunload', warn);
        document.addEventListener('click', guardLinks, true);
        return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', guardLinks, true); };
    }, [previewDirty]);
    const refresh = async () => {
        const [resumeResult, letterResult] = await loadDocuments();
        setResumes(resumeResult.data.resumes);
        setLetters(letterResult.data.coverLetters);
    };
    useEffect(() => { loadDocuments().then(([resumeResult, letterResult]) => {
        setResumes(resumeResult.data.resumes);
        setLetters(letterResult.data.coverLetters);
    }).catch(() => setError('Could not load documents. Check your connection and try again.')).finally(() => setLoading(false)); }, []);
    const act = async (operation, success) => {
        setBusy(true); setError(''); setNotice('');
        try { await operation(); await refresh(); setNotice(success); }
        catch (err) { setError(err.response?.data?.message || 'Could not update this document.'); }
        finally { setBusy(false); }
    };
    const upload = (file) => {
        if (!file) return;
        const form = new FormData(); form.append('file', file);
        act(() => api.post('/resumes', form), 'Resume uploaded.');
    };
    const fileAction = async (resume, download) => {
        try {
            const { data } = await api.get(`/resumes/${resume._id}/file${download ? '?download=1' : ''}`, { responseType: 'blob' });
            const url = URL.createObjectURL(data);
            const anchor = document.createElement('a'); anchor.href = url;
            if (download) anchor.download = resume.name;
            else anchor.target = '_blank';
            anchor.rel = 'noopener'; anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch { setError('Could not open the resume.'); }
    };
    const openLetter = async (id) => {
        if (previewDirty && !window.confirm('Discard unsaved edits?')) return;
        try { const { data } = await api.get(`/cover-letters/${id}`); setPreview(data.coverLetter); setDraft(data.coverLetter.content); setError(''); }
        catch { setError('Could not open this cover letter.'); }
    };
    const saveLetter = () => act(async () => {
        const { data } = await api.patch(`/cover-letters/${preview._id}`, { content: draft, baseVersion: preview.currentVersion });
        setPreview(data.coverLetter); setDraft(data.coverLetter.content);
    }, 'Cover letter saved.');
    const showResumes = tab !== 'letters';
    const showLetters = tab !== 'resumes';
    return <><Navbar /><main className="documents-page">
        <header className="documents-heading"><div><h1>My documents</h1><p>Keep your resumes ready and your cover letters close to their applications.</p></div>
            <label className="btn btn--primary documents-upload">Upload resume<input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={busy} onChange={(event) => { upload(event.target.files?.[0]); event.target.value = ''; }} /></label>
        </header>
        <nav className="documents-tabs" aria-label="Document type">{[['all', 'All'], ['resumes', 'Resumes'], ['letters', 'Cover Letters']].map(([id, label]) =>
            <button className="btn btn--ghost" type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label} <span>{id === 'all' ? resumes.length + letters.length : id === 'resumes' ? resumes.length : letters.length}</span></button>)}</nav>
        {error && <p className="error" role="alert">{error} <button className="text-button" type="button" onClick={() => { setError(''); setLoading(true); refresh().catch(() => setError('Could not load documents. Check your connection and try again.')).finally(() => setLoading(false)); }}>Reload documents</button></p>}{notice && <p className="board-notice" role="status">{notice}</p>}
        {loading ? <div className="documents-loading" role="status" aria-label="Loading documents"><span className="skeleton skeleton-heading" /><span className="skeleton skeleton-card" /><span className="skeleton skeleton-card" /></div> : <>
        {showResumes && <section className="documents-section"><h2>Resumes</h2>{resumes.length ? <ul className="documents-list">{resumes.map((resume) => <li key={resume._id}>
            <div className="documents-icon">CV</div><div className="documents-info"><strong>{resume.name}</strong><small>{resume.mimeType === 'application/pdf' ? 'PDF' : 'DOCX'} · {new Date(resume.createdAt).toLocaleDateString()} · <span className={`documents-status status-${resume.processingStatus}`}>{resume.processingStatus}</span>{resume.isDefault && ' · Default'}</small></div>
            <div className="documents-actions"><button className="btn btn--secondary" onClick={() => fileAction(resume, false)}>View</button><button className="btn btn--secondary" onClick={() => fileAction(resume, true)}>Download</button>
                <button className="btn btn--secondary" disabled={busy} onClick={() => { const name = window.prompt('Resume name', resume.name); if (name && name.trim() !== resume.name) act(() => api.patch(`/resumes/${resume._id}`, { name: name.trim() }), 'Resume renamed.'); }}>Rename</button>
                {!resume.isDefault && <button className="btn btn--secondary" disabled={busy} onClick={() => act(() => api.patch(`/resumes/${resume._id}`, { isDefault: true }), 'Default resume updated.')}>Set default</button>}
                {resume.processingStatus === 'failed' && <button className="btn btn--secondary" disabled={busy} onClick={() => act(() => api.post(`/resumes/${resume._id}/retry`), 'Extraction retried.')}>Retry</button>}
                <button className="btn btn--danger" disabled={busy} onClick={() => { if (window.confirm('Delete this resume and its extracted text?')) act(() => api.delete(`/resumes/${resume._id}`), 'Resume deleted.'); }}>Delete</button></div>
        </li>)}</ul> : <p className="documents-empty">No resumes yet. Upload a PDF or DOCX to reuse it when writing letters.</p>}</section>}
        {showLetters && <section className="documents-section"><h2>Cover letters</h2>{letters.length ? <ul className="documents-list">{letters.map((letter) => <li key={letter._id}>
            <div className="documents-icon">CL</div><div className="documents-info"><strong>{letter.title || `Cover letter for ${letter.application?.role || 'application'}`}</strong><small>{letter.application?.company || 'Job application'} · Updated {new Date(letter.updatedAt).toLocaleDateString()}</small></div>
            <div className="documents-actions"><button className="btn btn--secondary" onClick={() => openLetter(letter._id)}>View / edit</button><Link className="btn btn--secondary" to="/app" state={{ applicationId: typeof letter.application === 'string' ? letter.application : letter.application?._id }}>Open job</Link>
                <button className="btn btn--secondary" onClick={() => { if (preview?._id === letter._id && previewDirty) { setError('Save edits before downloading a PDF.'); return; } act(async () => { const { data } = await api.get(`/cover-letters/${letter._id}/pdf`, { responseType: 'blob' }); const url = URL.createObjectURL(data); const a = document.createElement('a'); a.href = url; a.download = `cover-letter-${letter._id}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }, 'PDF downloaded.'); }}>Download PDF</button></div>
        </li>)}</ul> : <p className="documents-empty">No cover letters yet. Open a tracked job to write one.</p>}
            {preview && <div className="documents-preview"><h3>{preview.title || 'Cover letter'}</h3><label htmlFor="documents-letter-content">Letter content</label><textarea id="documents-letter-content" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={15000} rows={16} />
                <div className="documents-actions"><button className="btn btn--primary" disabled={!previewDirty || busy} onClick={saveLetter}>Save edits</button><button className="btn btn--secondary" onClick={() => navigator.clipboard.writeText(draft).then(() => setNotice('Cover letter copied.')).catch(() => setError('Could not copy the cover letter.'))}>Copy letter</button><button className="btn btn--ghost" onClick={() => { if (!previewDirty || window.confirm('Discard unsaved edits?')) { setPreview(null); setDraft(''); } }}>Close</button></div></div>}
        </section>}</>}
    </main></>;
}

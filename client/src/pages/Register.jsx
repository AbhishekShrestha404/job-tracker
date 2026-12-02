import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';
import GoogleSignIn from '../components/GoogleSignIn';
import Turnstile from '../components/Turnstile';
import api from '../api/client';

export default function Register() {
    const { user, loading, register, googleLogin } = useAuth();
    const navigate = useNavigate();
    const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [resume, setResume] = useState(null);
    const [turnstileToken, setTurnstileToken] = useState('');
    const [challengeKey, setChallengeKey] = useState(0);
    const challengeRequired = Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY);

    if (loading) return <p className="center">Loading...</p>;
    if (user) return <Navigate to="/app" replace />;

    const handleChange = (event) => {
        setForm({ ...form, [event.target.name]: event.target.value });
        if (error) setError('');
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (submitting) return;
        const firstName = form.firstName.trim();
        const lastName = form.lastName.trim();
        if (!firstName || !lastName) {
            setError('Enter your first and last name.');
            return;
        }
        if (form.password !== form.confirmPassword) {
            setError('Passwords do not match.');
            return;
        }
        setError('');
        setSubmitting(true);
        try {
            await register(`${firstName} ${lastName}`, form.email.trim(), form.password, turnstileToken);
            if (resume) {
                const data = new FormData(); data.append('file', resume);
                try { await api.post('/resumes', data); }
                catch { navigate('/app/documents', { replace: true, state: { uploadError: true } }); return; }
            }
            navigate(resume ? '/app/documents' : '/app/settings', { replace: true });
        } catch (err) {
            setTurnstileToken(''); setChallengeKey((key) => key + 1);
            setError(err.response?.data?.message || 'Could not create your account. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleGoogle = async (credential) => {
        if (challengeRequired && !turnstileToken) { setError('Complete the security check first.'); return; }
        setError('');
        try {
            await googleLogin(credential, turnstileToken);
            if (resume) {
                const data = new FormData(); data.append('file', resume);
                try { await api.post('/resumes', data); }
                catch { navigate('/app/documents', { replace: true, state: { uploadError: true } }); return; }
            }
            navigate(resume ? '/app/documents' : '/app', { replace: true });
        } catch (err) {
            setTurnstileToken(''); setChallengeKey((key) => key + 1);
            setError(err.response?.data?.message || 'Google sign in failed. Please try again.');
        }
    };

    return (
        <AuthLayout variant="register" title="Create your account" description="Start keeping your applications and next steps together.">
            <form className="auth-form" onSubmit={handleSubmit}>
                {error && <p className="auth-form-error" role="alert">{error}</p>}
                <div className="auth-name-row">
                    <div className="auth-field"><label htmlFor="register-first-name">First name</label><input id="register-first-name" name="firstName" autoComplete="given-name" value={form.firstName} onChange={handleChange} maxLength={25} required /></div>
                    <div className="auth-field"><label htmlFor="register-last-name">Last name</label><input id="register-last-name" name="lastName" autoComplete="family-name" value={form.lastName} onChange={handleChange} maxLength={24} required /></div>
                </div>
                <div className="auth-field"><label htmlFor="register-email">Email address</label><input id="register-email" type="email" name="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={handleChange} required /></div>
                <div className="auth-field">
                    <label htmlFor="register-password">Password</label>
                    <div className="auth-password-wrap"><input id="register-password" type={showPassword ? 'text' : 'password'} name="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={handleChange} minLength={8} required /><button className="auth-password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((shown) => !shown)}>{showPassword ? 'Hide' : 'Show'}</button></div>
                </div>
                <div className="auth-field"><label htmlFor="register-confirm-password">Confirm password</label><input id="register-confirm-password" type={showPassword ? 'text' : 'password'} name="confirmPassword" autoComplete="new-password" value={form.confirmPassword} onChange={handleChange} minLength={8} required /></div>
                <div className="auth-field"><label htmlFor="register-resume">Resume (optional, PDF or DOCX, up to 5 MB)</label><input id="register-resume" type="file" accept=".pdf,.docx" onChange={(event) => setResume(event.target.files?.[0] || null)} /></div>
                <Turnstile onToken={setTurnstileToken} resetKey={challengeKey} />
                <button className="auth-submit" type="submit" disabled={submitting || (challengeRequired && !turnstileToken)}>{submitting ? 'Creating account…' : 'Create account'}</button>
            </form>
            {import.meta.env.VITE_GOOGLE_CLIENT_ID && <div className="auth-social"><span>or</span><GoogleSignIn text="signup_with" onCredential={handleGoogle} onError={setError} /></div>}
            <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
            <p className="auth-legal-links">Read our <Link to="/privacy">Privacy Policy</Link> and <Link to="/terms">Terms of Service</Link>.</p>
        </AuthLayout>
    );
}

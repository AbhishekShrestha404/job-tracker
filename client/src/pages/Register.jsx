import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';
import GoogleSignIn from '../components/GoogleSignIn';
import Turnstile from '../components/Turnstile';
import api from '../api/client';

export default function Register() {
    const { user, loading, register, verifyRegistration, googleLogin } = useAuth();
    const navigate = useNavigate();
    const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [pendingEmail, setPendingEmail] = useState(() => sessionStorage.getItem('pendingRegistrationToken') ? sessionStorage.getItem('pendingRegistrationEmail') || '' : '');
    const [registrationToken, setRegistrationToken] = useState(() => sessionStorage.getItem('pendingRegistrationToken') || '');
    const [code, setCode] = useState('');
    const [turnstileToken, setTurnstileToken] = useState('');
    const [challengeKey, setChallengeKey] = useState(0);
    const challengeRequired = Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY);

    if (loading) return <p className="center" role="status">Connecting to JobTracker… The server may take a moment to wake up.</p>;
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
            const result = await register(`${firstName} ${lastName}`, form.email.trim(), form.password, turnstileToken);
            const email = form.email.trim().toLowerCase();
            sessionStorage.setItem('pendingRegistrationEmail', email);
            sessionStorage.setItem('pendingRegistrationToken', result.registrationToken);
            setPendingEmail(email);
            setRegistrationToken(result.registrationToken);
            setTurnstileToken(''); setChallengeKey((key) => key + 1);
        } catch (err) {
            setTurnstileToken(''); setChallengeKey((key) => key + 1);
            setError(err.response?.data?.message || 'Could not create your account. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleVerify = async (event) => {
        event.preventDefault();
        if (submitting) return;
        setSubmitting(true); setError('');
        try {
            await verifyRegistration(pendingEmail, code.trim());
            sessionStorage.removeItem('pendingRegistrationEmail');
            sessionStorage.removeItem('pendingRegistrationToken');
            navigate('/app', { replace: true });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not verify the code. Please try again.');
        } finally { setSubmitting(false); }
    };

    const handleResend = async () => {
        if (submitting) return;
        if (challengeRequired && !turnstileToken) { setError('Complete the security check first.'); return; }
        setSubmitting(true); setError('');
        try {
            await api.post('/auth/register/resend', { email: pendingEmail, registrationToken, turnstileToken });
            setCode('');
            setNotice('A new code was sent. Check your email.');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not resend the code.');
        } finally {
            setTurnstileToken(''); setChallengeKey((key) => key + 1);
            setSubmitting(false);
        }
    };

    const handleGoogle = async (credential) => {
        if (challengeRequired && !turnstileToken) { setError('Complete the security check first.'); return; }
        setError('');
        try {
            await googleLogin(credential, turnstileToken);
            sessionStorage.removeItem('pendingRegistrationEmail');
            sessionStorage.removeItem('pendingRegistrationToken');
            navigate('/app', { replace: true });
        } catch (err) {
            setTurnstileToken(''); setChallengeKey((key) => key + 1);
            setError(err.response?.data?.message || 'Google sign in failed. Please try again.');
        }
    };

    return (
        <AuthLayout variant="register" title={pendingEmail ? 'Check your email' : 'Create your account'} description={pendingEmail ? `Enter the six-digit code sent to ${pendingEmail}. It expires in 10 minutes.` : 'Start keeping your applications and next steps together.'}>
            {pendingEmail ? <form className="auth-form" onSubmit={handleVerify}>
                {error && <p className="auth-form-error" role="alert">{error}</p>}
                {notice && <p className="board-notice" role="status">{notice}</p>}
                <div className="auth-field"><label htmlFor="register-code">Verification code</label><input id="register-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} required /></div>
                <button className="btn btn--primary auth-submit" type="submit" disabled={submitting || code.length !== 6}>{submitting ? 'Verifying…' : 'Verify and create account'}</button>
                <Turnstile onToken={setTurnstileToken} resetKey={challengeKey} />
                <div className="auth-code-actions"><button className="btn btn--ghost" type="button" disabled={submitting || (challengeRequired && !turnstileToken)} onClick={handleResend}>Resend code</button>
                <button className="btn btn--ghost" type="button" disabled={submitting} onClick={() => { sessionStorage.removeItem('pendingRegistrationEmail'); sessionStorage.removeItem('pendingRegistrationToken'); setPendingEmail(''); setRegistrationToken(''); setCode(''); setError(''); }}>Edit account details</button></div>
            </form> : <>
            <form className="auth-form" onSubmit={handleSubmit}>
                {error && <p className="auth-form-error" role="alert">{error}</p>}
                <div className="auth-name-row">
                    <div className="auth-field"><label htmlFor="register-first-name">First name</label><input id="register-first-name" name="firstName" autoComplete="given-name" value={form.firstName} onChange={handleChange} maxLength={25} required /></div>
                    <div className="auth-field"><label htmlFor="register-last-name">Last name</label><input id="register-last-name" name="lastName" autoComplete="family-name" value={form.lastName} onChange={handleChange} maxLength={24} required /></div>
                </div>
                <div className="auth-field"><label htmlFor="register-email">Email address</label><input id="register-email" type="email" name="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={handleChange} required /></div>
                <div className="auth-field">
                    <label htmlFor="register-password">Password</label>
                    <div className="auth-password-wrap"><input id="register-password" type={showPassword ? 'text' : 'password'} name="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={handleChange} minLength={8} required /><button className="btn btn--ghost auth-password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((shown) => !shown)}>{showPassword ? 'Hide' : 'Show'}</button></div>
                </div>
                <div className="auth-field"><label htmlFor="register-confirm-password">Confirm password</label><input id="register-confirm-password" type={showPassword ? 'text' : 'password'} name="confirmPassword" autoComplete="new-password" value={form.confirmPassword} onChange={handleChange} minLength={8} required /></div>
                <Turnstile onToken={setTurnstileToken} resetKey={challengeKey} />
                <button className="btn btn--primary auth-submit" type="submit" disabled={submitting || (challengeRequired && !turnstileToken)}>{submitting ? 'Sending code…' : 'Send verification code'}</button>
            </form>
            {import.meta.env.VITE_GOOGLE_CLIENT_ID && <div className="auth-social"><span>or</span><GoogleSignIn text="signup_with" onCredential={handleGoogle} onError={setError} /></div>}
            </>}
            <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
            <p className="auth-legal-links">Read our <Link to="/privacy">Privacy Policy</Link> and <Link to="/terms">Terms of Service</Link>.</p>
        </AuthLayout>
    );
}

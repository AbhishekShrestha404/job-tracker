import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';
import GoogleSignIn from '../components/GoogleSignIn';
import Turnstile from '../components/Turnstile';

export default function Login() {
    const { user, loading, login, googleLogin } = useAuth();
    const navigate = useNavigate();
    const [form, setForm] = useState({ email: '', password: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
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
        setError('');
        setSubmitting(true);
        try {
            await login(form.email.trim(), form.password, turnstileToken);
            navigate('/app', { replace: true });
        } catch (err) {
            setTurnstileToken(''); setChallengeKey((key) => key + 1);
            setError(err.response?.data?.message || (err.request
                ? 'Cannot reach the server. Check your connection and try again.'
                : 'Could not log in. Please try again.'));
        } finally {
            setSubmitting(false);
        }
    };

    const handleGoogle = async (credential) => {
        if (challengeRequired && !turnstileToken) { setError('Complete the security check first.'); return; }
        setError('');
        try {
            await googleLogin(credential, turnstileToken);
            navigate('/app', { replace: true });
        } catch (err) {
            setTurnstileToken(''); setChallengeKey((key) => key + 1);
            setError(err.response?.data?.message || 'Google sign in failed. Please try again.');
        }
    };

    return (
        <AuthLayout variant="login" title="Welcome back" description="Log in to pick up where your job search left off.">
            <form className="auth-form" onSubmit={handleSubmit}>
                {error && <p className="auth-form-error" role="alert">{error}</p>}
                <div className="auth-field">
                    <label htmlFor="login-email">Email address</label>
                    <input id="login-email" type="email" name="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={handleChange} required />
                </div>
                <div className="auth-field">
                    <label htmlFor="login-password">Password</label>
                    <div className="auth-password-wrap">
                        <input id="login-password" type={showPassword ? 'text' : 'password'} name="password" autoComplete="current-password" placeholder="Enter your password" value={form.password} onChange={handleChange} required />
                        <button className="btn btn--ghost auth-password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((shown) => !shown)}>{showPassword ? 'Hide' : 'Show'}</button>
                    </div>
                </div>
                <Turnstile onToken={setTurnstileToken} resetKey={challengeKey} />
                <button className="btn btn--primary auth-submit" type="submit" disabled={submitting || (challengeRequired && !turnstileToken)}>{submitting ? 'Logging in…' : 'Log in'}</button>
            </form>
            <p className="auth-forgot"><Link to="/forgot-password">Forgot password?</Link></p>
            {import.meta.env.VITE_GOOGLE_CLIENT_ID && <div className="auth-social"><span>or</span><GoogleSignIn onCredential={handleGoogle} onError={setError} /></div>}
            <p className="auth-switch">New to JobTracker? <Link to="/register">Create an account</Link></p>
        </AuthLayout>
    );
}

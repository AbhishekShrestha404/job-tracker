import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import AuthLayout from '../components/AuthLayout';

export default function ResetPassword() {
    const [params] = useSearchParams();
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const email = params.get('email');
    const token = params.get('token');

    const submit = async (event) => {
        event.preventDefault();
        if (password !== confirm) { setError('Passwords do not match.'); return; }
        setSubmitting(true);
        setError('');
        try {
            await api.post('/auth/reset-password', { email, token, password });
            setDone(true);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not reset your password. Please request a new link.');
        } finally {
            setSubmitting(false);
        }
    };

    return <AuthLayout variant="login" title="Choose a new password" description="Use at least eight characters.">
        {error && <p className="auth-form-error" role="alert">{error}</p>}
        {!email || !token ? <p>This reset link is incomplete. <Link to="/forgot-password">Request a new link</Link>.</p> :
            done ? <p role="status">Your password has been updated. You can now log in.</p> :
                <form className="auth-form" onSubmit={submit}>
                    <div className="auth-field"><label htmlFor="new-password">New password</label><input id="new-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></div>
                    <div className="auth-field"><label htmlFor="confirm-password">Confirm password</label><input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} required /></div>
                    <button className="btn btn--primary auth-submit" disabled={submitting}>{submitting ? 'Updating…' : 'Update password'}</button>
                </form>}
        <p className="auth-switch"><Link to="/login">Back to log in</Link></p>
    </AuthLayout>;
}

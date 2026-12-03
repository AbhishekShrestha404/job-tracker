import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import AuthLayout from '../components/AuthLayout';

export default function ForgotPassword() {
    const [email, setEmail] = useState('');
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setSubmitting(true);
        setError('');
        try {
            const { data } = await api.post('/auth/forgot-password', { email: email.trim() });
            setMessage(data.message);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not request a reset link. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    return <AuthLayout variant="login" title="Reset your password" description="Enter your account email and we’ll send you a reset link.">
        {error && <p className="auth-form-error" role="alert">{error}</p>}
        {message ? <p role="status">{message}</p> : <form className="auth-form" onSubmit={submit}>
            <div className="auth-field"><label htmlFor="reset-email">Email address</label><input id="reset-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            <button className="btn btn--primary auth-submit" disabled={submitting}>{submitting ? 'Sending…' : 'Send reset link'}</button>
        </form>}
        <p className="auth-switch"><Link to="/login">Back to log in</Link></p>
    </AuthLayout>;
}

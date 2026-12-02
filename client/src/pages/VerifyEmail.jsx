import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function VerifyEmail() {
    const [params] = useSearchParams();
    const token = params.get('token');
    const [message, setMessage] = useState(token ? 'Verifying your email…' : 'Verification link is invalid.');
    const submittedToken = useRef(null);
    const { refreshUser } = useAuth();
    useEffect(() => {
        if (!token || submittedToken.current === token) return;
        submittedToken.current = token;
        api.post('/auth/verification/confirm', { token })
            .then(async () => { await refreshUser().catch(() => {}); setMessage('Your email is verified. You can use AI writing when it is available for your account.'); })
            .catch((error) => setMessage(error.response?.data?.message || 'Could not verify your email.'));
    }, [token, refreshUser]);
    return <main className="verification-page"><Link className="navbar-brand" to="/" aria-label="JobTracker home"><img src="/logo.svg" alt="" /><span>JobTracker</span></Link><section className="verification-panel"><h1>Email verification</h1><p role="status">{message}</p><Link to="/app/settings">Go to account settings</Link></section></main>;
}

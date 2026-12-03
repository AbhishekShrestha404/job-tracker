import { NavLink } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
    const { user, logout } = useAuth();
    const [open, setOpen] = useState(false);
    const [error, setError] = useState('');
    const profileRef = useRef(null);
    const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase() || '?';

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event) => {
            if (!profileRef.current?.contains(event.target)) setOpen(false);
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                setOpen(false);
                profileRef.current?.querySelector('.profile-trigger')?.focus();
            }
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    const signOut = async () => {
        setError('');
        setOpen(false);
        try { await logout(); }
        catch { setError('Could not sign out. Please try again.'); }
    };

    return (
        <header className="navbar">
            <NavLink className="navbar-brand" to="/app" aria-label="JobTracker home"><img src="/logo.svg" alt="" /><span>JobTracker</span></NavLink>
            <nav className="app-nav" aria-label="Application navigation"><NavLink to="/app" end>My applications</NavLink><NavLink to="/app/documents">My documents</NavLink></nav>
            <div className="profile-menu" ref={profileRef}>
                <button className="btn btn--ghost profile-trigger" type="button" aria-label={`Account menu for ${user?.name || 'user'}`} aria-expanded={open} aria-controls="account-menu" onClick={() => setOpen(!open)}>
                    <span className="profile-avatar" aria-hidden="true"><span>{initials}</span>{user?.avatarUrl && <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}</span>
                    <span className="profile-name">{user?.name}</span>
                    <svg className="profile-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6" /></svg>
                </button>
                {open && <div className="profile-dropdown" id="account-menu">
                    <div className="profile-identity"><strong>{user?.name}</strong><span>{user?.email}</span></div>
                    <NavLink className="btn btn--ghost" to="/app/settings" onClick={() => setOpen(false)}>Account settings</NavLink>
                    <button type="button" className="btn btn--ghost" onClick={signOut}>Sign out</button>
                </div>}
            </div>
            {error && <p className="navbar-error" role="alert">{error}</p>}
        </header>
    );
}

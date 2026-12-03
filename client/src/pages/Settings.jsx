import { useState } from 'react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import GoogleSignIn from '../components/GoogleSignIn';
import api from '../api/client';

export default function Settings() {
    const { user, updateProfile, updateAvatar, deleteAvatar, changePassword, deleteAccount } = useAuth();
    const [name, setName] = useState(user.name);
    const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
    const [profileMessage, setProfileMessage] = useState('');
    const [passwordMessage, setPasswordMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const [deleteConfirmation, setDeleteConfirmation] = useState('');
    const [deletePassword, setDeletePassword] = useState('');
    const [googleCredential, setGoogleCredential] = useState('');
    const [deleteMessage, setDeleteMessage] = useState('');
    const [verificationMessage, setVerificationMessage] = useState('');
    const initials = user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

    const saveProfile = async (event) => {
        event.preventDefault();
        setBusy(true);
        setProfileMessage('');
        try { await updateProfile(name.trim()); setProfileMessage('Name updated.'); }
        catch (err) { setProfileMessage(err.response?.data?.message || 'Could not update your name.'); }
        finally { setBusy(false); }
    };

    const savePassword = async (event) => {
        event.preventDefault();
        if (passwords.next !== passwords.confirm) { setPasswordMessage('Passwords do not match.'); return; }
        setBusy(true);
        setPasswordMessage('');
        try {
            await changePassword(passwords.current, passwords.next);
            setPasswords({ current: '', next: '', confirm: '' });
            setPasswordMessage('Password updated.');
        } catch (err) { setPasswordMessage(err.response?.data?.message || 'Could not update your password.'); }
        finally { setBusy(false); }
    };

    const removeAccount = async (event) => {
        event.preventDefault();
        if (deleteConfirmation !== 'DELETE') return;
        if (!window.confirm('Permanently delete your account and every saved application? This cannot be undone.')) return;
        setBusy(true);
        setDeleteMessage('');
        try {
            await deleteAccount(user.provider === 'google' ? { credential: googleCredential } : { password: deletePassword });
        } catch (err) {
            setDeleteMessage(err.response?.data?.message || 'Could not delete your account. Please try again.');
            setGoogleCredential('');
        } finally { setBusy(false); }
    };

    return <><Navbar /><main className="settings-page">
        <h2>Account settings</h2>
        <section className="settings-section">
            <h3>Profile</h3>
            <p>Signed in as {user.email} using {user.provider === 'google' ? 'Google' : 'email and password'}.</p>
            <div className="settings-picture">
                <span className="settings-picture-preview" aria-hidden="true"><span>{initials}</span>{user.avatarUrl && <img src={user.avatarUrl} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}</span>
                <div className="settings-picture-details"><strong>Profile picture</strong><p>PNG, JPEG, or WebP · up to 1 MB</p><div className="settings-picture-actions">
                    <label className="btn btn--secondary settings-picture-upload" htmlFor="account-picture" aria-disabled={busy}>Upload photo</label>
                    {user.avatarUrl && <button className="btn btn--danger settings-picture-remove" type="button" disabled={busy} onClick={async () => {
                        setBusy(true); setProfileMessage('');
                        try { await deleteAvatar(); setProfileMessage('Profile picture removed.'); }
                        catch (err) { setProfileMessage(err.response?.data?.message || 'Could not remove picture.'); }
                        finally { setBusy(false); }
                    }}>Remove</button>}
                </div></div>
                <input id="account-picture" className="settings-picture-input" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async (event) => {
                    const file = event.target.files?.[0]; if (!file) return;
                    setBusy(true); setProfileMessage('');
                    try { await updateAvatar(file); setProfileMessage('Profile picture updated.'); }
                    catch (err) { setProfileMessage(err.response?.data?.message || 'Could not upload picture.'); }
                    finally { setBusy(false); event.target.value = ''; }
                }} />
            </div>
            <form onSubmit={saveProfile}>
                <label htmlFor="account-name">Name</label>
                <input id="account-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={50} required />
                <button className="btn btn--primary" disabled={busy}>Save name</button>
            </form>
            {profileMessage && <p role="status">{profileMessage}</p>}
        </section>
        <section className="settings-section">
            <h3>Email verification</h3>
            <p>{user.emailVerified ? user.provider === 'google' ? 'Your email was verified when you signed in with Google.' : 'Your email is verified.'
                : user.provider === 'google' ? 'Sign out and sign in with Google again to verify your email.'
                    : 'Verify your email to use AI writing. Check your inbox or request a link below.'}</p>
            {!user.emailVerified && user.provider !== 'google' && <button className="btn btn--secondary" type="button" disabled={busy} onClick={async () => {
                setBusy(true); setVerificationMessage('');
                try { const { data } = await api.post('/auth/verification/send'); setVerificationMessage(data.message); }
                catch (error) { setVerificationMessage(error.response?.data?.message || 'Could not send verification email.'); }
                finally { setBusy(false); }
            }}>Resend verification email</button>}
            {verificationMessage && <p role="status">{verificationMessage}</p>}
        </section>
        {user.provider !== 'google' && <section className="settings-section">
            <h3>Change password</h3>
            <form onSubmit={savePassword}>
                <label htmlFor="current-password">Current password</label>
                <input id="current-password" type="password" autoComplete="current-password" value={passwords.current} onChange={(event) => setPasswords({ ...passwords, current: event.target.value })} required />
                <label htmlFor="settings-new-password">New password</label>
                <input id="settings-new-password" type="password" autoComplete="new-password" minLength={8} value={passwords.next} onChange={(event) => setPasswords({ ...passwords, next: event.target.value })} required />
                <label htmlFor="settings-confirm-password">Confirm new password</label>
                <input id="settings-confirm-password" type="password" autoComplete="new-password" minLength={8} value={passwords.confirm} onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })} required />
                <button className="btn btn--primary" disabled={busy}>Update password</button>
            </form>
            {passwordMessage && <p role="status">{passwordMessage}</p>}
        </section>}
        <section className="settings-section settings-danger">
            <h3>Delete account</h3>
            <p>Permanently removes your account and all saved applications. This cannot be undone.</p>
            <form onSubmit={removeAccount}>
                {user.provider === 'google' ? <>
                    <p>Confirm your Google account</p>
                    <GoogleSignIn onCredential={setGoogleCredential} onError={setDeleteMessage} text="continue_with" />
                    {googleCredential && <p className="settings-verified" role="status">Google account selected. Finish the confirmation below.</p>}
                </> : <>
                    <label htmlFor="delete-password">Confirm current password</label>
                    <input id="delete-password" type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} required />
                </>}
                <label htmlFor="delete-confirmation">Type DELETE to confirm</label>
                <input id="delete-confirmation" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} autoComplete="off" required />
                <button className="btn btn--danger" type="submit" disabled={busy || deleteConfirmation !== 'DELETE' || (user.provider === 'google' ? !googleCredential : !deletePassword)}>Delete account</button>
            </form>
            {deleteMessage && <p role="alert">{deleteMessage}</p>}
        </section>
    </main></>;
}

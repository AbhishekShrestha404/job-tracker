import { useEffect, useRef, useState } from 'react';

let scriptPromise;
function loadGoogle() {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (!scriptPromise) {
        scriptPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.onload = resolve;
            script.onerror = () => {
                scriptPromise = null;
                reject(new Error('Google sign in could not load'));
            };
            document.head.appendChild(script);
        });
    }
    return scriptPromise;
}

export default function GoogleSignIn({ onCredential, onError, text = 'signin_with' }) {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    const container = useRef(null);
    const callbacks = useRef({ onCredential, onError });
    const [unavailable, setUnavailable] = useState(false);

    useEffect(() => {
        callbacks.current = { onCredential, onError };
    }, [onCredential, onError]);

    useEffect(() => {
        if (!clientId) return;
        let cancelled = false;
        loadGoogle().then(() => {
            if (cancelled || !container.current) return;
            window.google.accounts.id.initialize({
                client_id: clientId,
                callback: (response) => callbacks.current.onCredential(response.credential),
            });
            container.current.replaceChildren();
            window.google.accounts.id.renderButton(container.current, {
                type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular',
                text, width: Math.min(container.current.offsetWidth, 400),
            });
        }).catch(() => {
            if (!cancelled) { setUnavailable(true); callbacks.current.onError('Google sign in could not load.'); }
        });
        return () => { cancelled = true; };
    }, [clientId, text]);

    if (!clientId || unavailable) return null;
    return <div className="google-sign-in" ref={container} />;
}

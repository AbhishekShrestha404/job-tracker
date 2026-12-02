import { useEffect, useRef } from 'react';

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
let scriptPromise;

function loadScript() {
    if (window.turnstile) return Promise.resolve();
    if (!scriptPromise) scriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
    return scriptPromise;
}

export default function Turnstile({ onToken, resetKey }) {
    const element = useRef(null);
    useEffect(() => {
        if (!siteKey) return undefined;
        let active = true;
        let widget;
        loadScript().then(() => {
            if (active && element.current) widget = window.turnstile.render(element.current, {
                sitekey: siteKey, action: 'auth',
                callback: onToken, 'expired-callback': () => onToken(''), 'error-callback': () => onToken(''),
            });
        }).catch(() => onToken(''));
        return () => { active = false; if (widget !== undefined) window.turnstile.remove(widget); };
    }, [onToken, resetKey]);
    return siteKey ? <div ref={element} aria-label="Security check" /> : null;
}

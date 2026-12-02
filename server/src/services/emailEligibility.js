import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const disposableDomains = new Set(require('disposable-email-domains'));

export function normalizeEmail(value) {
    if (typeof value !== 'string') return '';
    return value.trim().toLowerCase();
}

export function canonicalEmail(value) {
    const email = normalizeEmail(value);
    const parts = email.split('@');
    if (parts.length !== 2) return email;
    const [local, domain] = parts;
    if (domain === 'gmail.com' || domain === 'googlemail.com')
        return `${local.split('+')[0].replaceAll('.', '')}@gmail.com`;
    return email;
}

export function disposableEmail(value) {
    const domain = normalizeEmail(value).split('@')[1];
    if (!domain) return false;
    const parts = domain.split('.');
    return parts.some((_, index) => disposableDomains.has(parts.slice(index).join('.')));
}

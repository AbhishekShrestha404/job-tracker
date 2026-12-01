function slug(value) {
    return Array.from(String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')).slice(0, 60).join('') || 'unknown';
}

export function coverLetterFilename(company, role) {
    return `cover-letter-${slug(company)}-${slug(role)}.txt`;
}

export function downloadCoverLetter(content, company, role) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = coverLetterFilename(company, role);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}

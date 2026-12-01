import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { Worker } from 'node:worker_threads';

export const PDF = 'application/pdf';
export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function detectResumeType(buffer) {
    if (buffer.subarray(0, 5).toString() === '%PDF-') return PDF;
    if (buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) &&
        buffer.includes(Buffer.from('[Content_Types].xml')) && buffer.includes(Buffer.from('word/document.xml'))) return DOCX;
    return null;
}

export async function extractResumeText(buffer, mimeType) {
    let text;
    if (mimeType === PDF) {
        const parser = new PDFParse({ data: buffer });
        try { text = (await parser.getText()).text; }
        finally { await parser.destroy(); }
    } else if (mimeType === DOCX) {
        text = (await mammoth.extractRawText({ buffer })).value;
    } else throw new Error('Unsupported resume type');
    const clean = text?.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim() || '';
    if (clean.length < 150) throw new Error('No usable resume text found');
    if (clean.length > 100000) throw new Error('Resume text is too long');
    return clean;
}

export function extractResumeTextWithTimeout(buffer, mimeType, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./resumeExtractionWorker.js', import.meta.url), {
            workerData: { buffer, mimeType }, resourceLimits: { maxOldGenerationSizeMb: 128 },
        });
        const timer = setTimeout(() => { worker.terminate(); reject(new Error('Extraction timed out')); }, timeoutMs);
        worker.once('message', (result) => {
            clearTimeout(timer); worker.terminate();
            if (result.error) reject(new Error(result.error)); else resolve(result.text);
        });
        worker.once('error', (error) => { clearTimeout(timer); reject(error); });
        worker.once('exit', (code) => { if (code !== 0) { clearTimeout(timer); reject(new Error('Extraction worker stopped')); } });
    });
}

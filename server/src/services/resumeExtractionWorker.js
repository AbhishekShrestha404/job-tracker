import { parentPort, workerData } from 'node:worker_threads';
import { extractResumeText } from './resumeExtraction.js';

try {
    const text = await extractResumeText(Buffer.from(workerData.buffer), workerData.mimeType);
    parentPort.postMessage({ text });
} catch {
    parentPort.postMessage({ error: 'Extraction failed' });
}

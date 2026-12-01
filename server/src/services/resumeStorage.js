import mongoose from 'mongoose';
import { Readable } from 'node:stream';

function bucket() { return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'resumeFiles' }); }

export async function storeResume(buffer, mimeType) {
    const id = new mongoose.Types.ObjectId();
    await new Promise((resolve, reject) => {
        Readable.from(buffer).pipe(bucket().openUploadStreamWithId(id, id.toString(), { contentType: mimeType }))
            .on('finish', resolve).on('error', reject);
    });
    return id;
}

export async function readResume(fileKey) {
    const chunks = [];
    for await (const chunk of bucket().openDownloadStream(fileKey)) chunks.push(chunk);
    return Buffer.concat(chunks);
}

export async function deleteResumeFile(fileKey) {
    try { await bucket().delete(fileKey); }
    catch (error) { if (error.code !== 'ENOENT' && error.name !== 'MongoGridFSFileNotFoundError') throw error; }
}

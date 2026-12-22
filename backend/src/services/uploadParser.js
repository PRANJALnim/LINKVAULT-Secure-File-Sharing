import busboy from 'busboy';
import { HttpError } from '../lib/errors.js';

// Reads a multipart upload as a stream. The file part is handed to `onFile`
// (which streams it to storage) as it arrives, so a 50 MB upload never sits in
// server memory. v1 used multer's memory storage, which buffered every file whole.
//
// Resolves with { fields, file } where file is the result of onFile plus metadata,
// or null if no file was sent.
export function parseMultipart(req, { maxFileSize, maxFieldSize, onFile }) {
    return new Promise((resolve, reject) => {
        let bb;
        try {
            bb = busboy({
                headers: req.headers,
                limits: { files: 1, fields: 20, fileSize: maxFileSize, fieldSize: maxFieldSize },
            });
        } catch {
            return reject(new HttpError(415, 'Expected multipart/form-data'));
        }

        const fields = {};
        let filePromise = null;
        let fieldTooLong = false;

        bb.on('field', (name, value, info) => {
            if (info.valueTruncated) fieldTooLong = true;
            fields[name] = value;
        });

        bb.on('file', (name, stream, info) => {
            if (name !== 'file') {
                stream.resume(); // ignore unexpected file parts, but keep reading
                return;
            }
            const meta = { originalName: info.filename || 'file', mimeType: info.mimeType, size: 0, truncated: false };
            stream.on('data', (chunk) => { meta.size += chunk.length; });
            stream.on('limit', () => { meta.truncated = true; });
            filePromise = Promise.resolve(onFile(stream, meta)).then((stored) => ({ ...meta, ...stored }));
            // Avoid an unhandled rejection if the request fails before we await it.
            filePromise.catch(() => {});
        });

        bb.on('error', (err) => reject(new HttpError(400, `Malformed upload: ${err.message}`)));
        bb.on('close', async () => {
            try {
                const file = filePromise ? await filePromise : null;
                if (fieldTooLong) {
                    return reject(Object.assign(new HttpError(413, 'A text field is too large'), { file }));
                }
                resolve({ fields, file });
            } catch (err) {
                reject(err);
            }
        });

        req.on('aborted', () => reject(new HttpError(400, 'Upload aborted by client')));
        req.pipe(bb);
    });
}

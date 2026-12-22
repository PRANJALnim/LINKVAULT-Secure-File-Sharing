// In-memory storage with the same interface as the Cloudinary one.
// Used by tests and for running the app locally without a Cloudinary account.
export function createMemoryStorage() {
    const files = new Map();
    const storage = {
        deliveryType: 'authenticated',
        files,
        failDeletes: false,

        async upload(stream, { publicId }) {
            const chunks = [];
            for await (const chunk of stream) chunks.push(chunk);
            const body = Buffer.concat(chunks);
            files.set(publicId, body);
            return { publicId, bytes: body.length };
        },

        getDownloadUrl(publicId, { expiresInSeconds }) {
            const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
            return `memory://${encodeURIComponent(publicId)}?expires=${expires}`;
        },

        async delete(publicId) {
            if (storage.failDeletes) throw new Error('simulated storage outage');
            files.delete(publicId);
        },

        async ping() {},
    };
    return storage;
}

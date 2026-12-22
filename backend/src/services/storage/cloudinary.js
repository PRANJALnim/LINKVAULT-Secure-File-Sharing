import { v2 as cloudinary } from 'cloudinary';

// Files are uploaded as "authenticated" raw assets. They have no public URL:
// the only way to download one is a signed URL that expires after a few minutes.
// That is what makes link expiry and view limits apply to files too.
export function createCloudinaryStorage({ cloudName, apiKey, apiSecret }) {
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });

    return {
        deliveryType: 'authenticated',

        // Streams the incoming bytes straight to Cloudinary; nothing is buffered in memory.
        upload(stream, { publicId }) {
            return new Promise((resolve, reject) => {
                const destination = cloudinary.uploader.upload_stream(
                    { public_id: publicId, resource_type: 'raw', type: 'authenticated', overwrite: false },
                    (err, result) => (err ? reject(err) : resolve({ publicId: result.public_id, bytes: result.bytes })),
                );
                stream.on('error', reject);
                stream.pipe(destination);
            });
        },

        getDownloadUrl(publicId, { deliveryType = 'authenticated', expiresInSeconds }) {
            return cloudinary.utils.private_download_url(publicId, '', {
                resource_type: 'raw',
                type: deliveryType,
                expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
                attachment: true,
            });
        },

        async delete(publicId, { deliveryType = 'authenticated' } = {}) {
            const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'raw', type: deliveryType, invalidate: true });
            // "not found" means it is already gone, which is the outcome we want.
            if (result.result !== 'ok' && result.result !== 'not found') {
                throw new Error(`Cloudinary delete returned "${result.result}"`);
            }
        },

        async ping() {
            await cloudinary.api.ping();
        },
    };
}

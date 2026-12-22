import { config } from '../../config.js';
import { createCloudinaryStorage } from './cloudinary.js';
import { createMemoryStorage } from './memory.js';

export function createStorage() {
    if (config.STORAGE_DRIVER === 'memory') return createMemoryStorage();
    return createCloudinaryStorage({
        cloudName: config.CLOUDINARY_CLOUD_NAME,
        apiKey: config.CLOUDINARY_API_KEY,
        apiSecret: config.CLOUDINARY_API_SECRET,
    });
}

import { createClient } from 'redis';
import { logger } from './logger.js';

// Returns null when REDIS_URL is not set; rate limits then use in-process memory.
export async function connectRedis(url) {
    if (!url) {
        logger.warn('REDIS_URL not set: rate limits are per process (fine for a single instance only)');
        return null;
    }
    const client = createClient({ url });
    client.on('error', (err) => logger.error({ err }, 'redis error'));
    await client.connect();
    return client;
}

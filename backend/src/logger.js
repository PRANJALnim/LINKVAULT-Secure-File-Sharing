import pino from 'pino';
import { config } from './config.js';

export const logger = pino({
    level: config.NODE_ENV === 'test' ? 'silent' : config.LOG_LEVEL,
    // Never write credentials to the logs.
    redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-delete-token"]', 'res.headers["set-cookie"]'],
});

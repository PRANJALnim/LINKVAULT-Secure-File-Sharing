import pg from 'pg';
import { config } from './config.js';
import { logger } from './logger.js';

export function createPool(overrides = {}) {
    const pool = new pg.Pool({
        ...(config.DATABASE_URL
            ? { connectionString: config.DATABASE_URL }
            : {
                host: config.DB_HOST,
                port: config.DB_PORT,
                database: config.DB_NAME,
                user: config.DB_USER,
                password: config.DB_PASSWORD,
            }),
        max: config.DB_POOL_MAX,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
        // A stuck query should fail instead of holding a connection forever.
        statement_timeout: 10_000,
        ...overrides,
    });

    // An idle client losing its connection is recoverable: the pool replaces it.
    // The old code exited the whole process here.
    pool.on('error', (err) => logger.error({ err }, 'idle database client error'));
    return pool;
}

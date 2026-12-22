import { config } from './config.js';
import { logger } from './logger.js';
import { createPool } from './db.js';
import { connectRedis } from './redis.js';
import { createStorage } from './services/storage/index.js';
import { createMailer } from './services/mailer.js';
import { createMetrics } from './metrics.js';
import { createApp } from './app.js';

const SHUTDOWN_TIMEOUT_MS = 15_000;

const pool = createPool();
const redis = await connectRedis(config.REDIS_URL);
const state = { shuttingDown: false };
const app = createApp({
    pool,
    redis,
    state,
    storage: createStorage(),
    mailer: createMailer(),
    metrics: createMetrics(),
});

const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT, env: config.NODE_ENV }, 'LinkVault API listening');
});

// Graceful shutdown: on SIGTERM (sent by Docker during a deploy), stop accepting new
// connections, let requests already running finish, then close the database and
// Redis connections. Without this, a deploy cuts off uploads in progress.
async function shutdown(signal) {
    if (state.shuttingDown) return;
    state.shuttingDown = true;
    logger.info({ signal }, 'shutting down');

    const force = setTimeout(() => {
        logger.error('shutdown timed out; forcing exit');
        process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    force.unref();

    server.close(async () => {
        await pool.end().catch(() => {});
        await redis?.quit().catch(() => {});
        logger.info('shutdown complete');
        process.exit(0);
    });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

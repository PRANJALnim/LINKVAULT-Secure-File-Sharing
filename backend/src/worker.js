// The cleanup worker: a separate process from the API.
// If cleanup ran inside the API, every API replica would run it, and its
// database and storage work would compete with user requests.
import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import client from 'prom-client';
import { config } from './config.js';
import { logger } from './logger.js';
import { createPool } from './db.js';
import { createStorage } from './services/storage/index.js';
import { runCleanup } from './jobs/cleanup.js';

const pool = createPool({ max: 3 });
const storage = createStorage();
const settings = {
    batchSize: config.CLEANUP_BATCH_SIZE,
    maxAttempts: config.CLEANUP_MAX_ATTEMPTS,
    fileGraceSeconds: config.SIGNED_URL_TTL_SECONDS,
};

const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry, prefix: 'linkvault_worker_' });
const counter = (name, help) => new client.Counter({ name: `linkvault_worker_${name}`, help, registers: [registry] });
const gauge = (name, help) => new client.Gauge({ name: `linkvault_worker_${name}`, help, registers: [registry] });
const m = {
    expired: counter('links_expired_total', 'Links marked expired'),
    filesDeleted: counter('files_deleted_total', 'Files removed from storage'),
    failures: counter('file_delete_failures_total', 'Failed file deletions (retried later)'),
    pending: gauge('file_deletes_pending', 'Files waiting to be deleted'),
    stuck: gauge('file_deletes_stuck', 'Files that failed every retry and need a person to look'),
    lastSuccess: gauge('last_success_timestamp_seconds', 'When the last cleanup run finished'),
};

const metricsServer = http.createServer(async (req, res) => {
    if (req.url === '/metrics') {
        res.setHeader('Content-Type', registry.contentType);
        return res.end(await registry.metrics());
    }
    res.statusCode = req.url === '/health' ? 200 : 404;
    res.end();
}).listen(config.WORKER_METRICS_PORT);

let stopping = false;
const stop = () => { stopping = true; };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

logger.info({ intervalSeconds: config.CLEANUP_INTERVAL_SECONDS }, 'cleanup worker started');
while (!stopping) {
    try {
        const r = await runCleanup({ pool, storage, settings, logger, stats: true });
        m.expired.inc(r.expired);
        m.filesDeleted.inc(r.filesDeleted);
        m.failures.inc(r.fileDeleteFailures);
        m.pending.set(r.pending);
        m.stuck.set(r.stuck);
        m.lastSuccess.setToCurrentTime();
        if (r.expired || r.textsPurged || r.filesDeleted || r.fileDeleteFailures) logger.info(r, 'cleanup run');
    } catch (err) {
        logger.error({ err }, 'cleanup run failed');
    }
    // Wait for the next run, but wake up right away on shutdown.
    for (let waited = 0; waited < config.CLEANUP_INTERVAL_SECONDS && !stopping; waited++) await sleep(1000);
}

metricsServer.close();
await pool.end();
logger.info('cleanup worker stopped');

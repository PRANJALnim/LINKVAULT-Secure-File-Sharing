import express from 'express';

// /health/live  - the process is up. Used to decide whether to restart the container.
// /health/ready - it can serve traffic right now (database and Redis reachable, not shutting down).
export function healthRouter({ pool, redis, state }) {
    const router = express.Router();

    router.get('/live', (req, res) => res.json({ status: 'ok' }));

    router.get('/ready', async (req, res) => {
        const checks = {};
        try {
            await pool.query('SELECT 1');
            checks.database = 'ok';
        } catch {
            checks.database = 'unavailable';
        }
        if (redis) checks.redis = redis.isReady ? 'ok' : 'unavailable';
        if (state.shuttingDown) checks.shutdown = 'in progress';

        const ready = Object.values(checks).every((v) => v === 'ok');
        res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not ready', checks });
    });

    return router;
}

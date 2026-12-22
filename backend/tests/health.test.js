import request from 'supertest';
import { buildApp, pool } from './helpers.js';

afterAll(() => pool.end());

test('liveness and readiness', async () => {
    const { app } = buildApp();
    expect((await request(app).get('/health/live')).status).toBe(200);
    const ready = await request(app).get('/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.checks.database).toBe('ok');
});

test('metrics are exposed in Prometheus format', async () => {
    const { app } = buildApp();
    await request(app).get('/health/live');
    const res = await request(app).get('/metrics');
    expect(res.text).toContain('linkvault_http_request_duration_seconds');
});

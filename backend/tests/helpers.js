import request from 'supertest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';
import { createMemoryStorage } from '../src/services/storage/memory.js';
import { createMetrics } from '../src/metrics.js';

export const pool = createPool({ max: 20 });

// A fresh app per test: fresh in-memory storage, outbox and rate-limit counters.
export function buildApp() {
    const storage = createMemoryStorage();
    const outbox = [];
    const mailer = { send: async (msg) => { outbox.push(msg); } };
    const app = createApp({ pool, storage, mailer, metrics: createMetrics() });
    return { app, storage, outbox, api: () => request(app) };
}

export async function resetDb() {
    await pool.query('TRUNCATE links, users RESTART IDENTITY CASCADE');
}

export async function uploadText(app, fields = {}, agent = request(app)) {
    const req = agent.post('/api/upload').field('type', 'text').field('content', fields.content ?? 'hello world');
    for (const [k, v] of Object.entries(fields)) if (k !== 'content') req.field(k, String(v));
    const res = await req;
    if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
}

export async function registerUser(app, email = 'user@example.com', password = 'correct-horse') {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send({ email, password });
    if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
    return agent;
}

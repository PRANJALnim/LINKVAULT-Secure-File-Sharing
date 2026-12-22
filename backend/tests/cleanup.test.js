import request from 'supertest';
import { buildApp, pool, resetDb, uploadText } from './helpers.js';
import { runCleanup } from '../src/jobs/cleanup.js';

const logger = { warn() {}, info() {}, error() {} };
const settings = { batchSize: 2, maxAttempts: 3, fileGraceSeconds: 0 };

let ctx;
beforeEach(async () => {
    await resetDb();
    ctx = buildApp();
});
afterAll(() => pool.end());

async function uploadFile(app) {
    const res = await request(app).post('/api/upload').field('type', 'file').attach('file', Buffer.from('data'), 'f.txt');
    return res.body.uniqueId;
}
const expire = (id) => pool.query("UPDATE links SET expires_at = now() - interval '1 second' WHERE unique_id = $1", [id]);

test('expires links in batches, wipes their text and deletes their files', async () => {
    const texts = [];
    for (let i = 0; i < 5; i++) texts.push((await uploadText(ctx.app)).uniqueId);
    const fileId = await uploadFile(ctx.app);
    const keep = (await uploadText(ctx.app)).uniqueId;
    for (const id of [...texts, fileId]) await expire(id);

    const r = await runCleanup({ pool, storage: ctx.storage, settings, logger });
    expect(r.expired).toBe(6); // more than one batch of 2
    expect(r.filesDeleted).toBe(1);
    expect(ctx.storage.files.size).toBe(0);

    const { rows } = await pool.query('SELECT unique_id, deleted_at, content FROM links ORDER BY id');
    for (const row of rows) {
        if (row.unique_id === keep) {
            expect(row.deleted_at).toBeNull();
            expect(row.content).toBe('hello world');
        } else {
            expect(row.deleted_at).not.toBeNull();
            expect(row.content).toBeNull();
        }
    }
});

test('a file stays available during the signed-URL grace period', async () => {
    const id = await uploadFile(ctx.app);
    await expire(id);
    const r = await runCleanup({ pool, storage: ctx.storage, settings: { ...settings, fileGraceSeconds: 300 }, logger });
    expect(r.expired).toBe(1);
    expect(r.filesDeleted).toBe(0);
    expect(ctx.storage.files.size).toBe(1);
});

test('a failed file delete is retried on the next run, and gives up after the max attempts', async () => {
    const id = await uploadFile(ctx.app);
    await expire(id);

    ctx.storage.failDeletes = true;
    for (let i = 0; i < 5; i++) await runCleanup({ pool, storage: ctx.storage, settings, logger });
    let { rows } = await pool.query('SELECT file_delete_attempts, file_delete_error, file_deleted_at FROM links');
    expect(rows[0]).toMatchObject({ file_delete_attempts: 3, file_delete_error: 'simulated storage outage', file_deleted_at: null });

    const stats = await runCleanup({ pool, storage: ctx.storage, settings, logger, stats: true });
    expect(stats.stuck).toBe(1);

    // After an operator resets the counter and storage is back, it succeeds.
    ctx.storage.failDeletes = false;
    await pool.query('UPDATE links SET file_delete_attempts = 0');
    const r = await runCleanup({ pool, storage: ctx.storage, settings, logger });
    expect(r.filesDeleted).toBe(1);
    ({ rows } = await pool.query('SELECT file_deleted_at, file_delete_error FROM links'));
    expect(rows[0].file_deleted_at).not.toBeNull();
    expect(rows[0].file_delete_error).toBeNull();
});

test('a used-up one-time file link is cleaned up too', async () => {
    const res = await request(ctx.app).post('/api/upload').field('type', 'file').field('isOneTime', 'true')
        .attach('file', Buffer.from('once'), 'once.txt');
    await request(ctx.app).post(`/api/content/${res.body.uniqueId}/open`);
    const r = await runCleanup({ pool, storage: ctx.storage, settings, logger });
    expect(r.filesDeleted).toBe(1);
});

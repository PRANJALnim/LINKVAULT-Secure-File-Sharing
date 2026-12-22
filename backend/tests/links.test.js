import request from 'supertest';
import { buildApp, pool, resetDb, uploadText, registerUser } from './helpers.js';

let ctx;
beforeEach(async () => {
    await resetDb();
    ctx = buildApp();
});
afterAll(() => pool.end());

const open = (app, id, body = {}, ip = '203.0.113.1') =>
    request(app).post(`/api/content/${id}/open`).set('X-Forwarded-For', ip).send(body);
// Simulates many different people (different IPs) opening the same link at once.
const openFromManyUsers = (app, id, n) =>
    Promise.all(Array.from({ length: n }, (_, i) => open(app, id, {}, `198.51.100.${i + 1}`)));

describe('opening links', () => {
    test('a text link returns its content and is never cached', async () => {
        const { uniqueId, url } = await uploadText(ctx.app, { content: 'secret note' });
        expect(url).toBe(`http://localhost:5173/view/${uniqueId}`);

        const res = await open(ctx.app, uniqueId);
        expect(res.status).toBe(200);
        expect(res.body.content).toBe('secret note');
        expect(res.headers['cache-control']).toBe('no-store');
    });

    test('a one-time link works exactly once', async () => {
        const { uniqueId } = await uploadText(ctx.app, { isOneTime: true });
        expect((await open(ctx.app, uniqueId)).status).toBe(200);
        expect((await open(ctx.app, uniqueId)).status).toBe(404);
    });

    test('50 simultaneous opens of a one-time link: exactly one succeeds', async () => {
        const { uniqueId } = await uploadText(ctx.app, { isOneTime: true });
        const results = await openFromManyUsers(ctx.app, uniqueId, 50);
        const ok = results.filter((r) => r.status === 200);
        expect(ok).toHaveLength(1);
        results.filter((r) => r.status !== 200).forEach((r) => expect([404, 410]).toContain(r.status));
    });

    test('30 simultaneous opens of a 3-view link: exactly three succeed', async () => {
        const { uniqueId } = await uploadText(ctx.app, { maxViews: 3 });
        const results = await openFromManyUsers(ctx.app, uniqueId, 30);
        expect(results.filter((r) => r.status === 200)).toHaveLength(3);
        const { rows } = await pool.query('SELECT view_count FROM links WHERE unique_id = $1', [uniqueId]);
        expect(rows[0].view_count).toBe(3);
    });

    test('password-protected link: password goes in the body, wrong guesses use no views', async () => {
        const { uniqueId } = await uploadText(ctx.app, { password: 'hunter22', maxViews: 1 });

        const none = await open(ctx.app, uniqueId);
        expect(none.status).toBe(401);
        expect(none.body.requiresPassword).toBe(true);

        expect((await open(ctx.app, uniqueId, { password: 'wrong' })).status).toBe(401);

        const ok = await open(ctx.app, uniqueId, { password: 'hunter22' });
        expect(ok.status).toBe(200);
        expect(ok.body.content).toBe('hello world');
    });

    test('an expired link returns 410 even before the worker has cleaned it up', async () => {
        const { uniqueId } = await uploadText(ctx.app);
        await pool.query("UPDATE links SET expires_at = now() - interval '1 second' WHERE unique_id = $1", [uniqueId]);
        const res = await open(ctx.app, uniqueId);
        expect(res.status).toBe(410);
    });

    test('unknown or malformed IDs return 404', async () => {
        expect((await open(ctx.app, 'abcdefghij')).status).toBe(404);
        expect((await open(ctx.app, 'x')).status).toBe(404);
    });

    test('repeated opens are rate limited', async () => {
        const { uniqueId } = await uploadText(ctx.app);
        let last;
        for (let i = 0; i < 31; i++) last = await open(ctx.app, uniqueId);
        expect(last.status).toBe(429);
    });
});

describe('uploads', () => {
    test('a file is streamed to storage and downloaded through a short-lived signed URL', async () => {
        const data = Buffer.from('%PDF-1.4 pretend pdf');
        const up = await request(ctx.app).post('/api/upload')
            .field('type', 'file').field('maxViews', '2')
            .attach('file', data, { filename: 'report final.pdf', contentType: 'application/pdf' });
        expect(up.status).toBe(201);
        expect(up.body.deleteToken).toEqual(expect.any(String));

        const stored = [...ctx.storage.files.entries()];
        expect(stored).toHaveLength(1);
        expect(stored[0][0]).toBe(`linkvault/${up.body.uniqueId}/report_final.pdf`);
        expect(stored[0][1].equals(data)).toBe(true);

        const res = await open(ctx.app, up.body.uniqueId);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ type: 'file', fileName: 'report final.pdf', fileSize: data.length, remainingViews: 1 });
        expect(res.body.downloadUrl).toMatch(/^memory:\/\/.+\?expires=\d+$/);
        expect(res.body.fileUrl).toBeUndefined();
    });

    test('a file over the size limit is rejected and not left in storage', async () => {
        const big = Buffer.alloc(1024 * 1024 + 10, 1);
        const res = await request(ctx.app).post('/api/upload')
            .field('type', 'file').attach('file', big, 'big.bin');
        expect(res.status).toBe(413);
        expect(ctx.storage.files.size).toBe(0);
        const { rows } = await pool.query('SELECT count(*)::int AS n FROM links');
        expect(rows[0].n).toBe(0);
    });

    test('invalid fields after a file are rejected and the file is removed', async () => {
        const res = await request(ctx.app).post('/api/upload')
            .attach('file', Buffer.from('x'), 'a.txt')
            .field('type', 'file').field('maxViews', '-3');
        expect(res.status).toBe(400);
        expect(ctx.storage.files.size).toBe(0);
    });

    test('text upload needs content; expiry must be in the future and within 30 days', async () => {
        const noContent = await request(ctx.app).post('/api/upload').field('type', 'text');
        expect(noContent.status).toBe(400);

        const past = await request(ctx.app).post('/api/upload').field('type', 'text').field('content', 'x')
            .field('expiresAt', new Date(Date.now() - 1000).toISOString());
        expect(past.status).toBe(400);

        const tooFar = await request(ctx.app).post('/api/upload').field('type', 'text').field('content', 'x')
            .field('expiresAt', new Date(Date.now() + 31 * 86_400_000).toISOString());
        expect(tooFar.status).toBe(400);
    });

    test('text can also be uploaded as JSON', async () => {
        const res = await request(ctx.app).post('/api/upload').send({ type: 'text', content: 'from curl' });
        expect(res.status).toBe(201);
        expect((await open(ctx.app, res.body.uniqueId)).body.content).toBe('from curl');
    });
});

describe('deleting links', () => {
    test('an anonymous link can be deleted only with its delete token', async () => {
        const { uniqueId, deleteToken } = await uploadText(ctx.app);

        expect((await request(ctx.app).delete(`/api/delete/${uniqueId}`)).status).toBe(403);
        expect((await request(ctx.app).delete(`/api/delete/${uniqueId}`).set('X-Delete-Token', 'wrong')).status).toBe(403);

        const ok = await request(ctx.app).delete(`/api/delete/${uniqueId}`).set('X-Delete-Token', deleteToken);
        expect(ok.status).toBe(200);
        expect((await open(ctx.app, uniqueId)).status).toBe(404);
    });

    test('the owner can delete; another user cannot', async () => {
        const owner = await registerUser(ctx.app, 'owner@example.com');
        const { uniqueId } = await uploadText(ctx.app, {}, owner);

        const other = await registerUser(ctx.app, 'other@example.com');
        expect((await other.delete(`/api/delete/${uniqueId}`)).status).toBe(403);
        expect((await owner.delete(`/api/delete/${uniqueId}`)).status).toBe(200);
    });
});

describe('my links', () => {
    test('paginates with a cursor, without repeats or gaps, and sends only a preview', async () => {
        const agent = await registerUser(ctx.app);
        for (let i = 0; i < 25; i++) await uploadText(ctx.app, { content: `${i}-`.padEnd(500, 'x') }, agent);

        const seen = [];
        let cursor = null;
        const pageSizes = [];
        do {
            const res = await agent.get('/api/my-links').query({ limit: 10, ...(cursor && { cursor }) });
            expect(res.status).toBe(200);
            pageSizes.push(res.body.links.length);
            res.body.links.forEach((l) => {
                expect(l.contentPreview.length).toBe(200);
                expect(l).not.toHaveProperty('content');
                seen.push(l.uniqueId);
            });
            cursor = res.body.nextCursor;
        } while (cursor);

        expect(pageSizes).toEqual([10, 10, 5]);
        expect(new Set(seen).size).toBe(25);
    });

    test('requires sign-in and rejects a tampered cursor', async () => {
        expect((await request(ctx.app).get('/api/my-links')).status).toBe(401);
        const agent = await registerUser(ctx.app);
        expect((await agent.get('/api/my-links').query({ cursor: 'not-a-cursor' })).status).toBe(400);
    });
});

import request from 'supertest';
import { buildApp, pool, resetDb, registerUser } from './helpers.js';

let ctx;
beforeEach(async () => {
    await resetDb();
    ctx = buildApp();
});
afterAll(() => pool.end());

test('register, then the session cookie identifies the user', async () => {
    const agent = await registerUser(ctx.app, 'Me@Example.com');
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('me@example.com');
});

test('duplicate email is rejected; short passwords are rejected', async () => {
    await registerUser(ctx.app, 'a@example.com');
    expect((await request(ctx.app).post('/api/auth/register').send({ email: 'a@example.com', password: 'long-enough' })).status).toBe(409);
    expect((await request(ctx.app).post('/api/auth/register').send({ email: 'b@example.com', password: 'short' })).status).toBe(400);
});

test('login gives the same error for an unknown email and a wrong password', async () => {
    await registerUser(ctx.app, 'a@example.com', 'right-password');
    const unknown = await request(ctx.app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'x' });
    const wrong = await request(ctx.app).post('/api/auth/login').send({ email: 'a@example.com', password: 'wrong-password' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);

    const ok = await request(ctx.app).post('/api/auth/login').send({ email: 'a@example.com', password: 'right-password' });
    expect(ok.status).toBe(200);
    expect(ok.headers['set-cookie'][0]).toMatch(/HttpOnly/);
});

test('password reset: token only goes by email, works once, and the old password stops working', async () => {
    await registerUser(ctx.app, 'a@example.com', 'old-password');

    const forgot = await request(ctx.app).post('/api/auth/forgot-password').send({ email: 'a@example.com' });
    expect(forgot.status).toBe(200);
    expect(JSON.stringify(forgot.body)).not.toMatch(/token|reset-password\//i);

    // The response for an unknown email is identical.
    const unknown = await request(ctx.app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });
    expect(unknown.body).toEqual(forgot.body);
    expect(ctx.outbox).toHaveLength(1);

    const token = ctx.outbox[0].text.match(/reset-password\/([\w-]+)/)[1];
    const { rows } = await pool.query('SELECT reset_token_hash FROM users');
    expect(rows[0].reset_token_hash).not.toContain(token); // only the hash is stored

    const reset = await request(ctx.app).post('/api/auth/reset-password').send({ token, newPassword: 'new-password' });
    expect(reset.status).toBe(200);
    const reuse = await request(ctx.app).post('/api/auth/reset-password').send({ token, newPassword: 'another-one' });
    expect(reuse.status).toBe(400);

    expect((await request(ctx.app).post('/api/auth/login').send({ email: 'a@example.com', password: 'old-password' })).status).toBe(401);
    expect((await request(ctx.app).post('/api/auth/login').send({ email: 'a@example.com', password: 'new-password' })).status).toBe(200);
});

test('an expired reset token is rejected', async () => {
    await registerUser(ctx.app, 'a@example.com');
    await request(ctx.app).post('/api/auth/forgot-password').send({ email: 'a@example.com' });
    const token = ctx.outbox[0].text.match(/reset-password\/([\w-]+)/)[1];
    await pool.query("UPDATE users SET reset_token_expires = now() - interval '1 minute'");
    const res = await request(ctx.app).post('/api/auth/reset-password').send({ token, newPassword: 'new-password' });
    expect(res.status).toBe(400);
});

test('login attempts are rate limited', async () => {
    let last;
    for (let i = 0; i < 21; i++) {
        last = await request(ctx.app).post('/api/auth/login').send({ email: 'a@example.com', password: 'guess' });
    }
    expect(last.status).toBe(429);
});

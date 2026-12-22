import express from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { randomToken, hashToken } from '../lib/tokens.js';
import { issueSession, clearSession, requireAuth } from '../middleware/auth.js';

export const BCRYPT_ROUNDS = 10;
const RESET_TOKEN_TTL_MINUTES = 15;

// bcrypt only uses the first 72 bytes of a password, so longer ones are rejected
// instead of being silently cut.
export const passwordSchema = z.string().min(8, 'Password must be at least 8 characters')
    .refine((p) => Buffer.byteLength(p) <= 72, 'Password must be at most 72 bytes');
const emailSchema = z.email('Invalid email format').max(255).transform((e) => e.toLowerCase());

const credentials = z.object({ email: emailSchema, password: z.string().min(1, 'Password is required') });

export function parse(schema, body) {
    const result = schema.safeParse(body ?? {});
    if (!result.success) throw new HttpError(400, result.error.issues[0].message);
    return result.data;
}

// Used so a login for an unknown email takes as long as a wrong password.
// Otherwise response time would reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export function authRouter({ pool, mailer, limiter }) {
    const router = express.Router();
    const authLimiter = limiter('auth', {
        windowMs: 15 * 60 * 1000,
        limit: config.RATE_LIMIT_AUTH_PER_15MIN,
        message: 'Too many attempts. Please try again in a few minutes.',
    });

    router.post('/register', authLimiter, async (req, res) => {
        const { email, password } = parse(z.object({ email: emailSchema, password: passwordSchema }), req.body);
        const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
        let user;
        try {
            const { rows } = await pool.query(
                'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
                [email, passwordHash],
            );
            user = rows[0];
        } catch (err) {
            // Rely on the UNIQUE constraint instead of check-then-insert, which can race.
            if (err.code === '23505') throw new HttpError(409, 'Email already registered');
            throw err;
        }
        issueSession(res, user.id);
        res.status(201).json({ user: { id: user.id, email: user.email, createdAt: user.created_at } });
    });

    router.post('/login', authLimiter, async (req, res) => {
        const { email, password } = parse(credentials, req.body);
        const { rows } = await pool.query(
            'SELECT id, email, password_hash, created_at FROM users WHERE email = $1',
            [email],
        );
        const user = rows[0];
        const valid = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
        // One message for both cases, so the response doesn't reveal whether an email is registered.
        if (!user || !valid) throw new HttpError(401, 'Invalid email or password');

        issueSession(res, user.id);
        res.json({ user: { id: user.id, email: user.email, createdAt: user.created_at } });
    });

    router.post('/logout', (req, res) => {
        clearSession(res);
        res.json({ message: 'Logged out successfully' });
    });

    router.get('/me', requireAuth, async (req, res) => {
        const { rows } = await pool.query('SELECT id, email, created_at FROM users WHERE id = $1', [req.userId]);
        if (!rows[0]) throw new HttpError(404, 'User not found');
        res.json({ user: rows[0] });
    });

    router.post('/forgot-password', authLimiter, async (req, res) => {
        const { email } = parse(z.object({ email: emailSchema }), req.body);
        const token = randomToken();
        const { rows } = await pool.query(
            `UPDATE users
             SET reset_token_hash = $1, reset_token_expires = now() + make_interval(mins => $2)
             WHERE email = $3
             RETURNING id`,
            [hashToken(token), RESET_TOKEN_TTL_MINUTES, email],
        );

        if (rows[0]) {
            const link = `${config.FRONTEND_URL}/reset-password/${token}`;
            try {
                await mailer.send({
                    to: email,
                    subject: 'Reset your LinkVault password',
                    text: `Someone asked to reset the password for this account.\n\n` +
                        `Open this link within ${RESET_TOKEN_TTL_MINUTES} minutes to choose a new password:\n${link}\n\n` +
                        `If it wasn't you, ignore this email.`,
                });
            } catch (err) {
                req.log.error({ err }, 'failed to send password reset email');
            }
        }
        // Same answer either way: the response must not reveal whether the email exists,
        // and must never contain the token itself.
        res.json({ message: 'If an account exists for that email, a reset link has been sent.' });
    });

    router.post('/reset-password', authLimiter, async (req, res) => {
        const { token, newPassword } = parse(
            z.object({ token: z.string().min(1, 'Token is required'), newPassword: passwordSchema }),
            req.body,
        );
        const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
        // One statement checks the token and uses it up, so the same token
        // cannot be used twice, even by two requests at the same moment.
        const { rows } = await pool.query(
            `UPDATE users
             SET password_hash = $1, reset_token_hash = NULL, reset_token_expires = NULL
             WHERE reset_token_hash = $2 AND reset_token_expires > now()
             RETURNING id`,
            [passwordHash, hashToken(token)],
        );
        if (!rows[0]) throw new HttpError(400, 'Invalid or expired reset token');
        res.json({ message: 'Password reset successful' });
    });

    return router;
}

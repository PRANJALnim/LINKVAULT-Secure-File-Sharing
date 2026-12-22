import express from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { HttpError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { parse, passwordSchema, BCRYPT_ROUNDS } from './auth.js';

export function profileRouter({ pool }) {
    const router = express.Router();
    router.use(requireAuth);

    router.get('/', async (req, res) => {
        const { rows } = await pool.query('SELECT id, email, created_at FROM users WHERE id = $1', [req.userId]);
        if (!rows[0]) throw new HttpError(404, 'User not found');
        res.json(rows[0]);
    });

    router.put('/email', async (req, res) => {
        const { email } = parse(z.object({ email: z.email('Invalid email format').max(255) }), req.body);
        try {
            await pool.query('UPDATE users SET email = $1 WHERE id = $2', [email.toLowerCase(), req.userId]);
        } catch (err) {
            if (err.code === '23505') throw new HttpError(409, 'Email already in use');
            throw err;
        }
        res.json({ message: 'Email updated successfully' });
    });

    router.put('/password', async (req, res) => {
        const { currentPassword, newPassword } = parse(
            z.object({ currentPassword: z.string().min(1, 'Current password is required'), newPassword: passwordSchema }),
            req.body,
        );
        const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.userId]);
        if (!rows[0]) throw new HttpError(404, 'User not found');
        if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
            throw new HttpError(401, 'Current password is incorrect');
        }
        const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
        await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, req.userId]);
        res.json({ message: 'Password changed successfully' });
    });

    return router;
}

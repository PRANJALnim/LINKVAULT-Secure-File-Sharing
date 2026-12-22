import express from 'express';
import bcrypt from 'bcrypt';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { randomToken, hashToken, tokenMatches } from '../lib/tokens.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { parseMultipart } from '../services/uploadParser.js';
import { BCRYPT_ROUNDS } from './auth.js';

const LINK_ID = /^[A-Za-z0-9_-]{10}$/;

const uploadFields = z.object({
    type: z.enum(['text', 'file'], { error: 'Invalid type. Must be either "text" or "file"' }),
    content: z.string().optional(),
    password: z.string().max(72, 'Link password must be at most 72 characters').optional(),
    expiresAt: z.coerce.date({ error: 'Invalid expiry date format' }).optional(),
    maxViews: z.coerce.number().int().positive('Max views must be a positive number').max(1_000_000).optional(),
    isOneTime: z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]).optional(),
    linkName: z.string().max(255).optional(),
});

function validateUpload(raw, file) {
    // Form fields arrive as strings; treat empty ones as "not given".
    const cleaned = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    const result = uploadFields.safeParse(cleaned);
    if (!result.success) throw new HttpError(400, result.error.issues[0].message);
    const f = result.data;

    if (f.type === 'text') {
        if (!f.content) throw new HttpError(400, 'Content is required for text uploads');
        if (f.content.length > config.MAX_TEXT_LENGTH) {
            throw new HttpError(413, `Text exceeds the maximum of ${config.MAX_TEXT_LENGTH} characters`);
        }
    }
    if (f.type === 'file' && !file) throw new HttpError(400, 'File is required for file uploads');

    const now = Date.now();
    if (f.expiresAt) {
        if (f.expiresAt.getTime() <= now) throw new HttpError(400, 'Expiry date must be in the future');
        if (f.expiresAt.getTime() > now + config.MAX_EXPIRY_DAYS * 86_400_000) {
            throw new HttpError(400, `Expiry can be at most ${config.MAX_EXPIRY_DAYS} days ahead`);
        }
    }
    return {
        ...f,
        expiresAt: f.expiresAt ?? new Date(now + config.DEFAULT_EXPIRY_MINUTES * 60_000),
        // A one-time link is a link with one allowed view: one rule enforces both.
        maxViews: f.isOneTime ? 1 : (f.maxViews ?? null),
        isOneTime: Boolean(f.isOneTime),
    };
}

// Keeps the original name readable in storage while removing anything unsafe.
function storageName(originalName) {
    return originalName.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(-100) || 'file';
}

export function linksRouter({ pool, storage, limiter, metrics }) {
    const router = express.Router();

    const uploadLimiter = limiter('upload', {
        windowMs: 60 * 60 * 1000, limit: config.RATE_LIMIT_UPLOADS_PER_HOUR, message: 'Upload limit reached. Please try again later.',
    });
    // Mainly stops someone guessing a link's password in a loop.
    const openLimiter = limiter('open', {
        windowMs: 60 * 1000, limit: config.RATE_LIMIT_OPENS_PER_MINUTE, message: 'Too many requests. Please slow down.',
    });

    // ---------- Upload ----------
    router.post('/upload', uploadLimiter, optionalAuth, async (req, res) => {
        let uniqueId = nanoid(10);
        let fields;
        let file = null;

        if (req.is('application/json')) {
            fields = req.body ?? {}; // text uploads from API clients
        } else {
            try {
                ({ fields, file } = await parseMultipart(req, {
                    maxFileSize: config.MAX_FILE_SIZE,
                    maxFieldSize: config.MAX_TEXT_LENGTH * 4, // characters can be up to 4 bytes in UTF-8
                    onFile: (stream, meta) => storage.upload(stream, {
                        publicId: `${config.CLOUDINARY_FOLDER}/${uniqueId}/${storageName(meta.originalName)}`,
                    }),
                }));
            } catch (err) {
                if (err.file) await removeQuietly(err.file);
                throw err;
            }
        }

        let input;
        try {
            if (file?.truncated) {
                throw new HttpError(413, `File too large. Maximum size is ${Math.round(config.MAX_FILE_SIZE / 1024 / 1024)}MB`);
            }
            input = validateUpload(fields, file);
            if (input.type === 'text' && file) {
                await removeQuietly(file);
                file = null;
            }
        } catch (err) {
            // The file was already streamed to storage; don't leave it there.
            if (file) await removeQuietly(file);
            throw err;
        }

        const passwordHash = input.password ? await bcrypt.hash(input.password, BCRYPT_ROUNDS) : null;
        const deleteToken = randomToken();

        let row;
        for (let attempt = 0; !row; attempt++) {
            try {
                const { rows } = await pool.query(
                    `INSERT INTO links (
                        unique_id, type, content, file_public_id, file_delivery_type, file_name, file_size, file_type,
                        password_hash, expires_at, max_views, is_one_time, user_id, link_name, delete_token_hash
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
                    RETURNING unique_id, expires_at`,
                    [
                        uniqueId, input.type, input.type === 'text' ? input.content : null,
                        file?.publicId ?? null, file ? storage.deliveryType : null,
                        file?.originalName ?? null, file?.size ?? null, file?.mimeType ?? null,
                        passwordHash, input.expiresAt, input.maxViews, input.isOneTime,
                        req.userId ?? null, input.linkName ?? null, hashToken(deleteToken),
                    ],
                );
                row = rows[0];
            } catch (err) {
                // A 10-character ID collision is astronomically rare, but retry rather than fail.
                if (err.code === '23505' && err.constraint === 'links_unique_id_key' && attempt < 3) {
                    uniqueId = nanoid(10);
                    continue;
                }
                if (file) await removeQuietly(file);
                throw err;
            }
        }

        res.status(201).json({
            success: true,
            uniqueId: row.unique_id,
            url: `${config.FRONTEND_URL}/view/${row.unique_id}`,
            expiresAt: row.expires_at,
            // Shown once. Whoever has it can delete the link, even without an account.
            deleteToken,
        });

        async function removeQuietly(f) {
            try {
                await storage.delete(f.publicId, { deliveryType: storage.deliveryType });
            } catch (err) {
                req.log.error({ err, publicId: f.publicId }, 'could not remove file after a failed upload');
            }
        }
    });

    // ---------- Open (view or download) ----------
    // POST, not GET: opening a link changes state (it uses up a view), and the
    // password goes in the body instead of the URL, where it would end up in
    // server logs and browser history.
    router.post('/content/:id/open', openLimiter, async (req, res) => {
        const { id } = req.params;
        if (!LINK_ID.test(id)) throw new HttpError(404, 'Content not found or has been deleted');

        const { rows } = await pool.query(
            `SELECT password_hash, expires_at, max_views, view_count
             FROM links WHERE unique_id = $1 AND deleted_at IS NULL`,
            [id],
        );
        const link = rows[0];
        if (!link) throw new HttpError(404, 'Content not found or has been deleted');
        if (link.expires_at <= new Date()) throw new HttpError(410, 'This link has expired');
        if (link.max_views !== null && link.view_count >= link.max_views) {
            throw new HttpError(410, 'This link has reached its maximum view count');
        }

        if (link.password_hash) {
            const password = typeof req.body?.password === 'string' ? req.body.password : '';
            if (!password) throw new HttpError(401, 'Password required', { requiresPassword: true });
            if (!(await bcrypt.compare(password, link.password_hash))) {
                throw new HttpError(401, 'Incorrect password', { requiresPassword: true });
            }
        }

        // The checks above give friendly error messages, but they are not what keeps
        // the limit safe: two requests can both pass them at the same moment.
        // This UPDATE re-checks everything in its WHERE clause, and Postgres locks the
        // row while it runs, so the number of successful opens can never go over
        // max_views. The view that uses up the limit also marks the link deleted.
        const opened = await pool.query(
            `UPDATE links
             SET view_count = view_count + 1,
                 download_count = download_count + (type = 'file')::int,
                 deleted_at = CASE WHEN max_views IS NOT NULL AND view_count + 1 >= max_views
                                   THEN now() ELSE deleted_at END
             WHERE unique_id = $1
               AND deleted_at IS NULL
               AND expires_at > now()
               AND (max_views IS NULL OR view_count < max_views)
             RETURNING type, content, file_public_id, file_delivery_type, file_name, file_size, file_type,
                       expires_at, max_views, view_count, download_count, is_one_time, link_name`,
            [id],
        );
        const l = opened.rows[0];
        if (!l) throw new HttpError(410, 'This link is no longer available');

        metrics.linksOpened.inc({ type: l.type });
        const body = {
            type: l.type,
            expiresAt: l.expires_at,
            viewCount: l.view_count,
            maxViews: l.max_views,
            remainingViews: l.max_views === null ? null : l.max_views - l.view_count,
            isOneTime: l.is_one_time,
            link_name: l.link_name,
        };
        if (l.type === 'text') {
            body.content = l.content;
        } else {
            body.fileName = l.file_name;
            body.fileSize = Number(l.file_size); // BIGINT comes back from pg as a string
            body.fileType = l.file_type;
            body.downloadCount = l.download_count;
            // A fresh signed URL, valid for a few minutes only. The file itself has no public URL.
            body.downloadUrl = storage.getDownloadUrl(l.file_public_id, {
                deliveryType: l.file_delivery_type,
                expiresInSeconds: config.SIGNED_URL_TTL_SECONDS,
            });
            body.downloadUrlExpiresAt = new Date(Date.now() + config.SIGNED_URL_TTL_SECONDS * 1000);
        }
        res.set('Cache-Control', 'no-store'); // never let a browser or proxy keep a copy
        res.json(body);
    });

    // ---------- Delete ----------
    // Allowed for the signed-in owner, or for anyone holding the link's delete token.
    // (v1 let anyone delete any link uploaded without an account.)
    router.delete('/delete/:id', optionalAuth, async (req, res) => {
        const { id } = req.params;
        const { rows } = await pool.query(
            'SELECT user_id, delete_token_hash FROM links WHERE unique_id = $1 AND deleted_at IS NULL',
            [id],
        );
        const link = rows[0];
        if (!link) throw new HttpError(404, 'Content not found or already deleted');

        const isOwner = req.userId != null && link.user_id === req.userId;
        const hasToken = tokenMatches(req.get('X-Delete-Token'), link.delete_token_hash?.trim());
        if (!isOwner && !hasToken) throw new HttpError(403, 'You do not have permission to delete this content');

        // Marked deleted here; the cleanup worker removes the stored file and text.
        await pool.query('UPDATE links SET deleted_at = now() WHERE unique_id = $1 AND deleted_at IS NULL', [id]);
        res.json({ success: true, message: 'Content deleted successfully' });
    });

    // ---------- My links ----------
    // Cursor pagination: "give me the next 20 older than this one". Unlike OFFSET,
    // it stays fast on later pages and doesn't skip or repeat rows when new links are added.
    router.get('/my-links', requireAuth, async (req, res) => {
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
        const cursor = decodeCursor(req.query.cursor);

        const { rows } = await pool.query(
            `SELECT id, unique_id, type, left(content, 200) AS preview, file_name, file_size, file_type,
                    expires_at, max_views, is_one_time, view_count, download_count, created_at, link_name,
                    password_hash IS NOT NULL AS has_password,
                    created_at::text AS cursor_ts -- full microsecond precision; a JS Date would round to ms
             FROM links
             WHERE user_id = $1 AND deleted_at IS NULL
               AND ($2::timestamptz IS NULL OR (created_at, id) < ($2::timestamptz, $3::int))
             ORDER BY created_at DESC, id DESC
             LIMIT $4`,
            [req.userId, cursor?.createdAt ?? null, cursor?.id ?? null, limit + 1],
        );

        const page = rows.slice(0, limit);
        const last = page[page.length - 1];
        res.json({
            links: page.map((l) => ({
                uniqueId: l.unique_id,
                type: l.type,
                contentPreview: l.preview,
                fileName: l.file_name,
                fileSize: l.file_size === null ? null : Number(l.file_size),
                fileType: l.file_type,
                expiresAt: l.expires_at,
                maxViews: l.max_views,
                isOneTime: l.is_one_time,
                hasPassword: l.has_password,
                viewCount: l.view_count,
                downloadCount: l.download_count,
                createdAt: l.created_at,
                link_name: l.link_name,
            })),
            nextCursor: rows.length > limit ? encodeCursor(last) : null,
        });
    });

    return router;
}

function encodeCursor(row) {
    return Buffer.from(JSON.stringify({ createdAt: row.cursor_ts, id: row.id })).toString('base64url');
}

function decodeCursor(value) {
    if (!value) return null;
    try {
        const c = JSON.parse(Buffer.from(String(value), 'base64url').toString());
        if (Number.isInteger(c.id) && /^\d{4}-\d{2}-\d{2} [\d:.]+[+-]\d{2}(:\d{2})?$/.test(c.createdAt)) return c;
    } catch { /* fall through */ }
    throw new HttpError(400, 'Invalid cursor');
}

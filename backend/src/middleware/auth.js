import jwt from 'jsonwebtoken';
import { config } from '../config.js';

const COOKIE_NAME = 'token';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function issueSession(res, userId) {
    const token = jwt.sign({ userId }, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES_IN });
    res.cookie(COOKIE_NAME, token, cookieOptions());
}

export function clearSession(res) {
    // Must use the same options as when the cookie was set, or the browser keeps it.
    const { maxAge, ...opts } = cookieOptions();
    res.clearCookie(COOKIE_NAME, opts);
}

function cookieOptions() {
    return {
        httpOnly: true, // not readable from JavaScript, so XSS cannot steal it
        secure: config.isProd, // HTTPS only in production
        sameSite: 'strict', // not sent on cross-site requests, which blocks CSRF
        maxAge: SEVEN_DAYS_MS,
        path: '/',
    };
}

function readUserId(req) {
    let token = req.cookies?.[COOKIE_NAME];
    const header = req.headers.authorization;
    if (!token && header?.startsWith('Bearer ')) token = header.slice(7);
    if (!token) return null;
    try {
        return jwt.verify(token, config.JWT_SECRET).userId ?? null;
    } catch {
        return null;
    }
}

export function requireAuth(req, res, next) {
    const userId = readUserId(req);
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    req.userId = userId;
    next();
}

// Signed-in users are recognised, but anonymous requests are allowed too.
export function optionalAuth(req, res, next) {
    req.userId = readUserId(req);
    next();
}

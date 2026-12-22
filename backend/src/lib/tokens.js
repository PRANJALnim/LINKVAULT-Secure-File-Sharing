import crypto from 'node:crypto';

// 32 random bytes from the OS's secure generator. (v1 used Math.random, which is predictable.)
export function randomToken() {
    return crypto.randomBytes(32).toString('base64url');
}

// Tokens are stored only as SHA-256 hashes. If the database leaks, the tokens
// in it cannot be used. A fast hash is fine here: the token is 256 random bits,
// so it cannot be guessed, unlike a user's password (which uses bcrypt).
export function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

// Compares in constant time, so response timing reveals nothing about the hash.
export function tokenMatches(token, expectedHash) {
    if (!token || !expectedHash) return false;
    const a = Buffer.from(hashToken(token), 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

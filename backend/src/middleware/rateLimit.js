import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';

// With Redis, all API replicas share one counter per client, so running more
// replicas does not multiply an attacker's attempts. Without Redis (tests, a single
// local process) each process counts on its own, which is fine for one process.
export function createLimiterFactory(redis) {
    return function limiter(name, { windowMs, limit, message }) {
        return rateLimit({
            windowMs,
            limit,
            standardHeaders: 'draft-8',
            legacyHeaders: false,
            message: { error: message },
            // If Redis is down, let requests through rather than taking the whole API down.
            // Availability matters more here than a few minutes without rate limits.
            passOnStoreError: true,
            store: redis
                ? new RedisStore({ prefix: `rl:${name}:`, sendCommand: (...args) => redis.sendCommand(args) })
                : undefined,
        });
    };
}

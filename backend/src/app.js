import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { config } from './config.js';
import { logger } from './logger.js';
import { createLimiterFactory } from './middleware/rateLimit.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { authRouter } from './routes/auth.js';
import { profileRouter } from './routes/profile.js';
import { linksRouter } from './routes/links.js';
import { healthRouter } from './routes/health.js';

// Builds the Express app from its dependencies. Passing them in (instead of
// importing globals) is what lets tests run the real app against a test database,
// in-memory storage and a fake mailer.
export function createApp({ pool, storage, mailer, redis = null, metrics, state = { shuttingDown: false } }) {
    const app = express();
    const limiter = createLimiterFactory(redis);

    // Behind Nginx, read the client's real IP from X-Forwarded-For (needed for rate limits).
    app.set('trust proxy', config.TRUST_PROXY);
    app.disable('x-powered-by');

    app.use(pinoHttp({
        logger,
        genReqId: (req, res) => {
            const id = req.headers['x-request-id'] || crypto.randomUUID();
            res.setHeader('X-Request-Id', id);
            return id;
        },
        autoLogging: { ignore: (req) => req.url.startsWith('/health') || req.url === '/metrics' },
    }));
    app.use(metrics.httpMiddleware);
    app.use(helmet());
    app.use(cors({ origin: config.FRONTEND_URL, credentials: true }));
    app.use(cookieParser());
    // Text uploads sent as JSON can be large; every other endpoint gets a small limit.
    app.use('/api/upload', express.json({ limit: '4mb' }));
    app.use(express.json({ limit: '100kb' }));

    app.use('/health', metrics.tagRoute('/health'), healthRouter({ pool, redis, state }));
    app.get('/metrics', async (req, res) => {
        res.set('Content-Type', metrics.registry.contentType);
        res.send(await metrics.registry.metrics());
    });

    app.use('/api/auth', metrics.tagRoute('/api/auth'), authRouter({ pool, mailer, limiter }));
    app.use('/api/profile', metrics.tagRoute('/api/profile'), profileRouter({ pool }));
    app.use('/api', metrics.tagRoute('/api'), linksRouter({ pool, storage, limiter, metrics }));

    app.use(notFound);
    app.use(errorHandler);
    return app;
}

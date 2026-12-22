import 'dotenv/config';
import crypto from 'node:crypto';
import { z } from 'zod';

// All configuration is read and validated once at startup.
// A missing or invalid value stops the process with a clear message
// instead of failing later in the middle of a request.
const schema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),

    DATABASE_URL: z.string().optional(),
    DB_HOST: z.string().default('localhost'),
    DB_PORT: z.coerce.number().int().default(5432),
    DB_NAME: z.string().default('linkvault'),
    DB_USER: z.string().default('postgres'),
    DB_PASSWORD: z.string().default(''),
    DB_POOL_MAX: z.coerce.number().int().positive().default(10),

    REDIS_URL: z.string().optional(),

    JWT_SECRET: z.string().optional(),
    JWT_EXPIRES_IN: z.string().default('7d'),

    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    STORAGE_DRIVER: z.enum(['cloudinary', 'memory']).default('cloudinary'),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    CLOUDINARY_FOLDER: z.string().default('linkvault'),

    MAX_FILE_SIZE: z.coerce.number().int().positive().default(50 * 1024 * 1024),
    MAX_TEXT_LENGTH: z.coerce.number().int().positive().default(1_000_000),
    DEFAULT_EXPIRY_MINUTES: z.coerce.number().int().positive().default(10),
    MAX_EXPIRY_DAYS: z.coerce.number().int().positive().default(30),
    SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(300),

    // Rate limits, per client IP.
    RATE_LIMIT_AUTH_PER_15MIN: z.coerce.number().int().positive().default(20),
    RATE_LIMIT_UPLOADS_PER_HOUR: z.coerce.number().int().positive().default(60),
    RATE_LIMIT_OPENS_PER_MINUTE: z.coerce.number().int().positive().default(30),

    CLEANUP_INTERVAL_SECONDS: z.coerce.number().int().positive().default(60),
    CLEANUP_BATCH_SIZE: z.coerce.number().int().positive().default(100),
    CLEANUP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(10),
    WORKER_METRICS_PORT: z.coerce.number().int().positive().default(9101),

    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().default(587),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().default('LinkVault <no-reply@linkvault.local>'),

    LOG_LEVEL: z.string().default('info'),
});

function load() {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
        const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
        console.error(`Invalid configuration:\n${problems}`);
        process.exit(1);
    }
    const env = parsed.data;
    const isProd = env.NODE_ENV === 'production';

    if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
        console.error('JWT_SECRET must be set to at least 32 characters in production');
        process.exit(1);
    }
    if (env.STORAGE_DRIVER === 'cloudinary' &&
        !(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET)) {
        console.error('CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are required (or set STORAGE_DRIVER=memory for local testing)');
        process.exit(1);
    }

    return {
        ...env,
        isProd,
        // Outside production a random secret is fine: sessions simply reset on restart.
        JWT_SECRET: env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
    };
}

export const config = load();

// Runs SQL files in migrations/ in order, each one exactly once.
// Usage: npm run migrate
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from './db.js';
import { logger } from './logger.js';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Any fixed number works; it only has to be the same for every process.
const LOCK_ID = 727_001;

export async function migrate(pool) {
    const client = await pool.connect();
    try {
        // If two containers start at once, only one runs migrations; the other waits.
        await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
        await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
            name TEXT PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
        const { rows } = await client.query('SELECT name FROM schema_migrations');
        const applied = new Set(rows.map((r) => r.name));
        const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();

        for (const file of files) {
            if (applied.has(file)) continue;
            const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
            // Each migration runs in a transaction: it applies fully or not at all.
            await client.query('BEGIN');
            try {
                await client.query(sql);
                await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
                await client.query('COMMIT');
                logger.info({ file }, 'migration applied');
            } catch (err) {
                await client.query('ROLLBACK');
                throw new Error(`migration ${file} failed: ${err.message}`);
            }
        }
    } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => {});
        client.release();
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const pool = createPool();
    migrate(pool)
        .then(() => logger.info('migrations up to date'))
        .catch((err) => {
            logger.error({ err }, 'migration failed');
            process.exitCode = 1;
        })
        .finally(() => pool.end());
}

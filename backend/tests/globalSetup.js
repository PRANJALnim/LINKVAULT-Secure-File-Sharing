// Brings the test database schema up to date once, before all test files.
export default async function globalSetup() {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_DRIVER = 'memory';
    process.env.DB_NAME = process.env.TEST_DB_NAME || 'linkvault_test';
    const { createPool } = await import('../src/db.js');
    const { migrate } = await import('../src/migrate.js');
    const pool = createPool();
    await migrate(pool);
    await pool.end();
}

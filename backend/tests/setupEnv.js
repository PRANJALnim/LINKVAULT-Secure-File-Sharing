// Test settings. Runs before any test file imports the app's config.
process.env.NODE_ENV = 'test';
process.env.STORAGE_DRIVER = 'memory';
process.env.DB_NAME = process.env.TEST_DB_NAME || 'linkvault_test';
process.env.MAX_FILE_SIZE = String(1024 * 1024); // 1 MB, so the size-limit test stays fast
process.env.FRONTEND_URL = 'http://localhost:5173';
delete process.env.REDIS_URL;
process.env.TRUST_PROXY = '1'; // as behind Nginx: client IP comes from X-Forwarded-For

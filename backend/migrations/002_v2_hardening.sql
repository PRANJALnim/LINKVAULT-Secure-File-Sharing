-- LinkVault v2 schema changes.

-- 1. Store times with a time zone, so they mean the same thing on every server.
ALTER TABLE users
    ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at::timestamptz,
    ALTER COLUMN created_at SET DEFAULT now(),
    ALTER COLUMN created_at SET NOT NULL;

ALTER TABLE links
    ALTER COLUMN expires_at TYPE TIMESTAMPTZ USING expires_at::timestamptz,
    ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at::timestamptz,
    ALTER COLUMN created_at SET DEFAULT now(),
    ALTER COLUMN created_at SET NOT NULL,
    ALTER COLUMN deleted_at TYPE TIMESTAMPTZ USING deleted_at::timestamptz,
    ALTER COLUMN view_count SET NOT NULL,
    ALTER COLUMN download_count SET NOT NULL,
    ALTER COLUMN is_one_time SET NOT NULL;

-- 2. Password reset: keep only a hash of the token, never the token itself.
DROP INDEX IF EXISTS idx_users_reset_token;
ALTER TABLE users
    DROP COLUMN IF EXISTS reset_token,
    DROP COLUMN IF EXISTS reset_token_expires,
    ADD COLUMN reset_token_hash CHAR(64),
    ADD COLUMN reset_token_expires TIMESTAMPTZ;
CREATE UNIQUE INDEX idx_users_reset_token_hash ON users(reset_token_hash) WHERE reset_token_hash IS NOT NULL;

-- 3. Files: remember the exact storage ID, so cleanup deletes the right object,
--    and track deletion attempts so failures are retried, not forgotten.
ALTER TABLE links
    ADD COLUMN file_public_id TEXT,
    ADD COLUMN file_delivery_type VARCHAR(20),
    ADD COLUMN file_deleted_at TIMESTAMPTZ,
    ADD COLUMN file_delete_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN file_delete_error TEXT,
    -- Lets someone who uploaded without an account delete their own link.
    ADD COLUMN delete_token_hash CHAR(64);

-- v1 files were public uploads stored as <folder>/<unique_id>/<name without extension>.
UPDATE links
SET file_public_id = 'linkvault/' || unique_id || '/' || regexp_replace(file_name, '\.[^/.]+$', ''),
    file_delivery_type = 'upload'
WHERE type = 'file' AND file_url IS NOT NULL;

-- The raw URL is no longer stored or handed out; downloads use short-lived signed URLs.
ALTER TABLE links DROP COLUMN file_url;

-- 4. A one-time link is simply a link with max_views = 1, so one rule enforces both.
UPDATE links SET max_views = 1 WHERE is_one_time AND max_views IS NULL;
ALTER TABLE links ADD CONSTRAINT links_max_views_positive CHECK (max_views IS NULL OR max_views > 0);

-- 5. Indexes that match the real queries.
-- unique_id already has an index from its UNIQUE constraint.
DROP INDEX IF EXISTS idx_links_unique_id;
DROP INDEX IF EXISTS idx_links_user_id;
DROP INDEX IF EXISTS idx_links_expires_at;
DROP INDEX IF EXISTS idx_links_deleted_at;
-- Worker: find live links that have expired.
CREATE INDEX idx_links_live_expiry ON links(expires_at) WHERE deleted_at IS NULL;
-- Worker: find deleted links whose file still has to be removed.
CREATE INDEX idx_links_pending_file_delete ON links(deleted_at)
    WHERE file_public_id IS NOT NULL AND file_deleted_at IS NULL;
-- Worker: find deleted links whose text has not been wiped yet.
CREATE INDEX idx_links_pending_text_purge ON links(id) WHERE deleted_at IS NOT NULL AND content IS NOT NULL;
-- "My links" page: newest first, with cursor pagination.
CREATE INDEX idx_links_user_recent ON links(user_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;

-- 6. Expiry is handled by the worker now.
DROP FUNCTION IF EXISTS cleanup_expired_links();

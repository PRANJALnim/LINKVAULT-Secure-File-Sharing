// One cleanup pass. The worker process calls this every minute.
//
// 1. Expire: mark links past their expiry time as deleted.
// 2. Purge text: wipe the content of deleted text links from the database.
// 3. Delete files: remove deleted links' files from storage. A failed delete is
//    recorded and retried on the next pass, up to a maximum number of attempts.
//
// Everything works in small batches, so one pass never locks many rows or
// holds a long transaction, however much has piled up.
export async function runCleanup({ pool, storage, settings, logger, stats }) {
    const { batchSize, maxAttempts, fileGraceSeconds } = settings;
    const result = { expired: 0, textsPurged: 0, filesDeleted: 0, fileDeleteFailures: 0 };

    result.expired = await repeatInBatches(() => pool.query(
        `UPDATE links SET deleted_at = now()
         WHERE id IN (
             SELECT id FROM links
             WHERE deleted_at IS NULL AND expires_at <= now()
             ORDER BY expires_at
             LIMIT $1
         )`,
        [batchSize],
    ), batchSize);

    result.textsPurged = await repeatInBatches(() => pool.query(
        `UPDATE links SET content = NULL
         WHERE id IN (
             SELECT id FROM links WHERE deleted_at IS NOT NULL AND content IS NOT NULL LIMIT $1
         )`,
        [batchSize],
    ), batchSize);

    // Files are kept for a short grace period after deletion: whoever opened the
    // link last was given a signed download URL that is valid for that long.
    const { rows: pending } = await pool.query(
        `SELECT id, file_public_id, file_delivery_type FROM links
         WHERE file_public_id IS NOT NULL AND file_deleted_at IS NULL
           AND deleted_at <= now() - make_interval(secs => $1)
           AND file_delete_attempts < $2
         ORDER BY deleted_at
         LIMIT $3`,
        [fileGraceSeconds, maxAttempts, batchSize],
    );

    for (const link of pending) {
        try {
            await storage.delete(link.file_public_id, { deliveryType: link.file_delivery_type ?? 'authenticated' });
            await pool.query(
                'UPDATE links SET file_deleted_at = now(), file_delete_error = NULL WHERE id = $1',
                [link.id],
            );
            result.filesDeleted++;
        } catch (err) {
            await pool.query(
                `UPDATE links SET file_delete_attempts = file_delete_attempts + 1, file_delete_error = left($2, 500)
                 WHERE id = $1`,
                [link.id, err.message],
            );
            result.fileDeleteFailures++;
            logger.warn({ err, publicId: link.file_public_id }, 'file delete failed; will retry next run');
        }
    }

    if (stats) {
        const { rows } = await pool.query(
            `SELECT
                count(*) FILTER (WHERE file_delete_attempts < $1)::int AS pending,
                count(*) FILTER (WHERE file_delete_attempts >= $1)::int AS stuck
             FROM links
             WHERE file_public_id IS NOT NULL AND file_deleted_at IS NULL AND deleted_at IS NOT NULL`,
            [maxAttempts],
        );
        Object.assign(result, rows[0]);
    }
    return result;
}

async function repeatInBatches(runBatch, batchSize, maxBatches = 50) {
    let total = 0;
    for (let i = 0; i < maxBatches; i++) {
        const { rowCount } = await runBatch();
        total += rowCount;
        if (rowCount < batchSize) break;
    }
    return total;
}

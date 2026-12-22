# 001. Atomic view counting in Postgres

**Problem.** One-time and view-limited links are the product's main promise. The original version read the link, checked the count in
JavaScript, then updated it in a separate query. Requests arriving together all read the same old count, so all pass.

**Evidence.** 50 simultaneous opens of a one-time link with the original logic: 50 of 50 succeeded, in 5 of 5 runs.

**Decision.** A single conditional statement:

```sql
UPDATE links SET view_count = view_count + 1, ...
WHERE unique_id = $1 AND deleted_at IS NULL AND expires_at > now()
  AND (max_views IS NULL OR view_count < max_views)
RETURNING ...
```

Postgres locks the row while updating it. A second request waits, then re-checks the `WHERE` clause against the new
count and matches nothing. A one-time link is stored as `max_views = 1`, so one rule covers both features.
The earlier `SELECT` is kept only to give friendly error messages (expired vs. wrong password); it is not what keeps the limit safe.

**Cost.** Every open is a write. Requests for the same link queue up on its row lock.

**Rejected.**
- *A Redis counter, synced to Postgres later.* Faster, but if Redis restarts before syncing, counts are lost and a
  one-time link could be opened again. That breaks the exact promise this is meant to protect.
- *`SELECT ... FOR UPDATE` in a transaction.* Also correct, but two round trips and a transaction to manage for the same result.

**Revisit when** a single link gets so many opens per second that its row lock becomes the bottleneck (measure first).

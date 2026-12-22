# 005. Separate cleanup worker, no job queue

**Problem.** The original version ran cleanup on a timer inside the API. With two replicas it would run twice. It also deleted files one
by one inside the request-serving process, and a failed delete was logged and forgotten.

**Decision.** A separate worker process runs every 60 seconds:
1. Marks expired links deleted, in batches of 100 (short transactions, no big locks).
2. Wipes the text of deleted links from the database.
3. Deletes files of deleted links from storage (after the 5-minute signed-URL grace period).

A failed file delete increments `file_delete_attempts` and stores the error; the next run retries. After 10 failures it
stops trying and shows up as "stuck" in metrics and an alert.

**Cost.** The retry interval is fixed at one run (no exponential backoff). Expect one worker; a second would only duplicate work.

**Rejected.**
- *A job queue (BullMQ, pg-boss).* The only background work is this cleanup. A status column already gives retries and
  visibility, without another library and its failure modes.

**Revisit when** there are several kinds of background jobs, or work that must start immediately instead of within a minute.

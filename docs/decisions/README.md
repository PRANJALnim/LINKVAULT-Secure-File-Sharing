# Design decisions

Each file records one decision: the problem, the evidence, what was chosen, what it costs,
what was rejected and why, and when the decision should be revisited.

1. [Atomic view counting in Postgres](001-atomic-view-counting.md)
2. [Private files with signed URLs](002-signed-urls-for-files.md)
3. [Streaming uploads](003-streaming-uploads.md)
4. [Redis only for rate limits, no caching](004-redis-only-for-rate-limits.md)
5. [Separate cleanup worker, no job queue](005-cleanup-worker-without-a-queue.md)
6. [Nginx + Docker Compose, no Kubernetes](006-compose-not-kubernetes.md)
7. [Tokens stored as hashes](007-hashed-tokens.md)

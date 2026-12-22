# 004. Redis only for rate limits, no caching

**Problem.** With two API replicas, an in-memory rate limiter counts separately in each process, so an attacker
gets one full allowance per replica.

**Evidence.** Through Nginx with two replicas and a shared Redis: 50 requests from one IP, limit 30, exactly 30 passed in total.

**Decision.** `express-rate-limit` with a Redis store. Limits per client IP: auth 20 per 15 min, uploads 60 per hour,
link opens 30 per minute (all configurable). If Redis is down, requests are allowed (fail open).

**Why no caching.** It was considered and rejected:
- Link content can't be cached: every open must be counted, or view limits break.
- Link metadata is one lookup by a unique index, about a millisecond. A cache would add a second source of truth to
  keep in sync for no measurable gain.
- The responses that matter are marked `Cache-Control: no-store`, so browsers and proxies don't keep secrets either.

**Cost.** One more service to run. Fail-open means no rate limits while Redis is down.

**Revisit when** profiling shows Postgres reads are a bottleneck. Then cache data that doesn't change per view.

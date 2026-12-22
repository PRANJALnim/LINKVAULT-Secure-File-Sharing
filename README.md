# LinkVault

Share text and files through links that **expire**, can be **password-protected**, and can be limited to **a set number of views** (including one-time links).

LinkVault v2 is a rebuild of the backend focused on making those promises actually hold: under concurrent traffic, across multiple server instances, and for files as well as text.

**Stack:** Node.js · Express 5 · PostgreSQL · Redis · Cloudinary · React · Nginx · Docker Compose · GitHub Actions · Prometheus · Grafana · Jest · k6

---

## Architecture

```mermaid
flowchart LR
    B[Browser<br/>React app] --> N[Nginx<br/>load balancer]
    N --> A1[API replica 1]
    N --> A2[API replica 2]
    A1 & A2 --> PG[(PostgreSQL<br/>links, users)]
    A1 & A2 --> R[(Redis<br/>shared rate limits)]
    A1 & A2 -->|stream upload| C[(Cloudinary<br/>private files)]
    W[Cleanup worker] --> PG
    W -->|delete files| C
    B -.->|signed URL, valid 5 min| C
```

| Part | Why it is there |
|---|---|
| **Nginx** | Single entry point. Serves the React app and spreads API traffic across replicas. |
| **2 API replicas** | The API keeps no state of its own, so it can run as many copies as needed. Two copies prove it. |
| **PostgreSQL** | Source of truth. View limits are enforced here with one atomic statement. |
| **Redis** | One shared rate-limit counter for all replicas. Used only for this (see [ADR 004](docs/decisions/004-redis-only-for-rate-limits.md)). |
| **Cloudinary** | File storage. Files are private: they can only be downloaded through short-lived signed URLs. |
| **Cleanup worker** | Separate process that expires links and deletes their files, with retries. |

**Opening a link:** Nginx → an API replica → rate-limit check in Redis → one atomic `UPDATE` in Postgres that checks expiry and the view limit and counts the view → for files, a signed URL valid for 5 minutes, which the browser downloads straight from Cloudinary.

---

## Measured results

Measured on a local machine (see [docs/results.md](docs/results.md) for how each was measured). Re-measure on your own setup before quoting numbers.

| What | v1 | v2 |
|---|---|---|
| 50 simultaneous opens of a one-time link | **50 of 50** succeeded | **exactly 1** succeeds |
| Peak memory, 10 parallel 50 MB uploads | 697 MB | **109 MB** (−84%) |
| File still downloadable after its link expired | yes (public URL forever) | no (signed URL, 5 min) |
| Rate limit with 2 replicas (limit 30/min) | n/a (no limit) | 30 allowed in total, rest get 429 |
| API stopped during an 8 MB upload | upload cut off (v1 exits at once on SIGTERM) | upload completes, then the process exits |

---

## What changed from v1

**Bugs fixed**

| v1 | v2 |
|---|---|
| `forgot-password` returned the reset token in the response, so anyone could reset any account | Random 256-bit token, stored only as a hash, sent by email only, single use |
| One-time and view-limited links could be opened many times by simultaneous requests | One atomic conditional `UPDATE` ([ADR 001](docs/decisions/001-atomic-view-counting.md)) |
| Files had permanent public URLs, so expiry and view limits didn't apply to files | Private storage + short-lived signed URLs ([ADR 002](docs/decisions/002-signed-urls-for-files.md)) |
| Deleting a file link crashed (leftover Firebase code) | Fixed; the worker removes the file |
| The cleanup job never deleted files (it built the wrong storage ID) | The exact storage ID is saved at upload |
| Anyone could delete a link uploaded without an account | Uploader gets a secret delete key |
| Link passwords were sent in the URL (logged, kept in history) | Sent in the request body |
| Login told attackers which emails are registered | One message for both cases, same timing |
| Every upload was held fully in memory | Streamed to storage ([ADR 003](docs/decisions/003-streaming-uploads.md)) |

**Added**

- Rate limiting shared across replicas through Redis
- Separate cleanup worker: batched expiry, text wiped after deletion, file deletes retried
- Nginx load balancer with 2 API replicas
- Docker Compose for the whole system, multi-stage images, non-root containers, health checks
- Graceful shutdown, so deploys don't cut off requests
- Versioned SQL migrations (safe to run from several containers at once)
- Config validated at startup; the app refuses to start with missing secrets
- Structured JSON logs with request IDs
- Prometheus metrics, alert rules and a Grafana dashboard
- 29 integration tests against a real Postgres, including concurrency tests
- GitHub Actions: test → build images → push to GHCR → deploy over SSH
- k6 load test script

**Deliberately not added:** response caching, a message queue, Kubernetes. Each one is explained in [docs/decisions](docs/decisions).

---

## Run it

### With Docker (whole system)

```bash
cp .env.example .env        # then fill in JWT_SECRET, POSTGRES_PASSWORD and Cloudinary keys
docker compose up -d --build
```

Open http://localhost:8080.

With monitoring as well:

```bash
docker compose --profile monitoring up -d --build
```

Prometheus: http://localhost:9090 · Grafana: http://localhost:3001 (login `admin` / `GRAFANA_PASSWORD`)

### For development (without Docker)

Needs Node 20+, PostgreSQL, and optionally Redis.

```bash
# backend
cd backend
cp .env.example .env        # fill in DB settings; STORAGE_DRIVER=memory works without Cloudinary
npm install
npm run migrate
npm run dev                 # API on :3000
npm run worker              # in another terminal: cleanup worker

# frontend
cd frontend
npm install
npm run dev                 # http://localhost:5173 (proxies /api to :3000)
```

Without SMTP settings, password reset emails are printed in the backend log.

### Tests

```bash
createdb linkvault_test
cd backend && npm test
```

Tests run the real app against a real Postgres database, with files kept in memory instead of Cloudinary.

### Load test

```bash
# in .env, for the test only: RATE_LIMIT_OPENS_PER_MINUTE=1000000
docker compose up -d
k6 run -e VUS=100 -e DURATION=1m load-test/open-link.js
```

### Deploy

On every push to `main`, GitHub Actions runs the tests, builds both images, pushes them to GitHub Container Registry and, if these repository secrets are set, deploys to a server over SSH:

`DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_PATH` (default `/opt/linkvault`)

On the server, put `docker-compose.yml` and `.env` in `DEPLOY_PATH`, and in `.env` set:

```
BACKEND_IMAGE=ghcr.io/<owner>/<repo>-backend
FRONTEND_IMAGE=ghcr.io/<owner>/<repo>-frontend
```

---

## API

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/upload` | optional | Create a link. Multipart (text or file) or JSON (text). Returns `uniqueId`, `url`, `deleteToken` |
| POST | `/api/content/:id/open` | none | Open a link. Body: `{ "password"?: string }`. Uses up one view |
| DELETE | `/api/delete/:id` | owner, or `X-Delete-Token` header | Delete a link |
| GET | `/api/my-links?limit=&cursor=` | required | Your links, newest first, cursor-paginated |
| POST | `/api/auth/register` · `/login` · `/logout` | | Session in an HttpOnly cookie |
| GET | `/api/auth/me` | required | Current user |
| POST | `/api/auth/forgot-password` · `/reset-password` | | Password reset by email |
| GET/PUT | `/api/profile`, `/api/profile/email`, `/api/profile/password` | required | Profile |
| GET | `/health/live` · `/health/ready` | | Liveness and readiness |
| GET | `/metrics` | internal | Prometheus metrics (not exposed through Nginx) |

---

## Project structure

```
backend/
  src/
    app.js              Express app, built from its dependencies (so tests can swap them)
    server.js           API process: startup and graceful shutdown
    worker.js           Cleanup worker process
    migrate.js          Migration runner
    config.js           Validated configuration
    routes/             auth, profile, links (upload/open/delete/my-links), health
    jobs/cleanup.js     One cleanup pass (expire, wipe text, delete files)
    services/           storage (Cloudinary / in-memory), mailer, streaming upload parser
    middleware/         auth, rate limits, errors
  migrations/           Plain SQL, applied in order
  tests/                Integration tests
frontend/               React app + Nginx config
monitoring/             Prometheus config, alert rules, Grafana dashboard
load-test/              k6 script
docs/decisions/         Why each design choice was made
.github/workflows/      CI/CD
```

---

## Known limitations

These are known trade-offs, not oversights:

- **Sessions are not revoked** when a password changes; existing sessions last until they expire (7 days). Fix: a `token_version` column checked on each request, at the cost of a database read per request.
- **Registration reveals** whether an email is already registered (409). Hiding it needs email verification on sign-up.
- **Rate limits fail open**: if Redis is down, requests are allowed rather than rejected. Availability was chosen over strict limiting.
- **One worker** is expected. Two workers would not corrupt anything (deletes are idempotent) but would duplicate work.
- **Uploaded files are not scanned** for malware.

---

## Author

**Pranjal Nimbodiya** · M.Tech CSE, IIT Kharagpur · [GitHub @PRANJALnim](https://github.com/PRANJALnim)

<div align="center">

# 🔐 LinkVault

**Secure file and text sharing with links that expire, need a password, or work only once.**

[![CI/CD](https://github.com/PRANJALnim/LINKVAULT-Secure-File-Sharing/actions/workflows/ci.yml/badge.svg)](https://github.com/PRANJALnim/LINKVAULT-Secure-File-Sharing/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)

</div>

---

## What it does

Upload some text or a file and get a short link. You decide how long the link lives and who can open it:

- ⏱️ **Expiry:** the link stops working after a set time (10 minutes by default, up to 30 days)
- 🔑 **Password:** only people with the password can open it
- 👁️ **View limit:** it can be opened only N times
- 💥 **One-time links:** it works exactly once, then it's gone
- 🗑️ **Delete any time:** with your account, or with a private delete key if you uploaded without one
- 📂 **My links:** signed-in users can see and manage everything they've shared

The interesting part isn't the features. It's making sure these promises **still hold** when many people open the same link at once, when the app runs on several servers, and for files as well as text.

---

## Architecture

```mermaid
flowchart LR
    B[Browser<br/>React app] --> N[Nginx<br/>load balancer]
    N --> A1[API replica 1]
    N --> A2[API replica 2]
    A1 & A2 --> PG[(PostgreSQL<br/>links and users)]
    A1 & A2 --> R[(Redis<br/>shared rate limits)]
    A1 & A2 -->|stream upload| C[(Cloudinary<br/>private files)]
    W[Cleanup worker] --> PG
    W -->|delete expired files| C
    B -.->|signed URL, valid 5 min| C
```

| Part | Job | Why it's needed |
|---|---|---|
| **Nginx** | Serves the React app and spreads API traffic | One entry point. If one API copy goes down, traffic goes to the other |
| **API × 2** (Node.js, Express) | Handles every request | Keeps no state of its own, so it can run as many copies as needed |
| **PostgreSQL** | Stores links and users | The source of truth. View limits are enforced here, in one atomic statement |
| **Redis** | Counts requests per client | Gives all API copies **one shared** rate-limit counter |
| **Cloudinary** | Stores files | Files are private: they can only be downloaded through short-lived signed URLs |
| **Cleanup worker** | Expires links and deletes their files | Runs separately, so cleanup happens once and never slows down users |

### What happens when someone opens a link

1. The request goes through **Nginx** to one of the API copies.
2. The API checks the **rate limit** in Redis, to stop password guessing.
3. If the link has a password, it's checked first. A wrong guess doesn't use up a view.
4. **One atomic SQL `UPDATE`** checks the expiry and the view limit and counts the view, all at once.
5. For a file, the API returns a **signed URL valid for 5 minutes**, and the browser downloads straight from Cloudinary.

---

## Engineering highlights

This project started as a working app with some serious bugs. I rebuilt the backend, measured each fix, and wrote down every design decision.

### Before → after (measured)

| Problem | Before | After |
|---|---|---|
| **50 people open a one-time link at the same moment** | all **50** got in | exactly **1** gets in |
| **Memory during 10 parallel 50 MB uploads** | 697 MB peak | **109 MB** peak (**−84%**) |
| **File still downloadable after its link expired** | yes, public URL forever | no, signed URL expires in 5 min |
| **Rate limit with 2 server copies** (limit 30/min) | no rate limit at all | exactly 30 allowed in total, the rest blocked |
| **Server restarted during an upload** | upload cut off | upload finishes, then the server stops |

How each number was measured: [docs/results.md](docs/results.md)

### Bugs fixed

| Before | After |
|---|---|
| "Forgot password" sent the reset token back in the response, so **anyone could take over any account** | Random token, stored only as a hash, sent by email only, works once |
| **One-time links could be opened many times** by requests arriving together | One atomic conditional `UPDATE`, safe under any amount of concurrency |
| Files had **permanent public URLs**, so expiry and view limits didn't apply to files | Private storage + signed URLs that expire in 5 minutes |
| The cleanup job **never deleted files** (it built the wrong storage ID) | The exact storage ID is saved at upload |
| Deleting a file link **crashed** (leftover code) | Fixed; deletion goes through the worker, with retries |
| **Anyone could delete** a link uploaded without an account | The uploader gets a private delete key |
| Link passwords were sent **in the URL** (logged, kept in history) | Sent in the request body |
| Login **revealed which emails had accounts** | Same message and same timing for both cases |
| Every upload was **held fully in memory** | Streamed straight to storage |

### Key design decisions

Every choice has a short write-up: the problem, the evidence, what was chosen, what it costs, and what was rejected and why.

| Decision | Rejected alternative |
|---|---|
| [Atomic view counting in Postgres](docs/decisions/001-atomic-view-counting.md) | Redis counter (a crash could lose counts and reopen one-time links) |
| [Private files with signed URLs](docs/decisions/002-signed-urls-for-files.md) | Streaming every download through the API |
| [Streaming uploads](docs/decisions/003-streaming-uploads.md) | Direct browser uploads (too many moving parts for this scale) |
| [Redis only for rate limits](docs/decisions/004-redis-only-for-rate-limits.md) | Response caching (content can't be cached when every view must be counted) |
| [Cleanup worker without a queue](docs/decisions/005-cleanup-worker-without-a-queue.md) | BullMQ / pg-boss (a status column already gives retries) |
| [Docker Compose, not Kubernetes](docs/decisions/006-compose-not-kubernetes.md) | Kubernetes (far more to run than one small app needs) |
| [Tokens stored as hashes](docs/decisions/007-hashed-tokens.md) | Plain-text tokens |

---

## Tech stack

| Area | Tools |
|---|---|
| **Backend** | Node.js 22, Express 5, PostgreSQL 16, Redis 7, Zod, bcrypt, JWT (HttpOnly cookies), busboy |
| **Frontend** | React 19, Vite 7, Tailwind CSS 4 |
| **Storage** | Cloudinary (private, authenticated assets) |
| **Infrastructure** | Docker (multi-stage, non-root), Docker Compose, Nginx |
| **CI/CD** | GitHub Actions: tests → build images → push to GHCR → deploy over SSH |
| **Observability** | Pino structured logs with request IDs, Prometheus metrics, alert rules, Grafana dashboard |
| **Testing** | Jest + Supertest on a real Postgres (29 tests, including concurrency tests), k6 load test |

---

## Getting started

### Run everything with Docker

```bash
git clone https://github.com/PRANJALnim/LINKVAULT-Secure-File-Sharing.git
cd LINKVAULT-Secure-File-Sharing
cp .env.example .env        # fill in JWT_SECRET, POSTGRES_PASSWORD and your Cloudinary keys
docker compose up -d --build
```

Open **http://localhost:8080**. This starts Nginx, 2 API copies, the worker, Postgres and Redis, and runs the database migrations first.

Add monitoring:

```bash
docker compose --profile monitoring up -d --build
```

Prometheus: http://localhost:9090 · Grafana: http://localhost:3001 (user `admin`, password from `GRAFANA_PASSWORD`)

### Run for development (no Docker)

Needs Node 20+ and PostgreSQL. Redis is optional.

```bash
# Backend
cd backend
cp .env.example .env        # STORAGE_DRIVER=memory works without a Cloudinary account
npm install
npm run migrate
npm run dev                 # API on http://localhost:3000
npm run worker              # in a second terminal

# Frontend
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

Without email settings, password reset emails are printed in the backend log.

---

## Testing

```bash
createdb linkvault_test
cd backend && npm test
```

The tests run the real app against a real Postgres database. Highlights:

- ✅ 50 simultaneous opens of a one-time link → exactly 1 succeeds
- ✅ 30 simultaneous opens of a 3-view link → exactly 3 succeed
- ✅ A file over the size limit is rejected and **not left behind** in storage
- ✅ Reset tokens work once, expire, and never appear in API responses
- ✅ A failed file delete is retried, and gives up after the maximum number of attempts

They run automatically on every push through GitHub Actions.

### Load test

```bash
# In .env, for the test only: RATE_LIMIT_OPENS_PER_MINUTE=1000000
docker compose up -d
k6 run -e VUS=100 -e DURATION=1m load-test/open-link.js
```

---

## Deployment

Every push to `main` runs the tests, builds both Docker images and pushes them to GitHub Container Registry. If these repository secrets are set, it then deploys to your server over SSH:

`DEPLOY_HOST` · `DEPLOY_USER` · `DEPLOY_SSH_KEY` · `DEPLOY_PATH` (default `/opt/linkvault`)

On the server, put `docker-compose.yml` and `.env` in `DEPLOY_PATH`, and add to `.env`:

```
BACKEND_IMAGE=ghcr.io/pranjalnim/linkvault-secure-file-sharing-backend
FRONTEND_IMAGE=ghcr.io/pranjalnim/linkvault-secure-file-sharing-frontend
```

---

## API

| Method | Endpoint | Auth | What it does |
|---|---|---|---|
| `POST` | `/api/upload` | optional | Create a link (multipart for files, multipart or JSON for text) |
| `POST` | `/api/content/:id/open` | — | Open a link. Body: `{ "password"?: "..." }`. Uses up one view |
| `DELETE` | `/api/delete/:id` | owner, or `X-Delete-Token` header | Delete a link |
| `GET` | `/api/my-links?limit=&cursor=` | required | Your links, newest first (cursor pagination) |
| `POST` | `/api/auth/register` · `/login` · `/logout` | — | Account and session |
| `GET` | `/api/auth/me` | required | Current user |
| `POST` | `/api/auth/forgot-password` · `/reset-password` | — | Password reset by email |
| `GET` `PUT` | `/api/profile` · `/profile/email` · `/profile/password` | required | Profile settings |
| `GET` | `/health/live` · `/health/ready` | — | Health checks |
| `GET` | `/metrics` | internal | Prometheus metrics (not exposed through Nginx) |

---

## Project structure

```
├── backend/
│   ├── src/
│   │   ├── app.js            # Express app, built from its dependencies (easy to test)
│   │   ├── server.js         # API process with graceful shutdown
│   │   ├── worker.js         # Cleanup worker process
│   │   ├── migrate.js        # SQL migration runner
│   │   ├── config.js         # Config, validated at startup
│   │   ├── routes/           # auth, profile, links, health
│   │   ├── jobs/             # cleanup logic
│   │   ├── services/         # storage, mailer, streaming upload parser
│   │   └── middleware/       # auth, rate limits, errors
│   ├── migrations/           # plain SQL, applied in order
│   └── tests/                # integration tests
├── frontend/                 # React app + Nginx config
├── monitoring/               # Prometheus, alert rules, Grafana dashboard
├── load-test/                # k6 script
├── docs/
│   ├── decisions/            # why each design choice was made
│   └── results.md            # how the numbers were measured
├── .github/workflows/        # CI/CD
└── docker-compose.yml
```

---

## Known limitations

Honest trade-offs, each with a known fix:

- **Sessions aren't revoked when a password changes.** They last until they expire (7 days). Fix: a session version checked on each request, at the cost of a database read per request.
- **Sign-up reveals whether an email is registered.** Fix: email verification on sign-up.
- **Rate limits fail open.** If Redis is down, requests are allowed, not blocked. Staying available was chosen over strict limiting.
- **One cleanup worker is expected.** A second one wouldn't break anything, but would repeat work.
- **Files aren't scanned for malware.**

---

## Author

**Pranjal Nimbodiya** · M.Tech CSE, IIT Kharagpur
GitHub: [@PRANJALnim](https://github.com/PRANJALnim)

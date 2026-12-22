# Measured results

All measured on a development machine (2 CPU cores), Node 22, PostgreSQL 16, Redis 7, Nginx 1.24.
They show the direction and size of each change. Re-run them on your own setup before quoting any number.

## 1. One-time link under concurrency

**Setup:** one one-time link; 50 requests to open it, all sent at the same moment; repeated 5 times.

| | Successful opens per run |
|---|---|
| v1 query logic (SELECT, then two separate UPDATEs) | 50, 50, 50, 50, 50 |
| v2 (single conditional UPDATE) | 1 every time |

v2 is checked on every CI run by `tests/links.test.js` ("50 simultaneous opens of a one-time link: exactly one succeeds"),
plus a variant with a 3-view link and 30 requests (exactly 3 succeed).

It was also run through Nginx with two API replicas: requests split 25 / 25 between them, and exactly 1 succeeded.

## 2. Upload memory

**Setup:** 10 parallel uploads of a 50 MB file. Each server forwards the bytes to a slow "sink" stream standing in for
Cloudinary. Peak resident memory (RSS) of the server process, sampled every 20 ms.

| | Idle | Peak |
|---|---|---|
| v1 (multer memory storage: whole file in RAM, then upload) | 58 MB | 697 MB |
| v2 (busboy: stream to storage as bytes arrive) | 58 MB | 109 MB |

With v1, memory grows with *file size × concurrent uploads*. With v2 it stays roughly flat.

## 3. Shared rate limit across replicas

**Setup:** Nginx in front of two API processes, both using the same Redis. Limit: 30 opens per minute per IP.
50 simultaneous requests from one IP.

Result: 30 requests passed the limiter in total (1 opened the link, 29 found it already used), and 20 got `429`.
With per-process counters, each replica would have allowed 30, so all 50 would have passed.

## 4. Graceful shutdown

**Setup:** an 8 MB upload sent at 2 MB/s; `SIGTERM` sent to the API process 1.5 s in.

Result: the process stopped accepting new connections at once, the upload finished with `201 Created`, then the process exited.
Requests through Nginx kept working via the other replica.

## 5. Load test

Not measured yet. Run `load-test/open-link.js` with k6 against the Docker Compose setup (see README) and record
requests per second and p95 latency here.

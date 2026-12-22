# 006. Nginx + Docker Compose, no Kubernetes

**Problem.** The system now has several processes (Nginx, two API replicas, worker, Postgres, Redis, migrations).
They must start in the right order and run the same way on any machine.

**Decision.** Docker Compose. Migrations run as a one-off container that the API waits for. Health checks gate startup.
Nginx round-robins between replicas, skips a replica that keeps failing, and never retries a `POST`, so opening a link
is never counted twice by a retry.

**Cost.** One machine. No automatic scaling or rescheduling if the host dies.

**Rejected.**
- *Kubernetes.* Would add autoscaling and self-healing across machines, but this app's traffic fits on one small server.
  The goal of running two replicas was to prove the API is stateless; Compose shows that with far less to operate.

**Revisit when** one machine is no longer enough, or zero-downtime across host failures becomes a requirement.

# Pulse — Distributed API Uptime & Telemetry Monitor


![Node.js](https://img.shields.io/badge/Node.js-v20-339933?logo=node.js)
![Express](https://img.shields.io/badge/Express-v4.21-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-v16-4169E1?logo=postgresql)
![Redis](https://img.shields.io/badge/Redis-v7-DC382D?logo=redis)
![BullMQ](https://img.shields.io/badge/BullMQ-v5-FF4500)
![React](https://img.shields.io/badge/React-v19-61DAFB?logo=react)
![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v3-06B6D4?logo=tailwindcss)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker)

A full-stack, distributed API uptime monitoring and telemetry system built with **Node.js, Express, PostgreSQL, Redis, BullMQ, and React**. Engineered with a decoupled background worker architecture, pessimistic database concurrency controls, Server-Side Request Forgery (SSRF) defense, real-time telemetry analytics, and multi-tier webhook incident alerting.

---

## 🌐 Live Production Deployments

- **Web Dashboard**: [https://api-monitor-1-obev.onrender.com](https://api-monitor-1-obev.onrender.com)
- **Backend API**: [https://api-monitor-orp9.onrender.com](https://api-monitor-orp9.onrender.com)
- **Database**: Supabase PostgreSQL (Managed Pooler)
- **Queue Engine**: Upstash Redis (Serverless TLS)

---

## 🏛️ System Architecture

```
                                  +-------------------+
                                  |   React SPA       |
                                  | (Render Static)   |
                                  +---------+---------+
                                            |
                                      HTTPS (JWT Bearer)
                                            |
                                            v
                                  +-------------------+
                                  |   Express API     |
                                  | (Render Web Svc)  |
                                  +---+-----------+---+
                                      |           |
            Pessimistic Row Lock      |           | Producer: addBulk()
         (SELECT ... FOR UPDATE)      |           | (Job Dispatch every 5m)
                                      v           v
                          +-------------------+ +-------------------+
                          |    PostgreSQL     | |    Redis Queue    |
                          | (Supabase Pooler) | | (Upstash BullMQ)  |
                          +---------+---------+ +---------+---------+
                                    ^                     |
                                    | Write Telemetry     | Consumer (Concurrency: 10)
                                    | Logs & Status       | Pulls URL check jobs
                                    |                     v
                                    |           +-------------------+
                                    +-----------+   Worker Fleet    |
                                                | (SSRF Validation) |
                                                +----+---------+----+
                                                     |         |
                                HTTP Ping with Retry |         | Outbound Webhook Alert
                            (10s Timeout, 5xx Retry) |         | (Discord / Slack / HTTP)
                                                     v         v
                                          +----------+--+   +--+----------+
                                          | External    |   | External    |
                                          | Target APIs |   | Alert Sinks |
                                          +-------------+   +-------------+
```

---

## ⚙️ Core Engineering & System Design Highlights

### 1. Asynchronous Job Processing via Distributed Queue (BullMQ + Redis)
- **Problem**: Monolithic `setInterval` loops block the single-threaded Node.js event loop during bulk network I/O, drop in-flight tasks during server crashes, and duplicate work across horizontal replicas.
- **Solution**: Decoupled Producer-Consumer architecture using **BullMQ** and **Redis**. The producer queries active monitors and enqueues check jobs in ~2ms (`addBulk`). A dedicated worker pool processes jobs with bounded concurrency (`concurrency: 10`), automatic crash re-assignment, and memory cap cleanup (`removeOnComplete: true`, `removeOnFail: 100`).

### 2. Atomic Quota Enforcement via Pessimistic Locking (`SELECT ... FOR UPDATE`)
- **Problem**: Concurrent requests checking a 2-monitor limit (`COUNT(*) < 2`) suffer from Time-of-Check to Time-of-Use (**TOCTOU**) race conditions, allowing users to bypass quotas.
- **Solution**: Enforced strict serialized transactions inside PostgreSQL. The parent row in `users` is locked exclusively using `SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE`. All external DNS lookups and format validations execute *outside* the transaction to prevent database connection starvation.

### 3. Server-Side Request Forgery (SSRF) & DNS Rebinding Defenses
- **Problem**: Malicious users register internal loopback (`127.0.0.1`, `localhost`) or cloud metadata endpoints (`169.254.169.254`) to probe internal infrastructure.
- **Solution**: Comprehensive URL validation layer using Node.js `dns.lookup`. Resolves hostnames to underlying IPv4/IPv6 addresses and evaluates them against private/internal CIDR ranges before saving or pinging.

### 4. Real-Time Telemetry Aggregations via Single Query (`LEFT JOIN LATERAL`)
- **Problem**: Displaying 24-hour uptime percentage and latest ping metrics across multiple monitors causes N+1 query bottlenecks.
- **Solution**: Single analytical query utilizing `LEFT JOIN LATERAL` to aggregate rolling 24-hour health checks alongside composite B-Tree indexes on `check_logs(url_id, checked_at DESC)`. Division-by-zero crashes on fresh monitors are eliminated via `NULLIF(COUNT(*), 0)`.

### 5. Webhook Incident & Recovery Alerting Engine
- **Problem**: Outages generate continuous notifications every 5 minutes, leading to alert fatigue. Furthermore, dead webhook receivers can stall background workers.
- **Solution**:
  - **Dual-Tier Trigger Policy**: 4xx Client Errors (deterministic route failures) fire **immediately**; 5xx Server Errors & Timeouts fire only after **2 consecutive failed cycles** (10 minutes of confirmed outage).
  - **State Transition Guard**: Alerts fire exclusively on transition boundaries (`UP` $\rightarrow$ `DOWN` for Incident, `DOWN` $\rightarrow$ `UP` for Recovery). Zero repeat alerts are sent during sustained downtime.
  - **Non-Blocking Delivery**: Dispatched with `AbortSignal.timeout(5000)` and isolated `try/catch` error boundaries, supporting rich Discord and Slack embeds.

### 6. Ephemeral Demo Sandbox with Automated Lifecycle Purge
- **Problem**: Live portfolio demos either force evaluators through account registration or rely on shared guest accounts prone to state collisions (one user deleting monitors or exhausting quota breaks the demo for concurrent visitors).
- **Solution**: One-click ephemeral session generation (`POST /api/auth/demo`) provisioning isolated `guest_<uuid>@demo.local` accounts with standard 24h JWT tokens. Each session is pre-seeded with 1 active monitor (`https://httpbin.org/status/200`) and 10 historical check logs, leaving 1 monitor slot open so evaluators can immediately test creation flows and quota limits. Expired demo accounts and child records are automatically swept by the worker's 24-hour maintenance loop via database `ON DELETE CASCADE`.

---

## 📡 API Specification Summary

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/auth/register` | Public | Register new user account |
| `POST` | `/api/auth/login` | Public | Authenticate and receive JWT token (24h expiry) |
| `POST` | `/api/auth/logout` | Public | Stateless client session teardown |
| `POST` | `/api/auth/demo` | Public | 1-Click Ephemeral Demo Session with pre-seeded monitor & telemetry |
| `GET` | `/api/urls` | Bearer JWT | List all user monitors with 24h uptime & latest check status |
| `POST` | `/api/urls` | Bearer JWT | Create monitor with SSRF check & quota lock (`original_url`, `webhook_url`) |
| `PATCH` | `/api/urls/:id/pause` | Bearer JWT | Toggle pause/resume state on a monitor |
| `DELETE`| `/api/urls/:id` | Bearer JWT | Delete monitor with cascade log cleanup and IDOR protection |
| `GET` | `/api/urls/:id/logs` | Bearer JWT | Retrieve paginated check history for telemetry graphing |
| `GET` | `/api/urls/:id/logs/:uuid` | Bearer JWT | Retrieve single check log with response error payload |

---

## 🧪 Testing & CI/CD Quality Gate

The system maintains a **100% test pass rate across 64 integration tests** spanning 7 automated suites:

- `tests/auth.test.js` — Password hashing, JWT signing, 1-click ephemeral demo sandbox, unauthorized guards (11 tests)
- `tests/urls.test.js` — CRUD, pessimistic concurrency locking, 2-slot quota enforcement (15 tests)
- `tests/urlValidator.test.js` — SSRF defenses, loopback/private IP blocking, protocol syntax (18 tests)
- `tests/worker.test.js` — HTTP retry state machine (3 attempts for 5xx), 7-day retention cleaner & 24h demo cleanup (5 tests)
- `tests/queue.test.js` — BullMQ distributed producer-consumer pipeline (1 test)
- `tests/webhook.test.js` — State transition alerting, 4xx vs 5xx policies, alert storm prevention (6 tests)
- `tests/logs.test.js` — IDOR security, single-query lateral join aggregation (8 tests)

### Automated Pipeline (`.github/workflows/ci.yml`)
1. Spins up ephemeral **PostgreSQL 16** and **Redis 7** service containers with native health checks on `ubuntu-latest`.
2. Bootstraps relational schema via `database_schema.sql`.
3. Runs deterministic dependency installation (`npm ci`) and executes backend test suites.
4. Validates production frontend bundle build integrity (`npm run build`).

---

## 🛠️ Local Development & Quickstart

### Prerequisites
- Node.js v18+
- Docker & Docker Compose (or local PostgreSQL and Redis instances)

### Option A: Running with Docker Compose (Recommended)
```bash
# 1. Clone the repository
git clone https://github.com/SubSubH2O/API_monitor.git
cd API_monitor

# 2. Configure environment variables
cp .env.example .env
cp backend/.env.example backend/.env

# 3. Spin up Postgres, Redis, Backend, and Frontend
docker compose up -d --build

# 4. Access Services:
# Frontend: http://localhost:5173
# Backend:  http://localhost:3000
```

### Option B: Bare Metal Development
```bash
# Backend Setup
cd backend
npm install
npm test      # Run full test suite
npm run dev   # Start development server on port 3000

# Frontend Setup
cd ../frontend
npm install
npm run dev   # Start Vite dev server on port 5173
```

---

## 📄 License

MIT License. Designed and engineered for software engineering systems depth, scalability, and resilience.

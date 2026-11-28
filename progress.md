# Project Progress & Roadmap

This document tracks the implementation status of each component in the Mini API Monitoring Service.

---

## Progress Overview

| Module | Status | Test Coverage | Key Features Implemented |
| :--- | :---: | :---: | :--- |
| **1. Auth & User Management** | ✅ Complete | 11 Tests Passing | • Register with password hashing (Bcrypt)<br>• Login with JWT signing (24h expiry)<br>• Stateless Logout<br>• JWT Verification Middleware (`authenticateToken`)<br>• **Ephemeral 1-Click Demo Sandbox (`POST /api/auth/demo`)** with pre-seeded URL & 10 telemetry check logs |
| **2. URL / Monitor Management** | ✅ Complete | 15 Tests Passing | • Create URL with SSRF protection & atomic 2-monitor quota (`SELECT ... FOR UPDATE`)<br>• List user URLs with live 24h uptime aggregation (`LEFT JOIN LATERAL`)<br>• Pause / Resume monitor (`paused: boolean`)<br>• Delete monitor with IDOR protection |
| **Security & Hardening** | ✅ Complete | Verified | • `helmet` (XSS, Clickjacking, MIME sniffing protection)<br>• `cors` (Cross-origin browser communication)<br>• `express-rate-limit` (Auth brute-force attack prevention) |
| **3. Background Worker Engine** | ✅ Complete | 6 Tests Passing | • Distributed Producer-Consumer Queue (BullMQ + Redis)<br>• 5-minute fixed interval scheduler (`setInterval`) with `addBulk` dispatch<br>• Sliding concurrency pool (native BullMQ `concurrency: 10`)<br>• HTTP ping engine with 10s timeout (`AbortSignal.timeout`)<br>• 5xx / Timeout retry state machine (2 retries max with 2s delay)<br>• 24-hour scheduled log cleaner (7-day retention) & **24h expired demo user purge**<br>• Response error truncation (max 1,000 chars)<br>• Parameterized insert into `check_logs`<br>• Graceful shutdown (`SIGINT` / `SIGTERM`) |
| **4. Check Logs API** | ✅ Complete | 8 Tests Passing | • `GET /api/urls/:id/logs` (view check history)<br>• `GET /api/urls/:id/logs/:uuid` (single log view)<br>• Strict IDOR / SQL join ownership check |
| **5. React SPA Frontend** | ✅ Complete | Build Verified | • Dual-theme engine (Obsidian Black/Orange & Crisp White/Blue)<br>• Centralized API client with JWT Bearer injection<br>• Auth state management (`AuthContext`) & Protected Routes<br>• **1-Click Demo Sandbox launcher** for recruiters/interviewers<br>• Monitor cards with live 24h uptime badge<br>• Full Monitor CRUD with SSRF & 2-slot cap feedback<br>• Telemetry Diagnostics & Expandable 5xx Log Accordion<br>• **SVG Latency & Telemetry Chart** (P95 metrics, 5xx incident indicators, interactive hover tooltips, and 30-check uptime status strip) |
| **6. Docker & Redis Infrastructure** | ✅ Complete | Verified (`docker compose up`) | • Multi-container orchestration (`postgres`, `redis`, `backend`, `frontend`)<br>• Dynamic host-level environment variable interpolation<br>• Secret protection with `.env.example` templates and `.dockerignore`<br>• Automated database schema bootstrap (`01-init.sql`)<br>• Healthcheck-governed service dependencies (`service_healthy`) |
| **7. CI/CD Pipeline** | ✅ Complete | Automated (GitHub Actions) | • GitHub Actions workflow triggered on push/PR to `main`<br>• Ephemeral PostgreSQL 16 and Redis 7 service containers with healthchecks<br>• Automated database schema initialization<br>• Deterministic dependency installs via `npm ci`<br>• Full regression test suite execution (64 Jest tests)<br>• Production frontend SPA bundling check (`npm run build`) |
| **8. Webhook Alerting Engine** | ✅ Complete | 6 Tests Passing | • Discord / Slack / Custom HTTP POST delivery (`fetch` with 5s timeout)<br>• Dual-tier failure policy: 4xx immediate alert vs 5xx 2-consecutive-cycle threshold<br>• State transition alerting (`UP` $\rightarrow$ `DOWN` and `DOWN` $\rightarrow$ `UP`)<br>• Alert storm prevention (0 duplicate alerts on static downtime) |

---

## Test Suite & Build Summary

* **Backend Test Suite:** **64 Passed / 64 Total**
  * `tests/auth.test.js` — **11/11 passing**
  * `tests/urls.test.js` — **15/15 passing**
  * `tests/urlValidator.test.js` — **18/18 passing**
  * `tests/worker.test.js` — **5/5 passing**
  * `tests/queue.test.js` — **1/1 passing**
  * `tests/webhook.test.js` — **6/6 passing**
  * `tests/logs.test.js` — **8/8 passing**
* **Frontend SPA Build:** **Vite v6 Production Build Successful** (`npm run build` passing in 1.18s)


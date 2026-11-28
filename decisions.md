# Architectural & Design Decisions Log

This document records key decisions made during the requirements, design, and implementation of the Mini API Monitoring Service.

---

## 1. Fixed Check Interval (5 Minutes)
* **Decision**: All active monitors will be checked on a fixed schedule of **every 5 minutes**.
* **Rationale**: Custom per-monitor intervals add complexity to the background worker scheduler (querying and managing dynamic cron schedules). A fixed 5-minute interval keeps the background worker query simple while providing realistic monitoring frequency for an MVP.

---

## 2. Monitor Limit Per User (Max 2 Monitors)
* **Decision**: Each user is restricted to a maximum of **2 active monitors**.
* **Rationale**: Prevents abuse, caps background worker network traffic, and controls database growth during development and testing.

---

## 3. Retry Strategy (5xx & Timeouts Only)
* **Decision**: Retries are triggered **only** for `5xx` Server Errors (e.g., 500, 502, 503, 504) and HTTP timeouts. Retries execute after a short delay (2–5 seconds) up to a maximum of 2 retries. `4xx` Client Errors (e.g., 404, 401, 403) will **not** be retried.
* **Rationale**: `4xx` errors mean the request itself is invalid or unauthorized and will not resolve on immediate retry. `5xx` errors and timeouts represent transient infrastructure issues that quick retries can verify.

---

## 4. URL Validation & SSRF Security
* **Decision**: 
  1. URLs must strictly use `http://` or `https://` protocols and valid domain/IP syntax.
  2. Syntactically valid URLs that are non-existent or down (e.g., DNS lookup failures) are accepted and recorded as `UNHEALTHY`.
  3. URLs resolving to loopback (`127.0.0.1`, `localhost`) or internal private IP ranges (`10.x.x.x`, `192.168.x.x`, `169.254.x.x`) are rejected on creation to prevent Server-Side Request Forgery (SSRF).
* **Rationale**: Monitoring non-existent or down URLs is a core feature of an uptime monitor. Blocking internal IP ranges prevents background workers from probing internal application infrastructure.

---

## 5. Monitor Lifecycle & Data Cleanup
* **Decision**:
  1. Monitors support two states: `Active` (`is_active = true`) and `Paused` (`is_active = false`).
  2. Deleting a monitor performs a **Cascade Delete** (`ON DELETE CASCADE`) on all associated check logs in the database.
* **Rationale**: Pausing allows users to temporarily disable checks without losing historical data. Cascade delete ensures orphaned log rows do not pollute the database when a monitor is removed.

---

## 6. Safe Log Storage & Payload Truncation
* **Decision**:
  1. Successful checks record status code, response time (ms), and timestamp.
  2. Unhealthy checks record response error snippets truncated to a maximum of **1,000 characters**.
  3. All database inserts must use **parameterized SQL queries**.
* **Rationale**: Truncating error snippets saves database storage. Parameterized queries guarantee that arbitrary text in external HTTP response bodies (including SQL injection attempts) cannot execute against our database.

---

## 7. Raw Parameterized SQL (`pg`) vs. ORM
* **Decision**: Use the raw PostgreSQL driver (`pg`) with explicit parameterized queries in the Repository layer instead of an ORM (e.g., Prisma, Sequelize).
* **Rationale**: Eliminates hidden query generation overhead, provides complete transparency over SQL indexing and joins, and enforces explicit security parameterization (`$1, $2`).

---

## 8. In-Memory Timer (`setInterval`) vs. Distributed Queue (Redis / BullMQ)
* **Decision**: Use Node.js in-process `setInterval` for the MVP background worker instead of a Redis-backed message queue.
* **Rationale**: Keeps the architecture simple and avoids managing extra infrastructure for a single-instance service with low URL volume. A migration path to Redis/BullMQ is documented for V2 multi-worker horizontal scaling.

---

## 9. Graceful Process Shutdown (`SIGINT` / `SIGTERM`)
* **Decision**: Intercept `SIGINT` and `SIGTERM` signals to close the HTTP server, clear the background timer, drain in-flight URL checks, and gracefully close the database connection pool (`await pool.end()`).
* **Rationale**: Prevents data corruption during restarts/deployments, finishes in-flight checks, and avoids leaving dangling ghost connections on the PostgreSQL server.

---

## 10. Frontend Architecture & Token Storage Strategy
* **Decision**:
  1. Multi-route SPA structure using `react-router-dom` (`/login`, `/register`, `/`, `/monitors/:id/logs`).
  2. Minimalist black & orange developer telemetry palette (`#08080a` base, `#f97316` accent, `JetBrains Mono` telemetry metrics).
  3. Client-side JWT storage in `localStorage` synchronized with a centralized React `AuthContext` for our stateless Bearer token backend architecture.
  4. Division of work: AI scaffolds design/layout/Tailwind styling; User implements state management, fetch layers, auth guards, polling, and error recovery.
* **Rationale**: Multi-route allows deep-linking and bookmarking logs for specific monitors. `localStorage` + `AuthContext` fits stateless Bearer auth without complex cookie-proxy configurations for an MVP.

---

## 11. Atomic Monitor Quota Enforcement via Pessimistic Locking (`SELECT ... FOR UPDATE`)
* **Decision**:
  1. URL format and SSRF DNS validation (`isValidUrl`) execute **outside and prior to** the database transaction.
  2. Monitor quota enforcement uses an exclusive row lock on the parent user record (`SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE`) inside a PostgreSQL transaction (`BEGIN ... COMMIT / ROLLBACK`).
  3. Quota check (`COUNT(*) FROM urls WHERE user_id = $1`) and insertion (`INSERT INTO urls`) run on the same locked client connection.
* **Rationale**:
  1. Prevents check-then-act (TOCTOU) race conditions when concurrent requests attempt to bypass the 2-monitor limit.
  2. Locking `users` is required because a user with 0 monitors has no rows in `urls` to lock (`SELECT ... FROM urls ... FOR UPDATE` returns 0 rows and locks nothing).
  3. Keeping external network I/O (DNS resolution) outside the transaction prevents connection pool exhaustion and long lock contention.

---

## 12. Real-Time 24-Hour Uptime Metric Aggregation via Single Query
* **Decision**:
  1. 24-hour uptime percentage is calculated inside `getUrlsByUserId` using a `LEFT JOIN LATERAL` aggregation on `check_logs`.
  2. Formula: `ROUND(COUNT(CASE WHEN is_healthy = true THEN 1 END) * 100.0 / NULLIF(COUNT(*), 0), 1)`.
  3. The resulting `uptime_percentage_24h` is returned directly with monitor listings for single-request dashboard rendering.
* **Rationale**:
  1. Prevents frontend N+1 API requests (avoiding separate stats queries for every monitor card).
  2. `NULLIF(COUNT(*), 0)` prevents PostgreSQL division-by-zero crashes on freshly created monitors with 0 check logs.
  3. `LEFT JOIN LATERAL` allows correlated subquery execution per URL while benefiting from the existing `(url_id, checked_at DESC)` index.

---

## 13. Controlled Concurrency via In-Memory Sliding Worker Pool
* **Decision**:
  1. The background worker uses an in-memory sliding pool pattern capped at `MAXWORKER = 10` concurrent requests (`Math.min(MAXWORKER, activeUrls.length)`).
  2. Workers run concurrent `while` loops sharing a single incrementing cursor (`currentIndex++`) over the batch of active URLs.
  3. Individual checks are wrapped in isolated `try/catch` blocks inside the `while` loop, and the orchestrator awaits `Promise.allSettled(pool)`.
* **Rationale**:
  1. Prevents outbound socket exhaustion, DNS throttling, and server memory spikes caused by unbounded `Promise.allSettled(urls.map(...))`.
  2. Prevents worker starvation: unlike rigid batching (chunking), a slow 10s URL does not block other workers from continuing down the queue.
  3. Scoped closure inside `runMonitoringCycle` prevents race conditions or shared state contamination between different 5-minute interval ticks.

---

## 14. Daily Scheduled Log Purge & 7-Day Retention Policy
* **Decision**:
  1. Check logs are retained for **7 days**.
  2. Scheduled cleanup executes once every 24 hours (`24 * 60 * 60 * 1000`) managed by a dedicated `cleanerTimerId` decoupled from the 5-minute ping loop.
  3. Query: `DELETE FROM check_logs WHERE checked_at < NOW() - ($1 * INTERVAL '1 day')`.
  4. Both `monitorTimerId` and `cleanerTimerId` are cleanly cleared during graceful shutdown via `stopWorker()`.
* **Rationale**:
  1. Prevents unbounded database growth and disk bloat while retaining sufficient historical data for weekly uptime calculations.
  2. Running cleanup daily (instead of every 5 minutes) minimizes database I/O and index churn.
  3. Uses sequential scan rather than adding an extra index on `checked_at`, avoiding write overhead on every 5-minute ping insert.

---

## 15. Docker Compose Environment Variable Orchestration & Credential Parameterization
* **Decision**:
  1. Parameterize database credentials in `docker-compose.yml` (`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`) using host-level YAML interpolation (`${DB_USER}`, `${DB_PASSWORD}`, `${DB_NAME}`) sourced from a root `.env`.
  2. Dynamically construct `DATABASE_URL` for the backend service in `docker-compose.yml` using the same interpolated variables (`postgres://${DB_USER}:${DB_PASSWORD}@postgres:5432/${DB_NAME}`).
  3. Maintain committed `.env.example` templates at the root and inside `./backend` with placeholder values.
* **Rationale**:
  1. Prevents accidental leakage of plain-text passwords into version control (`.env` remains in `.gitignore`).
  2. Eliminates configuration drift: changing the database password in root `.env` updates both the Postgres service and the backend connection string simultaneously.
  3. Preserves developer experience: the backend's `environment:` block overrides the `DATABASE_URL` inside `backend/.env`, allowing local development on the host (`localhost:5432`) and containerized execution (`postgres:5432`) to coexist cleanly without manual file editing.

---

## 16. Asynchronous Job Processing via Distributed Queue (BullMQ + Redis)
* **Decision**:
  1. Refactored the background monitoring engine from an in-memory sliding pool to a decoupled Producer-Consumer pattern using **BullMQ** backed by **Redis**.
  2. **The Producer (`enqueueUrlChecks`)**: Runs on a 5-minute interval, queries PostgreSQL for active URLs, and pipeline-inserts jobs into Redis using `monitorQueue.addBulk()` with `removeOnComplete: true`.
  3. **The Consumer (`createMonitorWorker`)**: BullMQ Worker listening on `monitor-queue` with native `concurrency: 10`. For each job, it runs SSRF DNS validation, executes HTTP pings with retries, and inserts logs into PostgreSQL.
  4. Graceful shutdown closes both the Worker (`await worker.close()`) and Queue (`await queue.close()`) on `SIGINT`/`SIGTERM` and test teardown.
* **Rationale**:
  1. **Event Loop Decoupling:** Express immediately offloads job creation to Redis in ~2ms, eliminating event loop contention between background network I/O and user HTTP requests.
  2. **Horizontal Scalability:** Enables multiple worker containers to consume from the same Redis queue without duplicate pinging.
  3. **Crash Resilience:** Jobs in Redis survive worker crashes and are automatically reassigned via heartbeat monitoring.

---

## 17. Automated Continuous Integration (CI) with GitHub Actions
* **Decision**:
  1. Configured an automated GitHub Actions pipeline (`.github/workflows/ci.yml`) triggered on `push` and `pull_request` to the `main` branch.
  2. The workflow spins up ephemeral **PostgreSQL 16** and **Redis 7** service containers with native healthchecks on an `ubuntu-latest` runner.
  3. Automatically applies `database_schema.sql` on runner boot via `psql`.
  4. Runs the entire 55-test Jest suite using `npm ci && npm test` and verifies the frontend production bundle using `npm ci && npm run build`.
---

## 18. Managed Cloud Database Migration to Supabase via Connection Pooler (IPv4)
* **Decision**:
  1. Migrated production database from Render's temporary 30-day PostgreSQL free tier to **Supabase**.
  2. Connected via Supabase's **Shared Connection Pooler** (`aws-0-<region>.pooler.supabase.com:5432`, Session Mode) rather than the direct database hostname.
  3. Kept Supabase Row Level Security (RLS) disabled on application tables (`users`, `urls`, `check_logs`).
* **Rationale**:
  1. **Permanent Free Tier**: Supabase provides persistent 500MB storage without the 30-day automatic deletion imposed by Render free tier.
  2. **IPv4 vs IPv6 Networking**: Supabase direct database connections (`db.<ref>.supabase.co`) resolve exclusively to IPv6 on free tier, which triggers `ENETUNREACH` in Render's IPv4-only outbound network environment. The Supabase connection pooler provides dual-stack IPv4 compatibility for free.
  3. **3-Tier Architecture Isolation**: Application-level authorization is enforced in Express (`authenticate` middleware + parameterized SQL `WHERE user_id = $1`) and background BullMQ workers query across all users, making database-level RLS policies redundant and avoiding query overhead.

---

## 19. Webhook Incident & Recovery Alerting Engine with State Transition Tracking
* **Decision**:
  1. Implemented an optional `webhook_url` configuration per monitor on the `urls` table.
  2. **Dual-Tier Failure Alerting**:
     - **4xx Client Errors (Deterministic)**: Alert triggers immediately on the first failed check (404/401 errors represent broken routes that do not resolve on their own).
     - **5xx Server Errors & Timeouts (Transient)**: Alert triggers only after **2 consecutive failed cycles** (10 minutes of confirmed outage / 6 network attempts) to eliminate false alarms during brief rolling deployments or restarts.
  3. **State Transition Guard (Alert Storm Prevention)**: Webhook alerts only fire on state transitions (`UP` $\rightarrow$ `DOWN` for INCIDENT, `DOWN` $\rightarrow$ `UP` for RECOVERY). Static ongoing failures (checks 3, 4, 5...) generate zero duplicate notifications.
  4. **Non-blocking Dispatch & Timeout Isolation**: Webhook payloads are dispatched using `AbortSignal.timeout(5000)` with rich Discord/Slack embeds and standard JSON telemetry, fully isolated inside `try/catch` so slow or dead third-party endpoints never block worker concurrency.
---

## 20. Centralized 401 Session Invalidation & Redirect Strategy
* **Decision**:
  1. Handled 401 Unauthorized responses centrally in `apiClient` ([client.js](file:///Users/sjw/Documents/API_monitor/frontend/src/api/client.js)).
  2. Guarded 401 redirection with token presence check (`response.status === 401 && token`):
     - If a request carrying a JWT receives a `401`, both `token` and `user` keys are purged from `localStorage`, and the application triggers a hard browser navigation to `/login` via `window.location.href = '/login'`.
     - Unauthenticated requests (e.g. `POST /auth/login` with bad credentials) do not have a token attached, so the 401 error is allowed to throw normally and display inline error feedback on the login screen.
* **Rationale**:
  1. **Clean Slate State Flush**: In-memory React state (e.g. running 15s telemetry polling intervals, partial forms, stale monitor logs) is completely flushed by a hard window navigation, avoiding lingering state bugs or memory leaks when a session terminates abruptly.
  2. **Centralization vs. Component Duplication**: Eliminates repetitive 401 checks and redirects across individual views and components.
  3. **Machine Contract vs. Fragile String Matching**: Avoids matching volatile error strings (e.g., `"Invalid or expired token"`), relying strictly on the HTTP 401 status code and request authentication context.

---

## 21. Defense-in-Depth SSRF Protection with Safe Redirect Following & Webhook Validation
* **Decision**:
  1. **Strict DNS Host Resolution at Registration**:
     - `isValidUrl()` strictly catches `dns.lookup` failures (e.g., `ENOTFOUND`, invalid domain) and throws a 400 `AppError('Unable to resolve host or domain does not exist', 400)` instead of silently swallowing the error.
     - Enforces private IP rejection (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`) at registration time for both `original_url` and `webhook_url`.
  2. **Safe Multi-Hop Redirect Follower in Pinger Engine (`pinger.js`)**:
     - Converted `pingOnce` from default `{ redirect: 'follow' }` to manual redirect inspection (`{ redirect: 'manual' }`).
     - Detects `301`, `302`, `303`, `307`, and `308` status codes, limits redirects to a maximum of 3 hops to prevent denial-of-service loops.
     - Resolves relative location paths against the current URL (`new URL(location, currentUrl).href`) and **re-runs `isValidUrl` on every redirect hop** before issuing the subsequent request.
  3. **Webhook Dispatch SSRF & Redirect Hardening**:
     - Pre-validates `webhookUrl` with `isValidUrl` immediately prior to dispatching notifications in `webhook.service.js` to guard against DNS rebinding (TOCTOU).
     - Configured webhook delivery with `{ redirect: 'error' }` to unconditionally abort if an external webhook server attempts an internal network redirection.
* **Rationale**:
  1. **Closing the TOCTOU / Rebinding Gap**: Validating at registration time only guarantees the domain was public at that moment. Validating before each ping/dispatch stops attackers who alter DNS A-records to loopback addresses after registration.
  2. **Eliminating Blind Redirect SSRF**: Standard `fetch` blindly follows redirects into internal services (such as AWS metadata `169.254.169.254` or local Postgres/Redis ports). Validating destination IPs between redirect hops allows legitimate user redirects (e.g. `http` $\rightarrow$ `https`) while blocking internal network pivoting.

---

## 22. Unbounded Query Mitigation, Error Masking, Bcrypt Hardening, & Webhook Sanitization
* **Decision**:
  1. **Telemetry Logs Query Bounding (`log.repository.js`)**:
     - Capped `getLogsByUrlAndUser` with a default `LIMIT 50` and bounded client `?limit=` query parameter to `Math.min(Math.max(limit, 1), 100)`.
     - Completely prevents unconstrained table scans and high-payload JSON memory serialization.
  2. **500 Server Error Masking (`error.middleware.js`)**:
     - Operational `AppError` instances (< 500) return their defined client-safe messages.
     - Unexpected exceptions (database schema errors, query failures, unhandled crashes) log the full error stack to server stdout (`console.error`) and strictly return `{ error: 'Internal Server Error' }` (500) to API clients.
  3. **Bcrypt DoS Protection & Auth Input Sanitization (`auth.service.js`)**:
     - Added strict email format validation using regex and 255 character limit.
     - Enforced password length upper bound of **72 characters** to prevent Bcrypt CPU exhaustion and respect Bcrypt's native 72-byte truncation boundary.
  4. **Discord Webhook Mention Suppression (`webhook.service.js`)**:
     - Embedded `allowed_mentions: { parse: [] }` in the outbound webhook JSON payload to neutralize mention injection (`@everyone`, `@here`, role mentions).
* **Rationale**:
  1. **Preventing DoS & Out-Of-Memory Crashes**: A table with thousands of check logs can easily trigger Node heap exhaustion if queried without limits.
  2. **Preventing Information Disclosure (OWASP)**: Never leak raw database error messages, table names, or internal stack traces to end users.
  3. **Defending the Event Loop**: Bcrypt is intentionally CPU-heavy; unbounded input lengths can starve other concurrent requests.

---

## 23. Route Parameter Validation, API Rate Limiting, & CORS/Body Constraints
* **Decision**:
  1. **Fail-Fast Parameter Validation (`url.service.js` & `log.service.js`)**:
     - Pre-validates `:id` parameters as positive integers (`parseInt(id, 10) > 0`) before touching SQL.
     - Validates check log `:uuid` against standard canonical UUID format regex (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`).
     - Returns explicit 400 Bad Request errors (`Invalid URL ID`, `Invalid Check Log UUID format`) instead of letting Postgres fail with internal type cast syntax errors.
  2. **General API Rate Limiting (`rateLimit.middleware.js` & `app.js`)**:
     - Exported and mounted `apiLimiter` (200 requests / 15 minutes per IP) across all `/api/urls` and `/api/urls/:id/logs` endpoints.
     - Protects PostgreSQL pool connections and worker queues from authenticated client spam or scraping.
  3. **CORS Origin Whitelisting & Body Size Bounding (`app.js`)**:
     - Replaced wildcard CORS with dynamic `allowedOrigins` checking against `CLIENT_URL` (with localhost fallbacks for development and test bypass).
     - Configured `express.json({ limit: '10kb' })` to reject oversized HTTP bodies.
* **Rationale**:
  1. **Database Syntax Error Avoidance**: Database drivers should never receive malformed types. Rejecting malformed IDs at the service layer avoids transaction rollbacks and false-positive 500 error spikes in monitoring.
  2. **Connection Pool Starvation Prevention**: A single client script polling logs continuously could monopolize all 10 pooled connections, breaking worker job execution.

---

## 24. Ephemeral Demo User Architecture
* **Decision**:
  1. **One-Click Ephemeral Account Generation (`POST /api/auth/demo`)**:
     - Generates an isolated, ephemeral user with a random email following the pattern `guest_<uuid>@demo.local`.
     - Signs and returns a standard JWT token (`24h` expiration) and user payload so the frontend authentication flow is identical to standard login.
  2. **1-URL Pre-Seeding with Telemetry History**:
     - Pre-seeds exactly **1 active URL** (`https://httpbin.org/status/200`) and leaves the 2nd monitor slot free so evaluators can test creating their own monitor against the 2-URL user quota.
     - Seeds 10 pre-computed healthy check logs spaced over the past hour so telemetry badges, SVG latency charts, and 30-check uptime strips display immediate data upon first login.
  3. **Pattern-Based Cascade Cleanup**:
     - Relies on email pattern convention (`guest_%@demo.local`) combined with existing `ON DELETE CASCADE` foreign keys on `URLS` and `CHECK_LOGS`.
     - Avoids schema migrations while enabling scheduled cleanup of expired guest sessions.
* **Rationale**:
  1. **Multi-Visitor Isolation**: Shared demo accounts suffer from race conditions and state collisions (one interviewer deleting monitors or exhausting quota breaks the demo for concurrent evaluators). Ephemeral sandboxes guarantee pristine state per visitor.
  2. **Zero-Friction Evaluation**: Eliminates sign-up friction for hiring managers and evaluators while immediately showcasing real system telemetry.

---

## 25. Multi-Tenant VPS Deployment & Docker Network Hardening
* **Decision**:
  1. **Decoupled Frontend**: Removed `frontend` service block from VPS `docker-compose.yml`, leaving it hosted as a static site on Render's CDN.
  2. **Loopback Port Binding (`127.0.0.1:4000:3000`)**: Bound backend API to loopback port `4000` to prevent collision with existing VPS workloads (e.g. port `3000` on host) and prevent Docker from creating public `iptables` rules that bypass the host firewall.
  3. **Complete Database & Redis Network Isolation**: Removed public port mappings (`5432:5432` and `6379:6379`). Postgres and Redis communicate strictly over a dedicated internal Docker bridge network (`api_monitor_network`).
  4. **Strict Container Memory Caps**: Imposed per-container memory limits (`mem_limit`: Postgres 250MB, Redis 100MB, Backend 300MB) to ensure co-existing VPS applications cannot suffer from OOM starvation.
* **Rationale**:
  1. **Eliminating Unauthenticated Vulnerability Vectors**: Exposing Redis without passwords to `0.0.0.0:6379` allows automated cryptominer injections via `CONFIG SET`. Internal bridge networking completely closes this attack surface.
  2. **Host Firewall Integrity (UFW vs Docker iptables)**: Default Docker port mappings (`0.0.0.0:port`) bypass Linux UFW rules. Explicit `127.0.0.1` binding ensures all external traffic must traverse the host Nginx reverse proxy.
  3. **Zero Waste**: Hosting static assets on Render preserves VPS CPU, RAM, and bandwidth.

---

## 26. Automatic Application-Level Schema Bootstrapping
* **Decision**:
  1. **Self-Healing Schema Initialization (`db.initDb()`)**: Added `initDb` in `backend/src/config/db.js` executing idempotent DDL statements (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`) for `USERS`, `URLS`, and `CHECK_LOGS` tables and indexes.
  2. **Server Lifecycle Hook (`server.js`)**: Hooked `await db.initDb()` directly into `server.js` startup before starting HTTP listeners and worker queues, catching and logging any setup errors without crashing the process unconditionally.
  3. **Decoupled Container Initialization**: Removed the `./database_schema.sql:/docker-entrypoint-initdb.d/01-init.sql` bind mount from `docker-compose.yml`.
* **Rationale**:
  1. **Independent Lifecycle**: Postgres entrypoint scripts in `/docker-entrypoint-initdb.d/` only run once when the volume is completely brand new/uninitialized. Re-deploying, switching database providers (e.g. cloud managed Postgres like RDS/Supabase/Neon), or connecting to an existing volume previously bypassed initial schema setup.
  2. **Zero-Configuration Onboarding**: The application code is self-sufficient and provisions its own schema regardless of how PostgreSQL is provisioned or hosted.

---

## 27. Reverse Proxy Trust & Containerized Database SSL Detection
* **Decision**:
  1. **Reverse Proxy Header Trust (`app.set('trust proxy', 1)`)**:
     - Configured Express to trust the immediate reverse proxy hop (`1`) in `backend/src/app.js`.
     - Allows `express-rate-limit` and logging middlewares to inspect the real client IP forwarded in `X-Forwarded-For` without triggering `ValidationError: The 'X-Forwarded-For' header is set but the Express 'trust proxy' setting is false`.
  2. **Internal Docker Database SSL Bypass**:
     - Updated database SSL detection logic in `backend/src/config/db.js`.
     - Explicitly classifies internal Docker hosts (`@postgres:`), `localhost`, and `127.0.0.1` as non-SSL internal targets by default.
     - Enforces SSL connection encryption only when explicitly requested (`DB_SSL === 'true'`, `sslmode=require`) or when connecting to external cloud database hosts (`!isInternalHost && databaseUrl.length > 0`).
* **Rationale**:
  1. **Accurate Rate Limiting & Nginx Compatibility**: Behind an Nginx reverse proxy, Express by default inspects the socket IP (which is Nginx's `127.0.0.1` or Docker bridge gateway IP), causing all clients to share a single rate-limit bucket and throwing security errors with `express-rate-limit`. Trusting the first proxy hop delegates client IP resolution to Nginx.
  2. **Eliminating SSL Handshake Failures in Docker**: Standard containerized PostgreSQL instances deployed via Docker Compose do not have TLS certificates provisioned by default. The previous heuristic assumed any non-localhost host was a cloud database requiring SSL, which broke container startup (`Error: The server does not support SSL connections`).





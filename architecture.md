# System Architecture — Mini API Monitor (Pulse)

## 1. High-Level System Components & Data Flow

### Components
1. **Frontend Client (React SPA)**: Single-page application built with React 19, Tailwind CSS, and Vite. Renders monitor status cards, interactive SVG latency charts (P95 metrics, 30-check uptime strips), and a 1-click ephemeral demo sandbox launcher.
2. **API Web Server (Express.js)**: Stateless REST API handling authentication, monitor CRUD, SSRF validation, pessimistic quota enforcement, and paginated telemetry log retrieval.
3. **Distributed Message Queue (Redis + BullMQ)**: Decoupled producer-consumer pipeline (`monitor-checks` queue) orchestrating asynchronous health-check tasks with bounded concurrency.
4. **Background Worker Engine (BullMQ Worker)**: Distributed consumer pool executing outbound HTTP pings with retry state machines, saving telemetry logs, evaluating alert policies, and running scheduled maintenance cycles.
5. **Relational Database (PostgreSQL)**: Primary datastore enforcing relational integrity, foreign key cascading (`ON DELETE CASCADE`), pessimistic row locking (`FOR UPDATE`), and analytical aggregations (`LEFT JOIN LATERAL`).
6. **External Monitored Targets & Alert Sinks**: Public third-party APIs evaluated by the pinger, and outbound webhook receivers (Discord, Slack, or generic HTTP POST endpoints).

---

### End-to-End Data Flows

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

#### Scenario A: User Adds Monitor with Quota Check
```
User -> Browser UI -> POST /api/urls (with JWT & payload)
  -> auth.middleware (verifies token, sets req.user)
  -> url.controller (validates input format)
  -> url.service (DNS lookup + SSRF check against private CIDR ranges)
  -> url.repository (BEGIN transaction)
       -> SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE (Locks parent user row)
       -> SELECT COUNT(*) FROM urls WHERE user_id = $1 (Checks 2-monitor quota)
       -> If count >= 2 -> ROLLBACK -> Throws 400 "Limit reached"
       -> INSERT INTO urls (...) -> COMMIT transaction
  -> 201 Created returned to UI
```

#### Scenario B: Distributed Background Health Check Cycle
```
Timer (Every 5 min)
  -> Producer: Queries active monitors (SELECT url_id, original_url, webhook_url FROM urls WHERE paused = false)
  -> Producer: Enqueues jobs in single batch via monitorQueue.addBulk(jobs) (~2ms execution)
  -> Redis Queue (`monitor-checks`)
  -> BullMQ Worker Fleet (Sliding concurrency window: 10 concurrent jobs):
       -> Pinger: DNS validation + SSRF re-check
       -> Pinger: HTTP GET with AbortSignal.timeout(10000)
       -> Pinger: Evaluates response status (2xx/3xx vs 4xx vs 5xx/timeout)
       -> Pinger: Executes retry state machine if 5xx/timeout (up to 2 retries, 2s backoff)
       -> Repository: INSERT INTO check_logs (url_id, http_status, latency_in_ms, is_healthy, response_message)
       -> Webhook Service: Evaluates Dual-Tier Alert Policy (4xx immediate, 5xx consecutive failure threshold)
       -> Webhook Service: If state changed (UP <-> DOWN) -> Dispatches non-blocking POST to webhook_url (5s timeout)
```

#### Scenario C: 1-Click Ephemeral Demo Sandbox
```
Visitor -> Clicks "Explore 1-Click Interactive Demo" -> POST /api/auth/demo
  -> auth.service: Generates random guest UUID (`guest_<uuid>@demo.local`)
  -> user.repository (BEGIN transaction):
       -> INSERT INTO users (username, email, password_hash)
       -> INSERT INTO urls (user_id, original_url = 'https://httpbin.org/status/200')
       -> Seeds 10 healthy check logs spaced over the past hour (latency 110-190ms)
       -> Leaves 2nd monitor slot free for evaluator testing
       -> COMMIT transaction
  -> Signs standard 24h JWT token
  -> 200 OK with token & user payload -> Frontend authenticates instantly
```

#### Scenario D: Scheduled 24-Hour Maintenance Loop
```
Timer (Every 24 hours in Worker process)
  -> Log Cleaner: DELETE FROM check_logs WHERE checked_at < NOW() - INTERVAL '7 days'
  -> Demo Purge: DELETE FROM users WHERE email LIKE 'guest_%@demo.local' AND created_at < NOW() - INTERVAL '24 hours'
       -> Database triggers ON DELETE CASCADE, purging orphaned demo URLs and check_logs
```

---

## 2. Code Layering Architecture (Folder Structure & Responsibilities)

The application follows a **Domain-Driven 4-Layer Separation of Concerns** pattern with clear boundaries between HTTP routing, business rules, data access, and asynchronous background processing:

```
[ Incoming HTTP Request ]
           │
           ▼
1. [ Routes & Middlewares ]   --> (Verifies JWT, rate-limits, validates schema, routes path)
           │
           ▼
2. [ Controllers ]            --> ("The Waiter": parses req.body/params/user, calls service, returns HTTP status)
           │
           ▼
3. [ Services ]               --> ("The Chef": business logic, password hashing, SSRF DNS checks, webhook policies)
           │
           ▼
4. [ Repositories ]           --> ("The Pantry": the ONLY layer that writes and executes parameterized SQL)
           │
           ▼
     [ PostgreSQL ]
```

### Layer Responsibilities:

1. **`src/routes/` & `src/middlewares/` (The Gatekeepers)**
   * `auth.middleware.js`: Verifies `Authorization: Bearer <token>` header, extracts `user_id`, or returns `401 Unauthorized`.
   * `error.middleware.js`: Centralized 4-argument error interceptor formatting operational and system errors.
   * `routes/`: Express routers mapping REST endpoints to controllers (`auth.routes.js`, `url.routes.js`, `log.routes.js`).

2. **`src/controllers/` (The Transport Handlers)**
   * `auth.controller.js`, `url.controller.js`, `log.controller.js`.
   * Reads data from `req.body`, `req.params`, and `req.user`.
   * Forwards inputs to the Service layer and returns HTTP responses (`200`, `201`, `400`, `401`, `403`, `404`).

3. **`src/services/` (The Domain Business Logic)**
   * `auth.service.js`: User registration, bcrypt password hashing, JWT token issuance, and ephemeral demo session orchestration.
   * `url.service.js`: URL validation, SSRF checks, monitor pause/resume, and deletion.
   * `log.service.js`: Telemetry log retrieval with IDOR verification.
   * `webhook.service.js`: Outbound alert dispatching, payload formatting (Discord/Slack/generic), and alert state evaluation.

4. **`src/repositories/` (The Data Access / SQL Layer)**
   * `user.repository.js`: User queries, demo user batch seeding, and expired guest purging.
   * `url.repository.js`: Pessimistic quota checks (`SELECT ... FOR UPDATE`), URL CRUD, and `LEFT JOIN LATERAL` 24h aggregations.
   * `log.repository.js`: Parameterized check log insertion, log retrieval, and retention pruning.

5. **`src/queue/` & `src/worker/` (The Asynchronous Processing Engine)**
   * `src/queue/monitor.queue.js`: BullMQ queue definition (`monitor-checks`) and `addBulk()` producer dispatch.
   * `src/worker/worker.js`: BullMQ worker consumer instance (`concurrency: 10`), scheduled 5-min producer interval, and 24-hr cleaner loop.
   * `src/worker/pinger.js`: Outbound HTTP check engine with timeout signals, retry loops, and error payload truncation.

---

## 3. Background Worker Engine & Distributed Queue Architecture

The worker architecture decouples job scheduling from execution using **BullMQ** and **Redis**:

```
Every 5 Minutes (Producer Interval)
         │
         ▼
[ Query Active URLs ] ──> SELECT url_id, original_url, webhook_url FROM urls WHERE paused = false;
         │
         ▼
[ Enqueue Bulk Jobs ] ──> monitorQueue.addBulk(jobs) (~2ms execution)
         │
         ▼
[ Redis Queue: `monitor-checks` ]
         │
         ▼
[ BullMQ Worker Fleet ] ──> Bounded Sliding Concurrency Pool (concurrency: 10)
         │
         ▼ (Per URL Execution)
   [ SSRF Pre-Flight Re-check ] ──> Resolve hostname, block private/loopback IPs
         │
         ▼
   [ HTTP GET Request ] (AbortSignal.timeout = 10 seconds)
         │
         ├──────────────────────────────┬──────────────────────────────┐
         ▼                              ▼                              ▼
  [ 2xx / 3xx Success ]        [ 4xx Client Error ]        [ 5xx Error OR Timeout ]
  - is_healthy: true           - is_healthy: false         - Wait 2s backoff delay
  - error_message: null        - Zero Retries              - Retry #1
  - Status & latency           - Status & latency          - If fails -> Retry #2
                                                           - If still fails -> is_healthy: false
         │                              │                              │
         └──────────────────────────────┴──────────────────────────────┘
                                        │
                                        ▼
                        [ Truncate error to max 1,000 chars ]
                                        │
                                        ▼
                        [ INSERT INTO check_logs ]
                                        │
                                        ▼
                        [ Evaluate Webhook Alert Policy ]
                         - 4xx: Immediate alert
                         - 5xx: Require 2 consecutive failed cycles
                         - State transition guard (UP <-> DOWN)
```

### Key Worker Principles:
1. **Producer-Consumer Decoupling**:
   * The scheduler loop never performs network I/O. It simply reads active monitors and enqueues jobs into Redis in a few milliseconds.
   * In-flight tasks survive server restarts because BullMQ reassigns stalled or unacknowledged jobs to healthy workers.
2. **Sliding Concurrency Pool (`concurrency: 10`)**:
   * Worker processes execute up to 10 HTTP pings simultaneously, balancing high throughput against socket exhaustion.
3. **Queue Memory Management**:
   * Jobs are configured with `removeOnComplete: true` and `removeOnFail: 100` to prevent unbounded Redis memory growth.
4. **Selective Retry State Machine**:
   * **4xx Client Errors**: Route not found (`404`) or forbidden (`403`) are deterministic errors; retrying them immediately wastes network bandwidth, so they fail instantly with zero retries.
   * **5xx Server Errors & Network Timeouts**: Transient infrastructure hiccups (load spikes, container restarts) trigger up to 2 retries spaced by a 2-second backoff delay.
5. **Storage Defense (Payload Truncation)**:
   * Target servers returning massive HTML stack traces or error dumps are bounded via `.slice(0, 1000)` before insertion into `check_logs`.

---

## 4. Database Concurrency & Query Optimization

### Pessimistic Row Locking (`SELECT ... FOR UPDATE`)
To enforce the **2-monitor quota per user** without Time-of-Check to Time-of-Use (**TOCTOU**) race conditions:
* Naive `COUNT(*)` checks outside transactions allow concurrent API requests to slip past the limit.
* Pulse wraps monitor creation in a strict transaction:
  ```sql
  BEGIN;
  SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE;
  SELECT COUNT(*) FROM urls WHERE user_id = $1;
  -- If count >= 2, ROLLBACK and throw AppError(400)
  INSERT INTO urls (user_id, original_url, webhook_url) VALUES ($1, $2, $3);
  COMMIT;
  ```
* All slow operations (DNS lookups and format validation) are completed **before** the transaction begins, minimizing lock hold time.

### Rolling 24-Hour Telemetry Aggregation (`LEFT JOIN LATERAL`)
To display monitor cards with 24-hour uptime percentage and latest check latency without incurring N+1 query overhead:
* Pulse executes a single analytical query using `LEFT JOIN LATERAL`:
  ```sql
  SELECT 
      u.url_id, u.original_url, u.paused, u.webhook_url, u.created_at,
      stats.total_checks,
      stats.uptime_percentage,
      latest.checked_at AS last_checked_at,
      latest.http_status AS last_http_status,
      latest.latency_in_ms AS last_latency_in_ms,
      latest.is_healthy AS last_is_healthy
  FROM urls u
  LEFT JOIN LATERAL (
      SELECT 
          COUNT(*) AS total_checks,
          ROUND(
              (COUNT(*) FILTER (WHERE is_healthy = true)::numeric / NULLIF(COUNT(*), 0)) * 100, 
              2
          ) AS uptime_percentage
      FROM check_logs
      WHERE url_id = u.url_id 
        AND checked_at >= NOW() - INTERVAL '24 hours'
  ) stats ON true
  LEFT JOIN LATERAL (
      SELECT checked_at, http_status, latency_in_ms, is_healthy
      FROM check_logs
      WHERE url_id = u.url_id
      ORDER BY checked_at DESC
      LIMIT 1
  ) latest ON true
  WHERE u.user_id = $1
  ORDER BY u.created_at DESC;
  ```
* **Composite Index**: Supported by `CREATE INDEX idx_check_logs_url_checked ON check_logs(url_id, checked_at DESC);`, making latest-check lookups an index-only seek.
* **Division-by-Zero Safety**: `NULLIF(COUNT(*), 0)` returns `NULL` (rendered as `null` / "No checks yet" in the UI) for brand new monitors instead of throwing SQL runtime exceptions.

### Connection Pooling & Foreign Key Cascades
* **Shared Connection Pool (`pg.Pool`)**: Configured with `max: 10` connections and idle timeouts, reusing TCP connections across web and worker routines.
* **Cascading Cleanup (`ON DELETE CASCADE`)**: Deleting a user automatically purges all their monitors, and deleting a monitor automatically removes all associated `check_logs`.

---

## 5. Webhook Incident & Recovery Alerting Engine

The webhook alerting engine delivers real-time notifications to Discord, Slack, or generic HTTP endpoints with safeguards against alert storms and hung connections:

```
[ Check Log Created ]
          │
          ▼
[ Query Previous 2 Consecutive Checks ] ──> (Evaluates recent health trajectory)
          │
          ├─────────────────────────────────────────────────────────────┐
          ▼                                                             ▼
[ Current Check: UNHEALTHY ]                                  [ Current Check: HEALTHY ]
          │                                                             │
   Is Failure 4xx? ─── YES ──> Trigger Incident Alert            Was Previous State DOWN?
          │                                                             │
          NO (5xx / Timeout)                                     ├── YES ──> Trigger Recovery Alert
          │                                                      └── NO  ──> No-Op
   Are Last 2 Checks UNHEALTHY?                                         │
          ├── YES ──> Was Previous State UP?                            ▼
          │                 ├── YES ──> Trigger Incident Alert   [ Send Webhook POST ]
          │                 └── NO  ──> No-Op (Alert Storm Guard)  - 5s Timeout (AbortSignal)
          └── NO  ──> No-Op (Waiting for 2nd cycle)               - Isolated try/catch
```

### Alerting Rules:
1. **Dual-Tier Failure Trigger Policy**:
   * **4xx Client Errors**: Route misconfigurations and unauthorized endpoints trigger an incident alert **immediately** on cycle 1.
   * **5xx Server Errors & Timeouts**: Require **2 consecutive failing cycles** (10 minutes of confirmed outage) before an incident alert is sent, filtering out transient server restarts.
2. **State Transition Guard (Alert Storm Defense)**:
   * Alerts fire **strictly on state transitions** (`UP` $\rightarrow$ `DOWN` for Incidents, `DOWN` $\rightarrow$ `UP` for Recovery).
   * Ongoing sustained downtime generates **zero duplicate notifications**.
3. **Non-Blocking Fault Isolation**:
   * Outbound webhooks use `AbortSignal.timeout(5000)` and are wrapped in isolated `try/catch` blocks so unresponsive recipient servers never delay the monitoring queue.
4. **Platform-Adaptive Formatting**:
   * Automatically formats native Discord embeds (`embeds`), Slack blocks (`attachments`), or raw JSON payloads depending on the webhook URL destination.

---

## 6. Ephemeral Demo User Architecture

To enable friction-free evaluation by recruiters and hiring managers without state collisions or authentication barriers:

```
[ POST /api/auth/demo ]
          │
          ▼
[ Generate Isolated Guest Account ]
  - Email: `guest_<uuid>@demo.local`
  - Name: `Guest-<short_hash>`
          │
          ▼
[ Pre-Seed Initial Telemetry State (Atomic Transaction) ]
  - 1 Active Monitor: `https://httpbin.org/status/200`
  - 10 Historical Check Logs (spaced over 60 mins, latencies 110-190ms, HTTP 200)
  - 1 Monitor Slot Free: Evaluator can create a second monitor and test quota limit
          │
          ▼
[ Sign & Return 24h JWT Token ]
  - Frontend stores token in localStorage and updates AuthContext
  - Evaluator lands immediately on populated Dashboard with live SVG charts
          │
          ▼
[ Daily Automated Sweeper (Worker Process) ]
  - Runs every 24 hours: DELETE FROM users WHERE email LIKE 'guest_%@demo.local' AND created_at < NOW() - INTERVAL '24 hours'
  - Database ON DELETE CASCADE clears all child monitors and logs automatically
```

---

## 7. Security & Threat Modeling Matrix

| Threat | Attack Scenario | Architectural Defense |
| :--- | :--- | :--- |
| **SSRF (Server-Side Request Forgery)** | Attacker submits `http://127.0.0.1` or `http://169.254.169.254` (cloud metadata) to probe private infrastructure. | `urlValidator.js` executes DNS resolution via `dns.lookup` and validates resolved IPs against private/internal CIDR blocks (`127.0.0.0/8`, `10.0.0.0/8`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`) both during monitor creation and right before pinger execution. |
| **SQL Injection** | Attacker inputs `' OR 1=1; --` in request inputs or error payloads. | Strict parameterized queries (`$1, $2`) exclusively in the Repository layer. Zero dynamic SQL string concatenation. |
| **Password Compromise** | Database dump is leaked or compromised. | Passwords hashed using `bcrypt` (10 salt rounds). Plaintext passwords never touch logs or persistent storage. |
| **IDOR / Tenant Tampering** | User A attempts to view, pause, or delete User B's monitors or logs. | Strict SQL Authorization: all queries enforce dual ownership scoping (`WHERE url_id = $1 AND user_id = $2`). |
| **Quota Bypassing (Race Condition)** | Attacker sends parallel requests to create 10 monitors simultaneously. | Pessimistic Row Locking (`SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE`) serializes quota enforcement per user. |
| **Storage Flooding / DoS** | Target website returns a 10MB HTML error page or stack trace. | Response error payloads are truncated via `.slice(0, 1000)` before insertion into `check_logs`. |
| **Alert Storm / Webhook Flooding** | Down target causes continuous webhook spam every 5 minutes. | State transition state machine ensures notifications fire only on status changes (`UP` $\rightarrow$ `DOWN` and `DOWN` $\rightarrow$ `UP`). |
| **Brute Force Authentication** | Automated script attempts password guessing on login endpoint. | Rate limiting via `express-rate-limit` protecting auth endpoints. |
| **Demo State Pollution** | Multiple evaluators interfere with each other's test monitors. | Ephemeral isolated accounts (`guest_<uuid>@demo.local`) guarantee clean, independent sandbox state per visitor. |

---

## 8. Tech Stack & Dependencies Justification

| Layer / Concern | Chosen Technology | Rationale & Trade-Offs | Alternatives Considered |
| :--- | :--- | :--- | :--- |
| **Runtime & Framework** | **Node.js (v20) + Express.js (v4.21)** | High-throughput asynchronous non-blocking I/O ideal for concurrent network monitoring; minimalistic, predictable middleware pipeline. | Fastify, NestJS (excessive framework abstraction for this scope) |
| **Database Access** | **Raw SQL with `pg` (node-postgres)** | Zero abstraction overhead, full visibility into query execution plans, precise indexing control (`LATERAL` joins, pessimistic row locks), zero hidden N+1 queries. | Prisma, Sequelize, TypeORM (obscures SQL performance and locking semantics) |
| **Queue Engine** | **BullMQ (v5) + Redis (v7)** | Reliable distributed producer-consumer queue with concurrency controls, automatic retry management, and crash recovery. | In-memory `setInterval` (single-threaded bottleneck, drops tasks on restart), RabbitMQ/Kafka (operational overkill) |
| **Frontend UI** | **React (v19) + Tailwind CSS + Vite** | Component modularity, reactive state management (`AuthContext`), custom SVG telemetry rendering, fast production asset bundling. | Next.js (SSR overhead unnecessary for client dashboard), Plain HTML/jQuery |
| **Authentication** | **`jsonwebtoken` + `bcrypt`** | Stateless JWT tokens eliminate database session lookups on every request; `bcrypt` provides adaptive salted hashing. | Session cookies with Redis store (unnecessary server-side session state) |
| **HTTP Pinger** | **Native `fetch` with `AbortSignal`** | Built-in timeout cancellation prevents hung sockets from exhausting node connection pools. | Axios, `request` (deprecated), native `http.get` |
| **Cloud Infrastructure** | **Render + Supabase + Upstash** | Production-ready managed hosting: Render for web & background services, Supabase for PostgreSQL pooling, Upstash for serverless Redis over TLS. | AWS ECS + RDS + ElastiCache (higher operational cost and complexity for MVP) |

---

## 9. Centralized Error Handling Architecture

The application adopts a **fail-safe, centralized error pipeline**:

```
[ Controller / Service / Repository ]
                 │
                 ▼ (throws AppError or passes unexpected error via next(err))
   [ Express Error Middleware (4 args: (err, req, res, next)) ]
                 │
                 ├──────────────────────────────┬──────────────────────────────┐
                 ▼                              ▼                              ▼
     [ Known Operational Error ]     [ Database / SQL Error ]     [ Unknown Programmer Error ]
     (AppError: 400/401/403/404)     (e.g., 23505 Unique Violation) (e.g., TypeError / Crash)
     - Safe client message           - Map to 409 Conflict        - Log full stack trace internally
     - Return err.statusCode         - Hide raw SQL syntax        - Return 500 "Internal Server Error"
```

### Error Handling Rules:
1. **Custom `AppError` Class**: Operational errors extend JavaScript's `Error`, specifying `statusCode` and `isOperational = true`.
2. **Zero Internal Leakage**: In production, stack traces and raw SQL errors are logged internally to `stdout`/`stderr` and never returned in response bodies.
3. **No Unhandled Rejections**: Async controller handlers forward unhandled errors to `next(err)` to prevent hung HTTP connections.

---

## 10. Graceful Shutdown Lifecycle (`SIGINT` / `SIGTERM`)

When the application process receives termination signals from the operating system (`Ctrl+C` / `SIGINT`) or orchestration environments (`SIGTERM`), it executes a deterministic 7-phase teardown:

```
[ OS Signal: SIGINT / SIGTERM ]
              │
              ▼
1. [ Close HTTP Server (server.close()) ] ──────────> Stops accepting new incoming HTTP connections
              │
              ▼
2. [ Clear Scheduler Timers (clearInterval) ] ──────> Prevents scheduling new monitoring cycles
              │
              ▼
3. [ Close BullMQ Worker (await worker.close()) ] ──> Awaits completion of all currently active in-flight check jobs
              │
              ▼
4. [ Close BullMQ Queue (await closeQueue()) ] ─────> Safely drains queue references
              │
              ▼
5. [ Close Redis Client (await redisClient.quit()) ]> Cleanly terminates Redis TCP connection
              │
              ▼
6. [ Close Database Pool (await pool.end()) ] ──────> Cleanly drains and terminates open PostgreSQL sockets
              │
              ▼
7. [ process.exit(0) ] ─────────────────────────────> Clean OS process exit with exit code 0
```

---

## 11. Scalability Boundary & Evolution Path

| Dimension | MVP (V1) | Production (V2 — Current) | High-Scale Evolution (V3 — Roadmap) |
| :--- | :--- | :--- | :--- |
| **Worker Execution** | Single-process `setInterval` | **BullMQ + Redis distributed queue** (`concurrency: 10`, `addBulk` dispatch) | Multi-node worker cluster auto-scaled by queue depth metrics |
| **API Server Scaling** | Single instance | **Stateless Express API** on Render | Multi-replica deployment behind an Application Load Balancer / Nginx |
| **Check Distribution** | Single-batch loop | **Bulk enqueueing to Redis** with bounded worker consumption | **Staggered Bucket Scheduler**: Distribute checks evenly across 60-second intervals |
| **Database Scaling** | Single connection | **`pg.Pool` with Supabase Managed Pooler** | Read-replicas for analytical queries (`GET /logs`), primary for writes |
| **Log Storage & Pruning** | Unbounded table | **Automated 24h sweeper** (7-day retention + expired demo purge) | PostgreSQL **Monthly Declarative Table Partitioning** (`PARTITION BY RANGE`) |
| **Probe Geography** | Single host region | Single cloud region | **Multi-Region Probes**: Geographically distributed workers (US, EU, APAC) reporting multi-perspective latency |
| **Metrics & Observability**| Console logging | Centralized structured logs & error middleware | **Prometheus metrics endpoint (`/metrics`)** and OpenTelemetry distributed tracing |

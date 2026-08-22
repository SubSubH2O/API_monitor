# System Architecture — Mini API Monitor

## 1. High-Level System Components & Data Flow
### Components
1. User & Frontend (Browser UI)
2. API Web Server (Express.js)
3. Background Worker (Async Scheduler)
4. PostgreSQL Database
5. External Monitored Websites

### Data Flows
* Scenario A (User adds URL):
  User -> UI -> POST /api/urls (with JWT) -> Controller -> Service -> Database -> 201 Response to User

* Scenario B (Background Check Cycle):
  Timer (every 5 min) -> Worker -> Queries active URLs from DB -> Sends HTTP GET to External Websites -> Saves check logs to DB


## 2. Code Layering Architecture (Folder Structure & Responsibilities)

The backend codebase follows a **4-Layer Separation of Concerns** pattern, organized by domain entity (`auth`, `url`, `log`):

```
[ Incoming HTTP Request ]
           │
           ▼
1. [ Routes & Middlewares ]   --> (Checks JWT, parses JSON, routes path)
           │
           ▼
2. [ Controllers ]            --> ("The Waiter": extracts req.body, calls service, returns HTTP status)
           │
           ▼
3. [ Services ]               --> ("The Chef": business logic, password hashing, SSRF checks, 2-URL limit)
           │
           ▼
4. [ Repositories ]           --> ("The Pantry": the ONLY layer that writes and executes parameterized SQL)
           │
           ▼
     [ PostgreSQL ]
```

### Layer Responsibilities:

1. **`src/routes/` & `src/middlewares/` (The Gatekeepers)**
   * `auth.middleware.js`: Verifies JWT `Authorization: Bearer <token>` header, extracts `user_id`, or rejects with `401 Unauthorized`.
   * `routes/`: Maps HTTP methods and URL endpoints to their respective controller functions.

2. **`src/controllers/` (The Transport Handlers)**
   * Grouped by domain: `auth.controller.js`, `url.controller.js`, `log.controller.js`.
   * Reads data from `req.body`, `req.params`, and `req.user`.
   * Calls the Service layer and returns HTTP responses (`200`, `201`, `400`, `401`, `403`, `404`).

3. **`src/services/` (The Domain Business Logic)**
   * Grouped by domain: `auth.service.js`, `url.service.js`, `log.service.js`.
   * Completely independent of Express (`req`/`res`) — pure, testable JavaScript functions.
   * Enforces rules: hashes passwords with `bcrypt`, validates URLs & checks private IP/SSRF, caps users at 2 active monitors.

4. **`src/repositories/` (The Data Access / SQL Layer)**
   * Grouped by domain: `user.repository.js`, `url.repository.js`, `log.repository.js`.
   * The **only place** in the entire codebase where SQL queries are written.
   * Executes parameterized queries (`$1, $2`) via the PostgreSQL connection pool to prevent SQL injection.



## 3. Background Worker Design & Retry Logic

The background worker is an independent asynchronous loop responsible for periodic health checks.

```
Every 5 Minutes (Timer)
        │
        ▼
[ Query Active URLs ] ──> SELECT url_id, original_url FROM urls WHERE paused = false;
        │
        ▼
[ Dispatch Checks Concurrently ] ──> Promise.allSettled(urls.map(checkSingleUrl))
        │
        ▼ (Per URL Execution)
  [ HTTP GET Request ] (AbortController Timeout = 10 seconds)
        │
        ├──────────────────────────────┬──────────────────────────────┐
        ▼                              ▼                              ▼
 [ 2xx / 3xx Success ]        [ 4xx Client Error ]        [ 5xx Error OR Timeout ]
 - is_healthy: true           - is_healthy: false         - Wait 2-5s delay
 - error_message: null        - No Retries                - Retry #1
 - Record status & latency    - Record status & latency   - If still fails -> Retry #2
                                                          - If still fails -> Record UNHEALTHY
        │                              │                              │
        └──────────────────────────────┴──────────────────────────────┘
                                       │
                                       ▼
                       [ Truncate error to max 1,000 chars ]
                                       │
                                       ▼
                       [ INSERT INTO check_logs ]
```

### Key Worker Principles:
1. **Isolated Concurrency (`Promise.allSettled`)**:
   * All active URLs are checked in parallel. A timeout or failure on one website never delays or crashes checks for other websites.
2. **Strict 10-Second Timeout (`AbortController`)**:
   * Any check taking longer than 10 seconds is aborted to prevent hung network sockets from exhausting server resources.
3. **Selective Retry Policy**:
   * **`4xx` Errors**: Deterministic client errors (e.g., `401`, `404`) are recorded immediately with zero retries.
   * **`5xx` Errors & Timeouts**: Transient infrastructure errors trigger up to 2 retries with a short backoff delay (2–5 seconds).
4. **Storage Protection (Payload Truncation)**:
   * HTML crash dumps or error strings are truncated via `.slice(0, 1000)` before saving to the database.


## 4. Database Connection & Resource Management

* **Connection Pooling (`pg.Pool`)**:
  * A single global pool instance (configured with `max: 10` connections) is shared across the API server and worker.
  * Reuses open database sockets, eliminating TCP connection handshake latency and shielding PostgreSQL from connection exhaustion.
* **Cascading Cleanup (`ON DELETE CASCADE`)**:
  * Foreign key relationships enforce automatic cleanup of child `check_logs` records whenever a parent URL is deleted.

---

## 5. Security & Threat Modeling Matrix

| Threat | Attack Scenario | Architectural Defense |
| :--- | :--- | :--- |
| **SSRF (Server-Side Request Forgery)** | Attacker submits `http://127.0.0.1` or `http://169.254.169.254` (cloud metadata) to probe private internal infrastructure. | `ssrf.validator.js` resolves DNS and blocks private CIDR ranges (`127.0.0.0/8`, `10.0.0.0/8`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`) before sending requests. |
| **SQL Injection** | Attacker injects `' OR 1=1; --` in request inputs or error payloads. | Strict use of **Parameterized Queries** (`$1, $2`) in the Repository layer. Zero dynamic string concatenation. |
| **Password Breach** | Database dump is leaked or compromised. | Passwords hashed using **`bcrypt`** with unique salts and configurable cost factor. Plain passwords never touch the DB. |
| **IDOR / Data Tampering** | User A tries to view, pause, or delete User B's monitors or logs. | Strict SQL Authorization: queries scope access by both resource ID and JWT user ID (`WHERE url_id = $1 AND user_id = $2`). |
| **Storage Flooding / DoS** | Target website returns a 5MB HTML error page. | Response error snippets are truncated via `.slice(0, 1000)` before insertion into `check_logs`. |

---

## 6. Tech Stack & Dependencies Justification

| Layer / Concern | Chosen Technology | Why Chosen (Trade-Off Rationale) | Alternatives Considered |
| :--- | :--- | :--- | :--- |
| **Runtime & Framework** | **Node.js + Express.js** | Lightweight, asynchronous non-blocking I/O ideal for concurrent network monitoring; minimalistic, well-understood routing and middleware model. | Fastify, NestJS (unnecessary boilerplate for an MVP) |
| **Database Access** | **Raw SQL with `pg` (node-postgres)** | Zero translation overhead, precise control over indexes and joins, complete visibility into SQL query mechanics; no hidden N+1 queries. | Prisma, Sequelize, TypeORM (abstracts SQL away, obscuring query performance) |
| **Authentication** | **`jsonwebtoken` + `bcrypt`** | Stateless JWT tokens reduce database lookup overhead on every authenticated request; `bcrypt` provides secure adaptive salted hashing for passwords. | Session cookies + Redis session store (adds infrastructure complexity) |
| **Worker Scheduling** | **In-Memory `setInterval`** | Zero extra infrastructure; runs natively in the Node.js event loop with no external service costs or setup. | Redis + BullMQ (optimal for multi-worker scaling, but overkill for single-instance MVP) |
| **HTTP Client** | **Native `fetch` / `axios` with `AbortController`** | Native timeout cancellation support avoids hung sockets and resource leaks. | Legacy `request`, `http.get` |

---

## 7. Centralized Error Handling Architecture

The application adopts a **fail-safe, centralized error pipeline**:

```
[ Controller / Service / Repository ]
                 │
                 ▼ (throws or passes error via next(err))
   [ Express Error Middleware (4 args: (err, req, res, next)) ]
                 │
                 ├──────────────────────────────┬──────────────────────────────┐
                 ▼                              ▼                              ▼
     [ Known Operational Error ]     [ Database / SQL Error ]     [ Unknown Programmer Error ]
     (e.g., AppError 400/401/404)    (e.g., 23505 Unique Violation) (e.g., TypeError / Crash)
     - Safe client message           - Map to 409 Conflict        - Log full stack trace
     - Return err.statusCode         - Hide raw SQL syntax        - Return 500 "Internal Server Error"
```

### Error Handling Rules:
1. **Custom `AppError` Class**: Operational errors extend `Error` and include `statusCode` and `isOperational = true`.
2. **Never Leak Internals**: In production, stack traces and raw database syntax errors are logged internally to `stdout`/`stderr` and never returned in API response bodies.
3. **No Unhandled Rejections**: All async controller handlers forward errors to `next(err)` to prevent hung HTTP connections.

---

## 8. Graceful Shutdown Lifecycle (`SIGINT` / `SIGTERM`)

When the application process is stopped by a developer (`Ctrl+C` / `SIGINT`) or a deployment platform (`SIGTERM`), it follows a deterministic 4-phase teardown:

```
[ OS Signal: SIGINT / SIGTERM ]
              │
              ▼
1. [ Close HTTP Server (server.close()) ] ──────────> Stops accepting new incoming HTTP connections
              │
              ▼
2. [ Cancel Next Worker Cycle (clearInterval) ] ────> Prevents scheduling new check batches
              │
              ▼
3. [ Await In-Flight Worker Checks (Active Promise) ] > Gives running checks up to 10s to complete
              │
              ▼
4. [ Close Database Pool (await pool.end()) ] ──────> Cleanly terminates all open PostgreSQL sockets
              │
              ▼
5. [ process.exit(0) ] ─────────────────────────────> Clean OS process termination
```

---

## 9. Scalability Boundary & Evolution Path (V1 vs. V2)

| Dimension | MVP (V1) Architecture | Limitations / Bottleneck | V2 Evolution Path |
| :--- | :--- | :--- | :--- |
| **Worker Execution** | Single-process `setInterval` | Cannot scale beyond 1 instance (multiple servers will duplicate checks). Max ~1,000 URLs per cycle. | **Distributed Job Queue**: Redis + BullMQ workers with distributed job locking. |
| **API Server Scaling** | Single instance | Single point of failure; limited to single-core CPU throughput. | **Horizontal Scaling**: Multiple Express instances behind an Nginx or AWS ALB load balancer. |
| **Check Distribution** | All URLs checked in single batch | Spikes network and database I/O every 5 minutes. | **Staggered Bucket Scheduler**: Distribute checks evenly across every minute (e.g., 100 URLs every 10s). |
| **Log Retention** | Single table `check_logs` | Table grows unbounded; historical queries slow down over time. | **Partitioning & Pruning**: PostgreSQL monthly table partitioning + cron job pruning logs older than 30 days. |


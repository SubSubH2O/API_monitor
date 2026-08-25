# Important Notes & Key Concepts

This document records important architectural concepts, security principles, and backend interview topics learned during development.

---

## 1. Security: Defense in Depth (AuthN vs AuthZ & UUIDs)

### Authentication (AuthN) vs. Authorization (AuthZ)
* **Authentication (AuthN)**: *"Who are you?"*
  * Verifies user identity (e.g., verifying email + password, generating and validating JWT tokens).
* **Authorization (AuthZ)**: *"What are you allowed to access?"*
  * Verifies permissions (e.g., ensuring User A cannot read or modify User B's monitors or check logs).

---

### The Risk: IDOR / BOLA (Insecure Direct Object Reference / Broken Object Level Authorization)
* **What happens:** An authenticated user with a valid JWT token changes the ID parameter in an API request (e.g., from `GET /api/logs/105` to `GET /api/logs/104`) to view someone else's data.
* **Why it happens:** The backend endpoint authenticates the user, but fails to check if that user *owns* the requested record before returning it.

---

### The Defense-in-Depth Solution (Two-Layer Protection)

#### Layer 1: Strict SQL Authorization (Primary Defense)
Never trust user-supplied IDs alone. Always scope the database query by the authenticated user's ID extracted from the JWT token:

```sql
-- Secure query: joins URLs and filters by the authenticated user's ID
SELECT cl.* 
FROM check_logs cl
JOIN urls u ON cl.url_id = u.url_id
WHERE cl.check_id = :log_id 
  AND u.user_id = :authenticated_jwt_user_id;
```

#### Layer 2: Unguessable IDs / UUIDs (Secondary Defense)
* Instead of auto-incrementing sequential integers (`1, 2, 3...`), use random UUIDs (`e7b8c8d0-9a2b-4c3d-8f1e-...`).
* If a developer accidentally forgets an authorization check on a single endpoint, an attacker cannot easily guess, enumerate, or crawl other users' record IDs.

---

## 2. Database Indexing & B-Trees Under the Hood

### What an Index Actually Is
* When you run `CREATE INDEX`, the database creates a separate, sorted data structure on disk that stores pairs of:
  `[ Indexed Column Value(s) -> Disk Pointer to Real Row in Main Table ]`

### How B-Trees Handle Storage & Splits (Pages)
* The index is divided into small, fixed-size chunks called **Pages** (typically 4 KB or 8 KB).
* **In-Memory Shifts**: Because pages are small (~100-200 entries), shifting entries inside RAM takes nanoseconds.
* **Page Splits**: When a 4 KB page fills up, the database splits it into two half-full pages and adds a pointer in the parent node above them. The rest of the tree is untouched.

### Persistence (Disk vs. RAM)
* **Permanent on Disk**: The index files are saved permanently on the SSD/HDD (survives restarts; you never run `CREATE INDEX` twice).
* **RAM Cache (Buffer Pool)**: Hot index pages are cached in RAM for microsecond lookups.
* **Crash Safety (WAL)**: Write-Ahead Logs record changes on disk before RAM pages are modified.

### Query Execution Flow
* Query: `SELECT * FROM check_logs WHERE url_id = 1 ORDER BY checked_at DESC LIMIT 20;`
1. Database traverses the B-Tree root/branch nodes to locate the exact leaf page for `url_id = 1`.
2. Reads the top 20 pre-sorted row pointers.
3. Jumps directly to those 20 rows on disk in the main table.
4. Leaves the other 99.9% of unrelated table rows untouched ($O(\log N)$ search time).

---

## 3. JWT Internals: Encoding vs. Encryption vs. Signing

### Core Distinction
* **Encoding (Base64)**: Data format translation (e.g. JSON to URL-safe ASCII). **No secret key**. Anyone can decode and read the contents in plain text.
* **Encryption (e.g. AES)**: Scrambling data with a secret key so no unauthorized party can read it.
* **Signing (HMAC-SHA256)**: Creating a cryptographic signature using a secret key. The data is publicly readable, but **cannot be tampered with or altered**.

### The 3 Parts of a JWT
1. **Header (Base64)**: Metadata about algorithm (`{"alg": "HS256", "typ": "JWT"}`). Typically identical for all users.
2. **Payload (Base64)**: Custom user claims (e.g., `user_id`, `email`, `exp`). Anyone can read this; never store passwords or secrets here.
3. **Signature**: `HMAC_SHA256(Base64(Header) + "." + Base64(Payload), SECRET_KEY)`. Only the backend knows `SECRET_KEY`. Any change to payload breaks the signature match.


## 4. System Design Step
1. Architecture Pattern & Folder Layout (Where does code live?)
2. End-to-End Data Flow Diagrams (Step-by-step journey of each action)
3. Database Connection Pooling (How does Node.js talk to PostgreSQL?)
4. The Background Worker & Retry State Machine (How does timeout & retry work?)
5. Security & Threat Modeling (SSRF validator, Bcrypt, Parameterized SQL)
6. Error Handling Strategy & Graceful Shutdown

---

## 5. Express Error Handling & Middleware Function Arity

### How Express Identifies Error Middleware
* In JavaScript, functions have a `.length` property that returns the number of declared arguments.
* Express checks `fn.length`:
  * **3 Arguments `(req, res, next)`**: Standard middleware. Express runs it in sequential order.
  * **4 Arguments `(err, req, res, next)`**: Error-handling middleware. Express skips all normal middleware and jumps directly to this function whenever `next(err)` is called or an uncaught error is passed down.
* **Placement Rule**: The 4-argument error middleware must be declared **after** all route definitions (`app.use(router)`) at the very bottom of the Express application setup.

---

## 6. Process Signals & Graceful Teardown (`SIGINT` vs. `SIGTERM` vs. `SIGKILL`)

### Operating System Signals
* **`SIGINT` (Signal 2)**: Interrupt signal sent when pressing `Ctrl+C` in a terminal.
* **`SIGTERM` (Signal 15)**: Polite termination signal sent by container orchestrators (Docker, Kubernetes, AWS ECS, Heroku) during rolling deploys or scaling events.
* **`SIGKILL` (Signal 9)**: Uncatchable, immediate termination by the OS kernel (pulling the physical power plug). Cannot run cleanup code.

### Graceful Teardown Order
1. **Stop Listening**: `server.close()` stops accepting new HTTP requests on the port, while allowing existing active requests to finish responding.
2. **Clear Schedulers**: `clearInterval(timerId)` stops triggering new background tasks.
3. **Await In-Flight Work**: Wait for ongoing `Promise.allSettled` worker network calls and DB writes to complete.
4. **Drain Connection Pool**: `await pool.end()` cleanly closes all idle and active PostgreSQL client sockets, preventing dangling TCP connections on the database server.
5. **Exit Process**: `process.exit(0)`.

---

## 7. Scaling Background Workers: In-Memory vs. Distributed Queue

### Single-Instance Timer (`setInterval`)
* **When to use**: MVPs and single-server deployments with low task volume (< 1,000 tasks/cycle).
* **Failure mode when scaled**: If you run multiple server instances behind a load balancer, each server runs its own timer, causing identical URLs to be checked multiple times simultaneously.

### Distributed Job Queue (Redis + BullMQ)
* **When to use**: High volume (10k+ URLs) or multi-instance horizontally scaled worker clusters.
* **How it works**: A single producer pushes job IDs into a Redis queue. Multiple worker instances pull individual jobs atomically using Redis locks, guaranteeing each URL is checked exactly once per cycle across the entire fleet.

---

## 8. API Endpoints & Request Extraction Reference
* For the full request extraction cheat-sheet (`req.body`, `req.params`, `req.user`, `req.query`) and endpoint summary tables, see [endpoints_cheat_sheet.md](file:///Users/sjw/Documents/API_monitor/endpoints_cheat_sheet.md).
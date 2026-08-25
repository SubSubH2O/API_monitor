# Express Request Extraction Cheat-Sheet

This reference guide explains where incoming request data arrives in Express controllers and how to extract it.

---

## 1. The 4 Places Data Arrives on `req`

```text
                                  Incoming HTTP Request
                                            │
       ┌────────────────────┬───────────────┴───────────────┬────────────────────┐
       ▼                    ▼                               ▼                    ▼
   req.headers          req.params                      req.body             req.query
("Authorization")     (URL Path Variables)          (JSON Payload)        (URL Query String)
       │                    │                               │                    │
       ▼                    ▼                               ▼                    ▼
 `auth.middleware`    `router.get('/:id')`          `POST /api/urls`     `GET /logs?limit=10`
       │                    │                               │                    │
       ▼                    ▼                               ▼                    ▼
    req.user          req.params.id               req.body.original_url  req.query.limit
```

---

## 2. Extraction Patterns & Code Examples

### A. `req.user` (From `auth.middleware.js`)
* **When to use**: On any protected route using `authenticateToken`.
* **Example**:
  ```javascript
  const userId = req.user.user_id;   // number: 1
  const userEmail = req.user.email;  // string: "user@example.com"
  ```

---

### B. `req.params` (URL Path Parameters)
* **When to use**: When route has a colon `:variable` in the path (e.g. `/:id` or `/:uuid`).
* **Route Definition**: `router.patch('/:id', urlController.toggleUrlPause);`
* **Incoming URL**: `PATCH /api/urls/42`
* **Example**:
  ```javascript
  const urlId = req.params.id; // string: "42" (parse with parseInt(req.params.id, 10))
  ```

---

### C. `req.body` (JSON Request Body)
* **When to use**: On `POST`, `PUT`, `PATCH` requests containing a JSON payload.
* **Incoming Body**: `{"original_url": "https://api.com", "check_interval": 60}`
* **Example**:
  ```javascript
  const { original_url, check_interval } = req.body;
  ```

---

## 3. Endpoints Summary Table

### Auth Endpoints (`/api/auth`)

| Endpoint | HTTP Verb | What to Extract | Example Extraction Code | Expected Status |
| :--- | :--- | :--- | :--- | :---: |
| **Register** | `POST /api/auth/register` | `req.body` | `const { username, email, password } = req.body;` | `201 Created` |
| **Login** | `POST /api/auth/login` | `req.body` | `const { email, password } = req.body;` | `200 OK` |
| **Logout** | `POST /api/auth/logout` | `req.user` | `// auth.middleware verifies JWT token` | `200 OK` |

---

### URL / Monitor Endpoints (`/api/urls`)

| Endpoint | HTTP Verb | What to Extract | Example Extraction Code | Expected Status |
| :--- | :--- | :--- | :--- | :---: |
| **Create URL** | `POST /api/urls` | `req.user`<br>`req.body` | `const userId = req.user.user_id;`<br>`const { original_url, check_interval } = req.body;` | `201 Created` |
| **List All URLs** | `GET /api/urls` | `req.user` | `const userId = req.user.user_id;` | `200 OK` |
| **Pause / Resume** | `PATCH /api/urls/:id` | `req.user`<br>`req.params`<br>`req.body` | `const userId = req.user.user_id;`<br>`const urlId = req.params.id;`<br>`const { paused } = req.body;` | `200 OK` |
| **Delete URL** | `DELETE /api/urls/:id` | `req.user`<br>`req.params` | `const userId = req.user.user_id;`<br>`const urlId = req.params.id;` | `200 OK` |

---

### Check Logs Endpoints (`/api/urls/:id/logs`) — *Upcoming*

| Endpoint | HTTP Verb | What to Extract | Example Extraction Code | Expected Status |
| :--- | :--- | :--- | :--- | :---: |
| **All Logs for URL** | `GET /api/urls/:id/logs` | `req.user`<br>`req.params` | `const userId = req.user.user_id;`<br>`const urlId = req.params.id;` | `200 OK` |
| **Specific Check Log**| `GET /api/urls/:id/logs/:uuid` | `req.user`<br>`req.params` | `const userId = req.user.user_id;`<br>`const { id, uuid } = req.params;` | `200 OK` |

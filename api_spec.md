# Authentication & User: (Register, Login, Logout/Me)
### 1. Register
Create a new user

* **Endpoint:** `POST /api/auth/register`

#### Request
* **Header** `Content-Type: application/json`
* **Body**
```json
{
    "email": "example@gmail.com",
    "username": "example",
    "password": "Pa$$w0rd"
}
```
* **Response**
* 201 Created
```json
{
  "user_id": 1,
  "username": "example",
  "email": "example@gmail.com",
  "created_at": "2026-08-19T00:00:00Z"
}
```

* 400 Bad Request
```json
{
    "error":"Invalid email format, missing username, or password is too short."
}
```

* 409 Conflict
```json
{
    "error": "Email already taken."
}
```

### 2. Login
Login a registered user

* **Endpoint:** `POST /api/auth/login`

#### Request
* **Header** `Content-Type: application/json`
* **Body**
```json
{
    "email": "example@gmail.com",
    "password": "Pa$$w0rd"
}
```
* **Response**
* 200 OK
```json
{
  "email": "example@gmail.com",
  "token": "token_example"
}
```

* 401 Unauthorized
```json
{
    "error":"Invalid email or password"
}
```

### 3. Logout
Logout a registered user

* **Endpoint:** `POST /api/auth/logout`

#### Request
* **Header** `Authorization Bearer <token> Content-Type: application/json`
* **Body**
NO body

* **Response**
* 200 OK
no message

* 401 Unauthorized
```json
{
    "error":"User must logged in first."
}
```

# Monitor / URL Management: (List URLs, Add URL, Pause/Resume URL, Delete URL)
### 1. Create Monitored URL
Creates a new URL to monitor for the authenticated user.

* **Endpoint:** `POST /api/urls`
* **Auth Required:** `Yes (Bearer JWT)`

#### Request
* **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
* **Body:**
```json
{
    "original_url": "https://api.example.com/health",
    "check_interval": 60
}
```

* **Response**
201 Created Object
```json
{
  "url_id": 1,
    "original_url": "https://api.example.com/health",
  "paused": false,
    "check_interval": 60
}
```

400 Bad Request
```json
{
    "error":"Url is not input correctly"
}
```

401 Unauthorized
```json
{
    "error":"User must logged in first."
}
```

403 Forbidden
```json
{
    "error": "Monitor limit reached. You can only monitor a maximum of 2 URLs."
}
```

### 2. Get all URL
Get all the URL registered for the authenticated user.

* **Endpoint:** `GET /api/urls`
* **Auth Required:** `Yes (Bearer JWT)`

#### Request
* **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
* **Body:**
No body

* **Response**
200 OK

```json
[
    {
        "url_id": 1,
        "original_url": "https://api1.com",
        "paused": false,
        "check_interval": 60
    },
    {
        "url_id": 2,
        "original_url": "https://api2.com",
        "paused": true,
        "check_interval": 300
    }
]

401 Unauthorized
```json
{
    "error":"User must logged in first."
}
```

### 3. Pause monitor
Pause a monitoring action for a URL for the authenticated user.

* **Endpoint:** `PATCH /api/urls/:id`
* **Auth Required:** `Yes (Bearer JWT)`

#### Request
* **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
* **Body:**
```json
{
    "paused": true
}
```

* **Response**
200 OK
```json
{
    "url_id": 1,
    "original_url": "https://api1.com",
    "paused": true,
    "check_interval": 60
}

401 Unauthorized
```json
{
    "error":"User must logged in first."
}
```

404 Not Found
```json
{
    "error":"URL is not found"
}
```

### 4. Delete URL
Delete a registered URL for the authenticated user.

* **Endpoint:** `DELETE /api/urls/:id`
* **Auth Required:** `Yes (Bearer JWT)`

#### Request
* **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
* **Body:**
No body

* **Response**
200 OK
```json
{
    "message": "URL deleted successfully"
}
```

401 Unauthorized
```json
{
    "error":"User must logged in first."
}
```

404 Not Found
```json
{
    "error":"URL not found"
}
```



# Check Logs: (View logs for a specific URL)
### 1. All logs
List all the check logs of a URL for the authenticated user.

* **Endpoint:** `GET /api/urls/:id/logs`
* **Auth Required:** `Yes (Bearer JWT)`

#### Request
* **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
* **Body:**
No body

* **Response**
200 OK
```json
{
    "url_id": 1,
    "logs":[
        {
            "check_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
            "http_status": 200,
            "latency_in_ms": 115,
            "is_healthy": true,
            "response_message": null,
            "checked_at": "2026-08-20T12:00:00Z"
        },
        {
            "check_id": "c9bf9e57-1685-4c89-bafb-ff5af830be8a",
            "http_status": 500,
            "latency_in_ms": 420,
            "is_healthy": false,
            "response_message": "Internal Server Error: DB connection failed",
            "checked_at": "2026-08-20T11:55:00Z"
        }
    ]
}
```

401 Unauthorized
```json
{
    "error":"User must logged in first."
}
```

404 Not Found
```json
{
    "error":"URL not found"
}
```

### 2. A specific logs
List the specific check log of a URL for the authenticated user.

* **Endpoint:** `GET /api/urls/:id/logs/:uuid`
* **Auth Required:** `Yes (Bearer JWT)`

#### Request
* **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
* **Body:**
No body

* **Response**
200 OK
```json
{
    "check_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "url_id": 1,
    "http_status": 401,
    "latency_in_ms": 115,
    "is_healthy": false,
    "response_message": "Unauthorized",
    "checked_at": "2026-08-20T12:00:00Z"
}
```

401 Unauthorized
```json
{
    "error":"User must logged in first."
}
```

404 Not Found
```json
{
    "error":"URL not found"
}
```
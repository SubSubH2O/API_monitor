-- USERS
-- - user_id (Primary Key)
-- - username
-- - email (Unique)
-- - password_hash
-- - created_at
-- 
-- URLS
-- - url_id (Primary Key)
-- - user_id (Foreign Key referencing USERS.user_id)
-- - original_url
-- - paused (Boolean)
-- - check_interval
-- 
-- CHECK_LOGS
-- - check_id (Primary Key)
-- - url_id (Foreign Key referencing URLS.url_id)
-- - http_status
-- - checked_at
-- - latency_in_ms
-- - is_healthy (Boolean)
-- - response_message (max 1000 characters)



CREATE TABLE USERS (
    user_id SERIAL PRIMARY KEY,
    username VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE URLS (
    url_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES USERS(user_id) ON DELETE CASCADE,
    original_url TEXT NOT NULL,
    paused BOOLEAN DEFAULT FALSE,
    check_interval INT NOT NULL,
    webhook_url VARCHAR(500) DEFAULT NULL,
    last_status VARCHAR(20) DEFAULT 'UNKNOWN',
    failed_checks_count INT DEFAULT 0
);

CREATE TABLE CHECK_LOGS (
    check_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    url_id INT NOT NULL REFERENCES URLS(url_id) ON DELETE CASCADE,
    http_status INT,
    checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    latency_in_ms INT NOT NULL,
    is_healthy BOOLEAN NOT NULL,
    response_message VARCHAR(1000)
);

CREATE INDEX idx_check_logs_url_time ON CHECK_LOGS(url_id, checked_at DESC);
CREATE INDEX idx_urls_user_id ON URLS(user_id);
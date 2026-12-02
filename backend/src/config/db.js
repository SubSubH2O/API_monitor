require('dotenv').config();

const {Pool} = require('pg');

const databaseUrl = process.env.DATABASE_URL || '';
const isInternalHost = databaseUrl.includes('@postgres:') || 
                       databaseUrl.includes('localhost') || 
                       databaseUrl.includes('127.0.0.1');
const requiresSsl = process.env.DB_SSL === 'true' || 
                    databaseUrl.includes('sslmode=require') || 
                    (!isInternalHost && databaseUrl.length > 0);

const rejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';

const pool = new Pool({
    connectionString: databaseUrl,
    ssl: requiresSsl ? { rejectUnauthorized } : false,
});

pool.on('error', (err) => {
    console.error('Unexpected error on idle PostgreSQL client', err);
})

const schemaSql = `
CREATE TABLE IF NOT EXISTS USERS (
    user_id SERIAL PRIMARY KEY,
    username VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS URLS (
    url_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES USERS(user_id) ON DELETE CASCADE,
    original_url TEXT NOT NULL,
    paused BOOLEAN DEFAULT FALSE,
    check_interval INT NOT NULL DEFAULT 5,
    webhook_url VARCHAR(500) DEFAULT NULL,
    last_status VARCHAR(20) DEFAULT 'UNKNOWN',
    failed_checks_count INT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS CHECK_LOGS (
    check_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    url_id INT NOT NULL REFERENCES URLS(url_id) ON DELETE CASCADE,
    http_status INT,
    checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    latency_in_ms INT NOT NULL,
    is_healthy BOOLEAN NOT NULL,
    response_message VARCHAR(1000)
);

CREATE INDEX IF NOT EXISTS idx_check_logs_url_time ON CHECK_LOGS(url_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_urls_user_id ON URLS(user_id);
`;

async function initDb() {
    await pool.query(schemaSql);
}

module.exports = {
    query: (text, params) => pool.query(text, params),
    pool,
    initDb,
};
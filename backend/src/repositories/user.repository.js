const db = require('../config/db');
const { pool } = require('../config/db');

async function findUserByEmail(email) {
    const sql = 'SELECT * FROM users WHERE email = $1';
    const values = [email];
    const result = await db.query(sql, values);
    return result.rows[0] || null;
}

async function findUserById(userId) {
    const sql = 'SELECT * FROM users WHERE user_id = $1';
    const values = [userId];
    const result = await db.query(sql, values);
    return result.rows[0] || null;
}

async function createUser(user) {
    const sql = 'INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING user_id, username, email, created_at';
    const values = [user.username, user.email, user.password_hash];
    const result = await db.query(sql, values);
    return result.rows[0];
}

async function createDemoUserWithSeedData({ username, email, password_hash, original_url, logs = [] }) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const userRes = await client.query(
            'INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING user_id, username, email, created_at',
            [username, email, password_hash]
        );
        const user = userRes.rows[0];

        const urlRes = await client.query(
            'INSERT INTO urls (user_id, original_url, check_interval, last_status, failed_checks_count) VALUES ($1, $2, $3, $4, $5) RETURNING url_id',
            [user.user_id, original_url, 300, 'HEALTHY', 0]
        );
        const urlId = urlRes.rows[0].url_id;

        for (const log of logs) {
            await client.query(
                'INSERT INTO check_logs (url_id, http_status, latency_in_ms, is_healthy, response_message, checked_at) VALUES ($1, $2, $3, $4, $5, $6)',
                [urlId, log.http_status, log.latency_in_ms, log.is_healthy, log.response_message, log.checked_at]
            );
        }

        await client.query('COMMIT');
        return user;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

async function deleteExpiredDemoUsers(hours = 24) {
    const sql = "DELETE FROM users WHERE email LIKE 'guest_%@demo.local' AND created_at < NOW() - ($1 * INTERVAL '1 hour')";
    const result = await db.query(sql, [hours]);
    return result.rowCount;
}

module.exports = {
    findUserByEmail,
    createUser,
    findUserById,
    createDemoUserWithSeedData,
    deleteExpiredDemoUsers
};
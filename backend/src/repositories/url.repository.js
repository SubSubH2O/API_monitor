const db = require('../config/db');

async function countUrlsByUserId(userId) {
    const sql = 'SELECT COUNT(*) FROM urls WHERE user_id = $1';
    const values = [userId];
    const result = await db.query(sql, values);
    return parseInt(result.rows[0].count, 10);
}

async function createUrl(user_id, original_url, check_interval) {
    const sql = 'INSERT INTO urls (user_id, original_url, check_interval) VALUES ($1, $2, $3) RETURNING *';
    const values = [user_id, original_url, check_interval];
    const result = await db.query(sql, values);
    return result.rows[0];
}

async function getUrlsByUserId(userId) {
    const sql = `
        SELECT 
            u.url_id,
            u.user_id,
            u.original_url,
            u.paused,
            u.check_interval,
            cl.http_status AS last_status_code,
            cl.latency_in_ms AS last_latency_ms,
            cl.checked_at AS last_checked_at,
            cl.is_healthy AS last_is_success
        FROM urls u
        LEFT JOIN LATERAL (
            SELECT http_status, latency_in_ms, checked_at, is_healthy
            FROM check_logs
            WHERE url_id = u.url_id
            ORDER BY checked_at DESC
            LIMIT 1
        ) cl ON true
        WHERE u.user_id = $1
    `;
    const values = [userId];
    const result = await db.query(sql, values);
    return result.rows;
}


async function getUrlByIdAndUserId(urlId, userId) {
    const sql = 'SELECT * FROM urls WHERE url_id = $1 AND user_id = $2';
    const values = [urlId, userId];
    const result = await db.query(sql, values);
    return result.rows[0] || null;
}

async function updateUrlPaused(urlId, userId, paused) {
    const sql = 'UPDATE urls SET paused = $1 WHERE url_id = $2 AND user_id = $3 RETURNING *';
    const values = [paused, urlId, userId];
    const result = await db.query(sql, values);
    return result.rows[0];
}

async function deleteUrl(urlId, userId) {
    const sql = 'DELETE FROM urls WHERE url_id = $1 AND user_id = $2 RETURNING *';
    const values = [urlId, userId];
    const result = await db.query(sql, values);
    return result.rows[0];
}

module.exports = {
    countUrlsByUserId,
    createUrl,
    getUrlsByUserId,
    getUrlByIdAndUserId,
    updateUrlPaused,
    deleteUrl
};
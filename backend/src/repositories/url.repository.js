const db = require('../config/db');
const { pool } = require(`../config/db`);
const AppError = require('../utils/AppError');

async function countUrlsByUserId(userId) {
    const sql = 'SELECT COUNT(*) FROM urls WHERE user_id = $1';
    const values = [userId];
    const result = await db.query(sql, values);
    return parseInt(result.rows[0].count, 10);
}

async function createUrl(user_id, original_url, check_interval, webhook_url = null) {

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        await client.query('SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE', [user_id]);

        const countRes = await client.query('SELECT COUNT(*) FROM urls WHERE user_id = $1', [user_id]);
        const urlCount = parseInt(countRes.rows[0].count, 10);
        if (urlCount >= 2) {
            throw new AppError('URL limit reached. You can only create up to 2 URLs.', 403);
        }

        const result = await client.query(
            'INSERT INTO urls (user_id, original_url, check_interval, webhook_url) VALUES ($1, $2, $3, $4) RETURNING *',
            [user_id, original_url, check_interval, webhook_url]
        );
        
        await client.query('COMMIT');

        return result.rows[0];    
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

async function getUrlsByUserId(userId) {
    const sql = `
        SELECT 
            u.url_id,
            u.user_id,
            u.original_url,
            u.paused,
            u.check_interval,
            u.webhook_url,
            u.last_status,
            u.failed_checks_count,
            cl.http_status AS last_status_code,
            cl.latency_in_ms AS last_latency_ms,
            cl.checked_at AS last_checked_at,
            cl.is_healthy AS last_is_success,
            stats.uptime_percentage_24h
        FROM urls u
        LEFT JOIN LATERAL (
            SELECT http_status, latency_in_ms, checked_at, is_healthy
            FROM check_logs
            WHERE url_id = u.url_id
            ORDER BY checked_at DESC
            LIMIT 1
        ) cl ON true
        LEFT JOIN LATERAL (
            SELECT 
                ROUND(COUNT(CASE WHEN is_healthy = true THEN 1 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS uptime_percentage_24h
            FROM check_logs
            WHERE url_id = u.url_id 
              AND checked_at >= NOW() - INTERVAL '24 hours'
        ) stats ON true
        WHERE u.user_id = $1
    `;
    const values = [userId];
    const result = await db.query(sql, values);
    return result.rows;
}

async function getUrlById(urlId) {
    const sql = 'SELECT * FROM urls WHERE url_id = $1';
    const result = await db.query(sql, [urlId]);
    return result.rows[0] || null;
}

async function getUrlByIdAndUserId(urlId, userId) {
    const sql = 'SELECT * FROM urls WHERE url_id = $1 AND user_id = $2';
    const values = [urlId, userId];
    const result = await db.query(sql, values);
    return result.rows[0] || null;
}

async function updateUrlStatus(urlId, lastStatus, failedChecksCount) {
    const sql = 'UPDATE urls SET last_status = $1, failed_checks_count = $2 WHERE url_id = $3 RETURNING *';
    const values = [lastStatus, failedChecksCount, urlId];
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
    getUrlById,
    getUrlByIdAndUserId,
    updateUrlStatus,
    updateUrlPaused,
    deleteUrl
};
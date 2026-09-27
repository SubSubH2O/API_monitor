const db = require('../config/db');

async function findActiveUrls() {
    const sql = 'SELECT * FROM urls WHERE paused = false';
    const result = await db.query(sql);
    return result.rows;
}

async function createCheckLog(url_id, http_status,latency_in_ms, is_healthy, response_message) {
    const sql = 'INSERT INTO check_logs (url_id, http_status, latency_in_ms, is_healthy, response_message) VALUES ($1, $2, $3, $4, $5) RETURNING *';
    const values = [url_id, http_status, latency_in_ms, is_healthy, response_message];
    const result = await db.query(sql, values);
    return result.rows[0];
}

async function getLogsByUrlAndUser(urlId, userId, limit = 50) {
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
    const sql = 'SELECT * FROM check_logs cl JOIN urls u ON cl.url_id = u.url_id WHERE cl.url_id = $1 AND u.user_id = $2 ORDER BY cl.checked_at DESC LIMIT $3';
    const values = [urlId, userId, safeLimit];
    const result = await db.query(sql, values);
    return result.rows;
}

async function getLogByUuidAndUser(urlId, userId, checkId) {
    const sql = 'SELECT * FROM check_logs cl JOIN urls u ON cl.url_id = u.url_id WHERE cl.url_id = $1 AND u.user_id = $2 AND check_id = $3';
    const values = [urlId, userId, checkId];
    const result = await db.query(sql, values);
    return result.rows[0] || null;
}

async function deleteLogsOlderThanDays(days = 7) {
    const sql = 'DELETE FROM check_logs WHERE checked_at < NOW() - ($1 * INTERVAL \'1 day\')';
    const values = [days];
    const result = await db.query(sql, values);
    return result.rowCount;
}

module.exports = {
    findActiveUrls,
    createCheckLog,
    getLogsByUrlAndUser,
    getLogByUuidAndUser,
    deleteLogsOlderThanDays
};
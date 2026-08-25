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

module.exports = {
    findActiveUrls,
    createCheckLog
};
const db = require('../config/db');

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


module.exports = {
    findUserByEmail,
    createUser,
    findUserById
};
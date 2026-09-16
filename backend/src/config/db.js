require('dotenv').config();

const {Pool} = require('pg');

const isCloudDatabase = process.env.DATABASE_URL && 
                        !process.env.DATABASE_URL.includes('localhost') && 
                        !process.env.DATABASE_URL.includes('127.0.0.1');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: isCloudDatabase ? { rejectUnauthorized: false } : false,
});

pool.on('error', (err) => {
    console.error('Unexpected error on idle PostgreSQL client', err);
})

module.exports = {
    query: (text, params) => pool.query(text, params),
    pool,
};
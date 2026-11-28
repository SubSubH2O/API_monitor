require('dotenv').config();
const app = require('./app');
const db = require('./config/db');
const { startWorker, stopWorker } = require('./worker/worker');

const PORT = process.env.PORT || 3000;

let server;

async function startServer() {
    try {
        await db.initDb();
        console.log('Database initialized successfully.');
    } catch (err) {
        console.error('Failed to initialize database schema:', err);
    }

    server = app.listen(PORT, '0.0.0.0', () => {
        console.log(`Server is running on port ${PORT} bound to 0.0.0.0`);
        startWorker();
    });
}

startServer();

// Graceful Shutdown Handler (SIGINT / SIGTERM)
async function gracefulShutdown(signal) {
    console.log(`\nReceived ${signal}. Shutting down gracefully...`);
    await stopWorker();
    server.close(async () => {
        console.log('HTTP server closed.');
        await db.pool.end();
        console.log('Database pool closed. Exiting process.');
        process.exit(0);
    });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
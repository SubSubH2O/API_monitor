require('dotenv').config();

function getRedisConfig() {
    if (process.env.REDIS_URL) {
        // Cloud-hosted Redis (Render, Upstash, AWS, etc.)
        const url = new URL(process.env.REDIS_URL);
        return {
            host: url.hostname,
            port: parseInt(url.port || '6379', 10),
            username: url.username || undefined,
            password: url.password || undefined,
            tls: (url.protocol === 'rediss:' || url.hostname.includes('upstash.io')) ? {} : undefined,
            maxRetriesPerRequest: null, // Required by BullMQ for blocking commands
        };
    }

    // Local development & Docker Compose
    return {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: process.env.REDIS_PASSWORD || undefined,
        maxRetriesPerRequest: null,
    };
}

module.exports = getRedisConfig();

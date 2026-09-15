const { Queue } = require('bullmq');
const redisConfig = require('../config/redis');
const logRepo = require('../repositories/log.repository');

const monitorQueue = new Queue('monitor-queue', {
    connection: redisConfig,
});

async function enqueueUrlChecks() {
    try {
        const activeUrls = await logRepo.findActiveUrls();
        if (!activeUrls || activeUrls.length === 0) {
            return 0;
        }

        const jobs = activeUrls.map((urlRecord) => ({
            name: 'check-url',
            data: {
                urlId: urlRecord.url_id,
                originalUrl: urlRecord.original_url,
            },
            opts: {
                removeOnComplete: true,
                removeOnFail: 100, // Keep last 100 failed jobs for debugging
            },
        }));

        await monitorQueue.addBulk(jobs);
        console.log(`[Queue Producer] Enqueued ${jobs.length} URL checks to Redis.`);
        return jobs.length;
    } catch (err) {
        console.error('[Queue Producer Error] Failed to enqueue URL checks:', err);
        throw err;
    }
}

module.exports = {
    monitorQueue,
    enqueueUrlChecks,
};

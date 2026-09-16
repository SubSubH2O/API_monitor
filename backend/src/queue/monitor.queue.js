const { Queue } = require('bullmq');
const redisConfig = require('../config/redis');
const logRepo = require('../repositories/log.repository');

let monitorQueue = null;

function getQueue() {
    if (!monitorQueue || monitorQueue.closing) {
        monitorQueue = new Queue('monitor-queue', {
            connection: redisConfig,
        });
    }
    return monitorQueue;
}

async function enqueueUrlChecks() {
    try {
        const activeUrls = await logRepo.findActiveUrls();
        if (!activeUrls || activeUrls.length === 0) {
            return 0;
        }

        const queue = getQueue();
        const jobs = activeUrls.map((urlRecord) => ({
            name: 'check-url',
            data: {
                urlId: urlRecord.url_id,
                originalUrl: urlRecord.original_url,
                webhookUrl: urlRecord.webhook_url,
                lastStatus: urlRecord.last_status || 'UNKNOWN',
                failedChecksCount: urlRecord.failed_checks_count || 0,
            },
            opts: {
                removeOnComplete: true,
                removeOnFail: 100, // Keep last 100 failed jobs for debugging
            },
        }));

        await queue.addBulk(jobs);
        console.log(`[Queue Producer] Enqueued ${jobs.length} URL checks to Redis.`);
        return jobs.length;
    } catch (err) {
        console.error('[Queue Producer Error] Failed to enqueue URL checks:', err);
        throw err;
    }
}

async function closeQueue() {
    if (monitorQueue) {
        await monitorQueue.close();
        monitorQueue = null;
    }
}

module.exports = {
    get monitorQueue() {
        return getQueue();
    },
    getQueue,
    enqueueUrlChecks,
    closeQueue,
};

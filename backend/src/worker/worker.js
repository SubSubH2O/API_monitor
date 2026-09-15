const { Worker } = require('bullmq');
const redisConfig = require('../config/redis');
const { monitorQueue, enqueueUrlChecks } = require('../queue/monitor.queue');
const logRepo = require('../repositories/log.repository');
const { isValidUrl } = require('../utils/urlValidator');
const { checkUrlWithRetry } = require('./pinger');

let monitorWorker = null;
let monitorTimerId = null;
let cleanerTimerId = null;

/**
 * Core processing logic for an individual URL check job.
 * Validates against SSRF/DNS rebinding, sends HTTP ping, and stores telemetry in Postgres.
 */
async function processUrlCheck(urlId, originalUrl) {
    try {
        await isValidUrl(originalUrl);
        const result = await checkUrlWithRetry(originalUrl);
        await logRepo.createCheckLog(
            urlId,
            result.http_status,
            result.latency_in_ms,
            result.is_healthy,
            result.response_message
        );
        return result;
    } catch (err) {
        await logRepo.createCheckLog(
            urlId,
            null,
            0,
            false,
            (err.message || 'Validation failed').slice(0, 1000)
        );
        return { is_healthy: false, error: err.message };
    }
}

/**
 * Creates and starts the BullMQ Worker consumer.
 */
function createMonitorWorker() {
    if (monitorWorker) return monitorWorker;

    monitorWorker = new Worker(
        'monitor-queue',
        async (job) => {
            const { urlId, originalUrl } = job.data;
            return await processUrlCheck(urlId, originalUrl);
        },
        {
            connection: redisConfig,
            concurrency: 10, // Native BullMQ sliding concurrency pool
        }
    );

    monitorWorker.on('completed', (job) => {
        console.log(`[Worker Consumer] Finished job ${job.id} for URL ID: ${job.data.urlId}`);
    });

    monitorWorker.on('failed', (job, err) => {
        console.error(`[Worker Consumer] Failed job ${job?.id} for URL ID: ${job?.data?.urlId}:`, err);
    });

    return monitorWorker;
}

/**
 * Cleaner cycle to purge old logs (7-day retention policy).
 */
async function runCleanerCycle(days = 7) {
    try {
        const deletedCount = await logRepo.deleteLogsOlderThanDays(days);
        if (deletedCount > 0) {
            console.log(`[Worker Cleaner] Purged ${deletedCount} logs older than ${days} days.`);
        }
        return deletedCount;
    } catch (err) {
        console.error('[Worker Cleaner Error]', err);
    }
}

/**
 * Direct monitoring cycle (used by unit/integration tests and direct execution).
 * Queries active URLs and directly processes checks.
 */
async function runMonitoringCycle() {
    const activeUrls = await logRepo.findActiveUrls();
    if (!activeUrls || activeUrls.length === 0) return;

    for (const record of activeUrls) {
        await processUrlCheck(record.url_id, record.original_url);
    }
}

/**
 * Starts the queue scheduler, worker, and daily cleaner.
 */
function startWorker(
    monitorIntervalMs = 5 * 60 * 1000,
    cleanerIntervalMs = 24 * 60 * 60 * 1000,
    retentionDays = 7
) {
    // 1. Start BullMQ worker consumer
    createMonitorWorker();

    // 2. Dispatch initial checks & cleaner immediately
    enqueueUrlChecks().catch(console.error);
    runCleanerCycle(retentionDays).catch(console.error);

    // 3. Set recurring intervals
    monitorTimerId = setInterval(() => {
        enqueueUrlChecks().catch(console.error);
    }, monitorIntervalMs);

    cleanerTimerId = setInterval(() => {
        runCleanerCycle(retentionDays).catch(console.error);
    }, cleanerIntervalMs);

    return { monitorWorker, monitorTimerId, cleanerTimerId };
}

/**
 * Gracefully shuts down the BullMQ worker, queue, and recurring timers.
 */
async function stopWorker() {
    if (monitorTimerId) {
        clearInterval(monitorTimerId);
        monitorTimerId = null;
    }
    if (cleanerTimerId) {
        clearInterval(cleanerTimerId);
        cleanerTimerId = null;
    }
    if (monitorWorker) {
        await monitorWorker.close();
        monitorWorker = null;
    }
    await monitorQueue.close();
}

module.exports = {
    processUrlCheck,
    createMonitorWorker,
    runMonitoringCycle,
    runCleanerCycle,
    startWorker,
    stopWorker,
};
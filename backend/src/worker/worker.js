const { Worker } = require('bullmq');
const redisConfig = require('../config/redis');
const { monitorQueue, enqueueUrlChecks, closeQueue } = require('../queue/monitor.queue');
const logRepo = require('../repositories/log.repository');
const urlRepo = require('../repositories/url.repository');
const userRepo = require('../repositories/user.repository');
const webhookService = require('../services/webhook.service');
const { isValidUrl } = require('../utils/urlValidator');
const pinger = require('./pinger');

let monitorWorker = null;
let monitorTimerId = null;
let cleanerTimerId = null;

/**
 * Core processing logic for an individual URL check job.
 * Validates against SSRF/DNS rebinding, sends HTTP ping, stores telemetry,
 * and triggers state-transition webhook notifications (4xx immediate vs 5xx 2-cycle threshold).
 */
async function processUrlCheck(urlId, originalUrl, extra = {}) {
    let webhookUrl = extra.webhookUrl;
    let lastStatus = extra.lastStatus;
    let failedChecksCount = extra.failedChecksCount;

    // Fallback: If caller didn't pass state, read from database
    if (lastStatus === undefined || failedChecksCount === undefined) {
        try {
            const currentRecord = await urlRepo.getUrlById(urlId);
            if (currentRecord) {
                webhookUrl = currentRecord.webhook_url;
                lastStatus = currentRecord.last_status || 'UNKNOWN';
                failedChecksCount = currentRecord.failed_checks_count || 0;
            }
        } catch {
            lastStatus = 'UNKNOWN';
            failedChecksCount = 0;
        }
    }

    let result;
    try {
        await isValidUrl(originalUrl);
        result = await pinger.checkUrlWithRetry(originalUrl);
        await logRepo.createCheckLog(
            urlId,
            result.http_status,
            result.latency_in_ms,
            result.is_healthy,
            result.response_message
        );
    } catch (err) {
        result = {
            http_status: null,
            latency_in_ms: 0,
            is_healthy: false,
            response_message: (err.message || 'Validation failed').slice(0, 1000),
        };
        await logRepo.createCheckLog(
            urlId,
            null,
            0,
            false,
            result.response_message
        );
    }

    // Evaluate State Transitions & Webhook Alerts
    try {
        if (result.is_healthy) {
            // Recovery: Alert if previous confirmed state was DOWN
            if (lastStatus === 'DOWN' && webhookUrl) {
                await webhookService.sendWebhookAlert(webhookUrl, 'RECOVERY', {
                    originalUrl,
                    httpStatus: result.http_status,
                    responseMessage: result.response_message,
                });
            }
            await urlRepo.updateUrlStatus(urlId, 'UP', 0);
        } else {
            const newFailCount = (failedChecksCount || 0) + 1;
            const is4xx = result.http_status >= 400 && result.http_status < 500;
            const shouldAlert = is4xx || newFailCount >= 2;

            if (shouldAlert && lastStatus !== 'DOWN') {
                if (webhookUrl) {
                    await webhookService.sendWebhookAlert(webhookUrl, 'INCIDENT', {
                        originalUrl,
                        httpStatus: result.http_status,
                        responseMessage: result.response_message,
                    });
                }
                await urlRepo.updateUrlStatus(urlId, 'DOWN', newFailCount);
            } else {
                await urlRepo.updateUrlStatus(urlId, lastStatus || 'UNKNOWN', newFailCount);
            }
        }
    } catch (statusErr) {
        console.error(`[Worker State Error] Failed to update status for URL ID ${urlId}:`, statusErr);
    }

    return result;
}

/**
 * Creates and starts the BullMQ Worker consumer.
 */
function createMonitorWorker() {
    if (monitorWorker) return monitorWorker;

    monitorWorker = new Worker(
        'monitor-queue',
        async (job) => {
            const { urlId, originalUrl, webhookUrl, lastStatus, failedChecksCount } = job.data;
            return await processUrlCheck(urlId, originalUrl, { webhookUrl, lastStatus, failedChecksCount });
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
        const deletedGuests = await userRepo.deleteExpiredDemoUsers(24);
        if (deletedGuests > 0) {
            console.log(`[Worker Cleaner] Purged ${deletedGuests} expired demo users.`);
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
        await processUrlCheck(record.url_id, record.original_url, {
            webhookUrl: record.webhook_url,
            lastStatus: record.last_status,
            failedChecksCount: record.failed_checks_count,
        });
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
    await closeQueue();
}

module.exports = {
    processUrlCheck,
    createMonitorWorker,
    runMonitoringCycle,
    runCleanerCycle,
    startWorker,
    stopWorker,
};
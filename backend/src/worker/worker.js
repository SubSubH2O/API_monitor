const logRepo = require('../repositories/log.repository');
const { isValidUrl } = require('../utils/urlValidator');
const { checkUrlWithRetry } = require('./pinger');

let monitorTimerId = null;
let cleanerTimerId = null;
const MAXWORKER = 10;



async function runMonitoringCycle() {
    const activeUrls = await logRepo.findActiveUrls();
    if (!activeUrls || activeUrls.length === 0) return;

    let currentIndex = 0;
    const workerCount = Math.min(MAXWORKER, activeUrls.length);

    async function worker() {
        while (currentIndex < activeUrls.length) {
            const urlRecord = activeUrls[currentIndex++];
            try {
                await isValidUrl(urlRecord.original_url);
                const result = await checkUrlWithRetry(urlRecord.original_url);
                await logRepo.createCheckLog(
                    urlRecord.url_id, 
                    result.http_status, 
                    result.latency_in_ms, 
                    result.is_healthy, 
                    result.response_message
                );
            } catch (err) {
                await logRepo.createCheckLog(
                    urlRecord.url_id, 
                    null, 
                    0, 
                    false, 
                    (err.message || 'Validation failed').slice(0, 1000)
                );
            }
        }
    }

    const pool = Array.from({ length: workerCount }, () => worker());
    await Promise.allSettled(pool);
}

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

function startWorker(
    monitorIntervalMs = 5 * 60 * 1000, 
    cleanerIntervalMs = 24 * 60 * 60 * 1000,
    retentionDays = 7
) {
    runMonitoringCycle().catch(console.error);
    runCleanerCycle(retentionDays).catch(console.error);

    monitorTimerId = setInterval(() => {
        runMonitoringCycle().catch(console.error);
    }, monitorIntervalMs);

    cleanerTimerId = setInterval(() => {
        runCleanerCycle(retentionDays).catch(console.error);
    }, cleanerIntervalMs);

    return { monitorTimerId, cleanerTimerId };
}

function stopWorker() {
    if (monitorTimerId) {
        clearInterval(monitorTimerId);
        monitorTimerId = null;
    }
    if (cleanerTimerId) {
        clearInterval(cleanerTimerId);
        cleanerTimerId = null;
    }
}

module.exports = {
    runMonitoringCycle,
    runCleanerCycle,
    startWorker,
    stopWorker
};
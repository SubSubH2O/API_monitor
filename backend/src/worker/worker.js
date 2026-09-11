const logRepo = require('../repositories/log.repository');
const { isValidUrl } = require('../utils/urlValidator');
const { checkUrlWithRetry } = require('./pinger');

let timerId = null;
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

function startWorker(intervalMs = 5 * 60 * 1000) {
    runMonitoringCycle().catch(console.error);
    timerId = setInterval(() => {
        runMonitoringCycle().catch(console.error);
    }, intervalMs);

    return timerId;
}

function stopWorker() {
    if (timerId) {
        clearInterval(timerId);
        timerId = null;
    }
}

module.exports = {
    runMonitoringCycle,
    startWorker,
    stopWorker
};
const logRepo = require('../repositories/log.repository');
const { isValidUrl } = require('../utils/urlValidator');
const { checkUrlWithRetry } = require('./pinger');

let timerId = null;


async function runMonitoringCycle() {
    let activeUrls;
    activeUrls = await logRepo.findActiveUrls();

    await Promise.allSettled(activeUrls.map(async (urlRecord) => {
        try {
            await isValidUrl(urlRecord.original_url)
            const result = await checkUrlWithRetry(urlRecord.original_url);
            await logRepo.createCheckLog(urlRecord.url_id, result.http_status, result.latency_in_ms, result.is_healthy, result.response_message);
        } catch (err) {
            await logRepo.createCheckLog(urlRecord.url_id, null, 0, false, (err.message || 'Validation failed').slice(0, 1000));
        }
    }));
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
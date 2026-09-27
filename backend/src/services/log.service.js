const logRepo = require('../repositories/log.repository');
const urlRepo = require('../repositories/url.repository')
const AppError = require('../utils/AppError');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getUrlLogs(urlId, userId, limit = 50) {
    const parsedId = parseInt(urlId, 10);
    if (isNaN(parsedId) || parsedId <= 0) {
        throw new AppError('Invalid URL ID', 400);
    }
    const url = await urlRepo.getUrlByIdAndUserId(parsedId, userId);
    if (!url) {
        throw new AppError('URL not found', 404);
    }
    const logs = await logRepo.getLogsByUrlAndUser(parsedId, userId, limit);
    return {
        "url_id": parsedId,
        logs
    };
}


async function getLogByUuid(urlId, userId, checkId) {
    const parsedId = parseInt(urlId, 10);
    if (isNaN(parsedId) || parsedId <= 0) {
        throw new AppError('Invalid URL ID', 400);
    }
    if (!checkId || typeof checkId !== 'string' || !UUID_REGEX.test(checkId.trim())) {
        throw new AppError('Invalid Check Log UUID format', 400);
    }
    const log = await logRepo.getLogByUuidAndUser(parsedId, userId, checkId.trim());
    if (!log) {
        throw new AppError('URL not found', 404);
    }
    return log;
}

module.exports = {
    getUrlLogs,
    getLogByUuid
};
const logRepo = require('../repositories/log.repository');
const urlRepo = require('../repositories/url.repository')
const AppError = require('../utils/AppError');

async function getUrlLogs(urlId, userId) {
    const url = await urlRepo.getUrlByIdAndUserId(urlId, userId);
    if (!url) {
        throw new AppError('URL not found', 404);
    }
    const logs = await logRepo.getLogsByUrlAndUser(urlId, userId);
    return {
        "url_id": parseInt(urlId, 10),
        logs
    };
}


async function getLogByUuid(urlId, userId, checkId) {
    const log = await logRepo.getLogByUuidAndUser(urlId, userId, checkId);
    if (!log) {
        throw new AppError('URL not found', 404);
    }
    return log;
}

module.exports = {
    getUrlLogs,
    getLogByUuid
};
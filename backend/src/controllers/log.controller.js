const logService = require('../services/log.service')

async function getUrlLogs(req, res, next) {
    try {
        const urlId = req.params.id;
        const userId = req.user.user_id;
        const limit = req.query.limit || 50;
    
        const logs = await logService.getUrlLogs(urlId, userId, limit);

        return res.status(200).json(logs);
    } catch (err) {
        next(err);
    }
}

async function getLogByUuid(req, res, next) {
    try {
        const urlId = req.params.id;
        const userId = req.user.user_id;
        const checkId = req.params.uuid;

        const log = await logService.getLogByUuid(urlId, userId, checkId);

        return res.status(200).json(log);
    } catch (err) {
        next(err);
    }
}

module.exports = {
    getUrlLogs,
    getLogByUuid
}

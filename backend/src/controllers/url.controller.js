const urlService = require('../services/url.service');

async function createUrl(req, res, next) {
    try {
        const userId = req.user.user_id;
        const { original_url, check_interval, webhook_url } = req.body;
        const newUrl = await urlService.createUrl(userId, original_url, check_interval, webhook_url);
        return res.status(201).json(newUrl);
    } catch (err) {
        next(err);
    }
}

async function getUrls(req, res, next) {
    try {
        const userId = req.user.user_id;
        const urls = await urlService.getUserUrls(userId);
        return res.status(200).json(urls);
    } catch (err) {
        next(err);
    }
}

async function toggleUrlPause(req, res, next) {
    try {
        const userId = req.user.user_id;
        const urlId = req.params.id;
        const { paused } = req.body;
        const updatedUrl = await urlService.toggleUrlPause(urlId, userId, paused);
        return res.status(200).json(updatedUrl);
    } catch (err) {
        next(err);
    }
}

async function deleteUrl(req, res, next) {
    try {
        const userId = req.user.user_id;
        const urlId = req.params.id;
        const result = await urlService.deleteUrl(urlId, userId);
        return res.status(200).json(result);
    } catch (err) {
        next(err);
    }
}

module.exports = {
    createUrl,
    getUrls,
    toggleUrlPause,
    deleteUrl
};
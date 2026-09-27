const urlRepo = require('../repositories/url.repository');
const AppError = require('../utils/AppError');
const { isValidUrl } = require('../utils/urlValidator');

async function createUrl(user_id, original_url, check_interval, webhook_url = null) {
    if (!original_url) {
        throw new AppError('URL is required', 400);
    }
    await isValidUrl(original_url);

    if (webhook_url) {
        await isValidUrl(webhook_url);
    }

    const newUrl = await urlRepo.createUrl(user_id, original_url, 300, webhook_url || null);
    return newUrl;
}

async function getUserUrls(userId) {
    const urls = await urlRepo.getUrlsByUserId(userId);
    return urls;
}

async function toggleUrlPause(urlId, userId, paused) {
    const parsedId = parseInt(urlId, 10);
    if (isNaN(parsedId) || parsedId <= 0) {
        throw new AppError('Invalid URL ID', 400);
    }
    if (typeof paused !== 'boolean') {
        throw new AppError('Paused must be a boolean value', 400);
    }
    const updatedUrl = await urlRepo.updateUrlPaused(parsedId, userId, paused);
    if (!updatedUrl) {
        throw new AppError('URL not found or you do not have permission to update it', 404);
    }
    return updatedUrl;
}

async function deleteUrl(urlId, userId) {
    const parsedId = parseInt(urlId, 10);
    if (isNaN(parsedId) || parsedId <= 0) {
        throw new AppError('Invalid URL ID', 400);
    }
    const deletedUrl = await urlRepo.deleteUrl(parsedId, userId);
    if (!deletedUrl) {
        throw new AppError('URL not found or you do not have permission to delete it', 404);
    }
    return {message: 'URL deleted successfully'};
}

module.exports = {
    createUrl,
    getUserUrls,
    toggleUrlPause,
    deleteUrl
};
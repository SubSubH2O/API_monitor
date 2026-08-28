const urlRepo = require('../repositories/url.repository');
const AppError = require('../utils/AppError');
const { isValidUrl } = require('../utils/urlValidator');

async function createUrl(user_id, original_url, check_interval) {
    if (!original_url) {
        throw new AppError('URL is required', 400);
    }
    let urlCount;
    urlCount = await urlRepo.countUrlsByUserId(user_id);
    if (urlCount >= 2) {
        throw new AppError('URL limit reached. You can only create up to 2 URLs.', 403);
    }
    const validUrl = await isValidUrl(original_url);
    const newUrl = await urlRepo.createUrl(user_id, original_url, 300);
    return newUrl;
}

async function getUserUrls(userId) {
    const urls = await urlRepo.getUrlsByUserId(userId);
    return urls;
}

async function toggleUrlPause(urlId, userId, paused) {
    if (typeof paused !== 'boolean') {
        throw new AppError('Paused must be a boolean value', 400);
    }
    const updatedUrl = await urlRepo.updateUrlPaused(urlId, userId, paused);
    if (!updatedUrl) {
        throw new AppError('URL not found or you do not have permission to update it', 404);
    }
    return updatedUrl;
}

async function deleteUrl(urlId, userId) {
    const deletedUrl = await urlRepo.deleteUrl(urlId, userId);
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
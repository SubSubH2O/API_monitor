const { URL } = require('url');
const dns = require('dns').promises;
const ipaddr = require('ipaddr.js');
const AppError = require('./AppError');

function isPrivateIP(ip) {
    const range = ipaddr.parse(ip).range();
    if (['loopback', 'private', 'linkLocal', 'uniqueLocal', 'reserved', 'unspecified'].includes(range)) {
        return true;
    }
    return false;
}



async function isValidUrl(url) {
    let parsedUrl;
    try {   
        parsedUrl = new URL(url);
    } catch (err) {
        throw new AppError('Invalid URL format', 400);
    }

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new AppError('Invalid URL protocol', 400);
    }

    try {
        const { address } = await dns.lookup(parsedUrl.hostname);
    
        if (isPrivateIP(address)) {
            throw new AppError('URL points to a private IP address', 400);
        }
    } catch (err) {
        if (err.statusCode) throw err;
        throw new AppError('Unable to resolve host or domain does not exist', 400);
    }
}

module.exports = {
    isValidUrl,
    isPrivateIP,
}
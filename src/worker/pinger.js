const AppError = require('../utils/AppError')

async function pingOnce(url) {
    const startTime = Date.now();

    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
        const latency_in_ms = Date.now() - startTime;

        let response_message = null;
        if (!response.ok) {
            try {
                const rawText = await response.text();
                response_message = rawText.slice(0, 1000)
            } catch(err) {
                response_message = response.statusText;
            }
        }
        
        const body = {
            url,
            http_status: response.status,
            latency_in_ms: latency_in_ms,
            is_healthy: response.ok,
            response_message
        }
        
        return body;
    } catch (err) {
        const latency_in_ms = Date.now() - startTime;
        const isTimeout = err.name === 'TimeoutError';
    return {
        http_status: isTimeout ? 504 : null,
        latency_in_ms,
        is_healthy: false,
        response_message: isTimeout 
            ? 'Request timed out after 10000ms' 
            : err.message.slice(0, 1000)
        };  
    }
}

async function checkUrlWithRetry(url) {
    const maxAttempt = 3;
    let result;

    for (let i = 0; i < maxAttempt; i++) {
        result = await pingOnce(url);

        const isTransientError = result.http_status === null || result.http_status >= 500;

        if(!isTransientError) {
            return result;
        }
        
        await new Promise(resolve => setTimeout(resolve, 2000));
    }
    return result;

}


module.exports = {pingOnce, checkUrlWithRetry};
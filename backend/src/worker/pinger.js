const AppError = require('../utils/AppError');
const { isValidUrl } = require('../utils/urlValidator');

const MAX_REDIRECTS = 3;
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

async function pingOnce(initialUrl) {
    const startTime = Date.now();
    let currentUrl = initialUrl;
    let redirectCount = 0;

    try {
        while (true) {
            const response = await fetch(currentUrl, {
                redirect: 'manual',
                signal: AbortSignal.timeout(10000)
            });

            if (REDIRECT_STATUS_CODES.has(response.status)) {
                if (redirectCount >= MAX_REDIRECTS) {
                    throw new Error(`Exceeded maximum redirect limit of ${MAX_REDIRECTS}`);
                }

                const location = response.headers.get('location');
                if (!location) {
                    const latency_in_ms = Date.now() - startTime;
                    return {
                        url: initialUrl,
                        http_status: response.status,
                        latency_in_ms,
                        is_healthy: false,
                        response_message: `Redirect ${response.status} missing Location header`
                    };
                }

                const nextUrl = new URL(location, currentUrl).href;

                // Validate every redirect hop against private IP & SSRF
                await isValidUrl(nextUrl);

                currentUrl = nextUrl;
                redirectCount++;
                continue;
            }

            const latency_in_ms = Date.now() - startTime;
            let response_message = null;
            if (!response.ok) {
                try {
                    const rawText = await response.text();
                    response_message = rawText.slice(0, 1000);
                } catch(err) {
                    response_message = response.statusText;
                }
            }
            
            const body = {
                url: initialUrl,
                http_status: response.status,
                latency_in_ms: latency_in_ms,
                is_healthy: response.ok,
                response_message
            };
            
            return body;
        }
    } catch (err) {
        const latency_in_ms = Date.now() - startTime;
        const isTimeout = err.name === 'TimeoutError';
        return {
            url: initialUrl,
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
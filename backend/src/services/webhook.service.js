/**
 * Webhook Service: Handles dispatching outbound alert payloads to external webhooks
 * (Discord, Slack, or custom HTTP servers) with strict timeout and error safety.
 */

const { isValidUrl } = require('../utils/urlValidator');

async function sendWebhookAlert(webhookUrl, eventType, data = {}) {
    if (!webhookUrl || typeof webhookUrl !== 'string') {
        return false;
    }

    try {
        await isValidUrl(webhookUrl);
    } catch (valErr) {
        console.warn(`[Webhook Blocked] Refusing to send webhook to invalid/private URL: ${webhookUrl} (${valErr.message})`);
        return false;
    }

    const isIncident = eventType === 'INCIDENT';
    const statusText = data.httpStatus 
        ? `HTTP ${data.httpStatus}` 
        : (data.responseMessage || 'Network / Timeout Error');
    const title = isIncident ? '🚨 API OUTAGE ALERT' : '✅ API RECOVERED';
    const description = isIncident
        ? `Target endpoint **${data.originalUrl}** has entered a DOWN state.\nStatus: \`${statusText}\``
        : `Target endpoint **${data.originalUrl}** is back ONLINE.\nStatus: \`${statusText}\``;

    // Payload formatted for both Discord/Slack embeds and standard JSON receivers
    const payload = {
        content: `${isIncident ? '🚨' : '✅'} **${eventType}**: ${data.originalUrl} (${statusText})`,
        embeds: [
            {
                title,
                description,
                color: isIncident ? 0xef4444 : 0x10b981,
                fields: [
                    { name: 'Target URL', value: data.originalUrl || 'N/A', inline: true },
                    { name: 'Status', value: String(data.httpStatus || 'ERR'), inline: true },
                    { name: 'Timestamp', value: new Date().toISOString(), inline: false },
                ],
            },
        ],
        event: eventType,
        target_url: data.originalUrl,
        http_status: data.httpStatus || null,
        error_message: data.responseMessage || null,
        timestamp: new Date().toISOString(),
        allowed_mentions: {
            parse: [], // Disallow @everyone, @here, and role mention ping abuse on Discord
        },
    };

    try {
        const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'Mini-API-Monitor-Webhook/1.0',
            },
            body: JSON.stringify(payload),
            redirect: 'error',
            signal: AbortSignal.timeout(5000), // 5s timeout prevents worker starvation
        });

        if (!response.ok) {
            console.warn(`[Webhook Warning] Remote returned HTTP ${response.status} for ${webhookUrl}`);
        }
        return true;
    } catch (err) {
        console.error(`[Webhook Error] Failed to deliver alert to ${webhookUrl}:`, err.message);
        return false;
    }
}

module.exports = {
    sendWebhookAlert,
};

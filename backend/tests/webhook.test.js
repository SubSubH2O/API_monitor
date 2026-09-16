const db = require('../src/config/db');
const userRepo = require('../src/repositories/user.repository');
const urlRepo = require('../src/repositories/url.repository');
const pinger = require('../src/worker/pinger');
const webhookService = require('../src/services/webhook.service');
const { processUrlCheck, stopWorker } = require('../src/worker/worker');

describe('Webhook Incident & Recovery Alerting Engine', () => {
    let testUserId;
    let urlWithWebhookId;
    let urlWithoutWebhookId;
    const testEmail = 'webhook_test@example.com';
    const mockWebhookUrl = 'https://discord.com/api/webhooks/test/123';

    let webhookSpy;
    let pingerSpy;

    beforeAll(async () => {
        // Clean previous test state
        await db.query('DELETE FROM users WHERE email = $1', [testEmail]);

        // Create test user
        const user = await userRepo.createUser({
            username: 'webhook_user',
            email: testEmail,
            password_hash: 'secret_hash',
        });
        testUserId = user.user_id;

        // Create 1 URL with webhook and 1 URL without webhook
        const url1 = await urlRepo.createUrl(testUserId, 'https://example.com/api', 300, mockWebhookUrl);
        urlWithWebhookId = url1.url_id;

        const url2 = await urlRepo.createUrl(testUserId, 'https://example.com/health', 300, null);
        urlWithoutWebhookId = url2.url_id;
    });

    afterAll(async () => {
        await stopWorker();
        await db.query('DELETE FROM users WHERE email = $1', [testEmail]);
        await db.pool.end();
    });

    beforeEach(() => {
        webhookSpy = jest.spyOn(webhookService, 'sendWebhookAlert').mockResolvedValue(true);
    });

    afterEach(() => {
        if (webhookSpy) webhookSpy.mockRestore();
        if (pingerSpy) pingerSpy.mockRestore();
    });

    it('1. should immediately fire INCIDENT webhook on 4xx client errors (check 1)', async () => {
        pingerSpy = jest.spyOn(pinger, 'checkUrlWithRetry').mockResolvedValue({
            http_status: 404,
            latency_in_ms: 25,
            is_healthy: false,
            response_message: 'HTTP error 404 Not Found',
        });

        // First check with 404
        await processUrlCheck(urlWithWebhookId, 'https://example.com/api', {
            webhookUrl: mockWebhookUrl,
            lastStatus: 'UNKNOWN',
            failedChecksCount: 0,
        });

        // 4xx must trigger immediately
        expect(webhookSpy).toHaveBeenCalledTimes(1);
        expect(webhookSpy).toHaveBeenCalledWith(
            mockWebhookUrl,
            'INCIDENT',
            expect.objectContaining({ httpStatus: 404 })
        );

        // Verify database state updated
        const updated = await urlRepo.getUrlById(urlWithWebhookId);
        expect(updated.last_status).toBe('DOWN');
        expect(updated.failed_checks_count).toBe(1);
    });

    it('2. should NOT fire alert on the first 5xx failure (waiting for 2-cycle confirmation)', async () => {
        // Reset state to UP
        await urlRepo.updateUrlStatus(urlWithWebhookId, 'UP', 0);

        pingerSpy = jest.spyOn(pinger, 'checkUrlWithRetry').mockResolvedValue({
            http_status: 500,
            latency_in_ms: 120,
            is_healthy: false,
            response_message: 'HTTP error 500 Internal Server Error',
        });

        // Check 1: First 500 failure
        await processUrlCheck(urlWithWebhookId, 'https://example.com/api', {
            webhookUrl: mockWebhookUrl,
            lastStatus: 'UP',
            failedChecksCount: 0,
        });

        // Alert should NOT be sent on first 5xx check
        expect(webhookSpy).not.toHaveBeenCalled();

        const stateAfterCheck1 = await urlRepo.getUrlById(urlWithWebhookId);
        expect(stateAfterCheck1.last_status).toBe('UP');
        expect(stateAfterCheck1.failed_checks_count).toBe(1);
    });

    it('3. should fire INCIDENT alert on the SECOND consecutive 5xx failure', async () => {
        pingerSpy = jest.spyOn(pinger, 'checkUrlWithRetry').mockResolvedValue({
            http_status: 500,
            latency_in_ms: 110,
            is_healthy: false,
            response_message: 'HTTP error 500 Internal Server Error',
        });

        // Check 2: Second consecutive 500 failure
        await processUrlCheck(urlWithWebhookId, 'https://example.com/api', {
            webhookUrl: mockWebhookUrl,
            lastStatus: 'UP',
            failedChecksCount: 1,
        });

        // Alert must fire on second failure
        expect(webhookSpy).toHaveBeenCalledTimes(1);
        expect(webhookSpy).toHaveBeenCalledWith(
            mockWebhookUrl,
            'INCIDENT',
            expect.objectContaining({ httpStatus: 500 })
        );

        const stateAfterCheck2 = await urlRepo.getUrlById(urlWithWebhookId);
        expect(stateAfterCheck2.last_status).toBe('DOWN');
        expect(stateAfterCheck2.failed_checks_count).toBe(2);
    });

    it('4. should NOT send repeated alerts while the API remains DOWN (preventing alert storms)', async () => {
        pingerSpy = jest.spyOn(pinger, 'checkUrlWithRetry').mockResolvedValue({
            http_status: 500,
            latency_in_ms: 115,
            is_healthy: false,
            response_message: 'HTTP error 500 Internal Server Error',
        });

        // Check 3: Third consecutive failure, but already DOWN
        await processUrlCheck(urlWithWebhookId, 'https://example.com/api', {
            webhookUrl: mockWebhookUrl,
            lastStatus: 'DOWN',
            failedChecksCount: 2,
        });

        // Must NOT fire repeat alert
        expect(webhookSpy).not.toHaveBeenCalled();

        const stateAfterCheck3 = await urlRepo.getUrlById(urlWithWebhookId);
        expect(stateAfterCheck3.last_status).toBe('DOWN');
        expect(stateAfterCheck3.failed_checks_count).toBe(3);
    });

    it('5. should fire RECOVERY alert when a DOWN monitor returns 200 OK', async () => {
        pingerSpy = jest.spyOn(pinger, 'checkUrlWithRetry').mockResolvedValue({
            http_status: 200,
            latency_in_ms: 30,
            is_healthy: true,
            response_message: null,
        });

        // Check 4: Service recovers
        await processUrlCheck(urlWithWebhookId, 'https://example.com/api', {
            webhookUrl: mockWebhookUrl,
            lastStatus: 'DOWN',
            failedChecksCount: 3,
        });

        // Must fire recovery alert
        expect(webhookSpy).toHaveBeenCalledTimes(1);
        expect(webhookSpy).toHaveBeenCalledWith(
            mockWebhookUrl,
            'RECOVERY',
            expect.objectContaining({ httpStatus: 200 })
        );

        const stateAfterRecovery = await urlRepo.getUrlById(urlWithWebhookId);
        expect(stateAfterRecovery.last_status).toBe('UP');
        expect(stateAfterRecovery.failed_checks_count).toBe(0);
    });

    it('6. should silently track state without errors when no webhook_url is configured', async () => {
        pingerSpy = jest.spyOn(pinger, 'checkUrlWithRetry').mockResolvedValue({
            http_status: 404,
            latency_in_ms: 20,
            is_healthy: false,
            response_message: 'Not Found',
        });

        // Check monitor with NULL webhook_url
        await processUrlCheck(urlWithoutWebhookId, 'https://example.com/health', {
            webhookUrl: null,
            lastStatus: 'UP',
            failedChecksCount: 0,
        });

        // No webhook called, no errors thrown
        expect(webhookSpy).not.toHaveBeenCalled();

        const state = await urlRepo.getUrlById(urlWithoutWebhookId);
        expect(state.last_status).toBe('DOWN');
        expect(state.failed_checks_count).toBe(1);
    });
});

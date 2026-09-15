const db = require('../src/config/db');
const userRepo = require('../src/repositories/user.repository');
const urlRepo = require('../src/repositories/url.repository');
const pinger = require('../src/worker/pinger');
const { monitorQueue, enqueueUrlChecks } = require('../src/queue/monitor.queue');
const { createMonitorWorker, stopWorker } = require('../src/worker/worker');

describe('BullMQ Queue & Distributed Worker Integration', () => {
    let testUserId;
    let activeUrlId;
    let pingerSpy;
    const testQueueEmail = 'queue_test@example.com';

    beforeAll(async () => {
        // 1. Mock the network pinger for fast, deterministic unit testing
        pingerSpy = jest.spyOn(pinger, 'checkUrlWithRetry').mockResolvedValue({
            http_status: 200,
            latency_in_ms: 18,
            is_healthy: true,
            response_message: null,
        });

        // 2. Clean previous test runs
        await db.query('DELETE FROM users WHERE email = $1', [testQueueEmail]);

        // 3. Seed user and URL
        const user = await userRepo.createUser({
            username: 'queue_user',
            email: testQueueEmail,
            password_hash: 'hashed_secret',
        });
        testUserId = user.user_id;

        const url = await urlRepo.createUrl(testUserId, 'https://example.com', 300);
        activeUrlId = url.url_id;

        // 4. Drain any residual jobs in Redis queue
        await monitorQueue.drain();
    }, 15000);

    afterAll(async () => {
        pingerSpy.mockRestore();
        await stopWorker();
        await db.query('DELETE FROM users WHERE email = $1', [testQueueEmail]);
        await db.pool.end();
    }, 15000);

    it('should enqueue active URLs to Redis and have BullMQ Worker process them into Postgres', async () => {
        // 1. Start BullMQ worker consumer
        const worker = createMonitorWorker();

        // 2. Wrap worker completion in a Promise to wait specifically for our URL
        const jobCompletedPromise = new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error('Timed out waiting for BullMQ worker to process job'));
            }, 10000);

            const listener = (job) => {
                if (job.data && job.data.urlId === activeUrlId) {
                    clearTimeout(timeout);
                    worker.off('completed', listener);
                    resolve(job);
                }
            };
            worker.on('completed', listener);
        });

        // 3. Dispatch jobs via Producer
        const enqueuedCount = await enqueueUrlChecks();
        expect(enqueuedCount).toBeGreaterThanOrEqual(1);

        // 4. Await Worker processing
        const completedJob = await jobCompletedPromise;
        expect(completedJob.data.urlId).toBe(activeUrlId);

        // 5. Verify Postgres received the check_log
        const logRes = await db.query(
            'SELECT * FROM check_logs WHERE url_id = $1 ORDER BY checked_at DESC LIMIT 1',
            [activeUrlId]
        );

        expect(logRes.rows.length).toBe(1);
        expect(logRes.rows[0].http_status).toBe(200);
        expect(logRes.rows[0].is_healthy).toBe(true);
    }, 15000);
});

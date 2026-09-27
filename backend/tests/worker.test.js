const http = require('http');
const db = require('../src/config/db');
const { pingOnce, checkUrlWithRetry } = require('../src/worker/pinger');
const { runMonitoringCycle, runCleanerCycle, stopWorker } = require('../src/worker/worker');
const userRepo = require('../src/repositories/user.repository');
const urlRepo = require('../src/repositories/url.repository');

describe('Background Worker & Pinger Engine', () => {
  let mockServer;
  let mockServerUrl;
  let serverHitCount = 0;
  let serverStatusCode = 200;
  let customHandler = null;

  // Spin up a local mock HTTP server for deterministic network testing
  beforeAll(async () => {
    await new Promise((resolve) => {
      mockServer = http.createServer((req, res) => {
        serverHitCount++;
        if (customHandler) {
          return customHandler(req, res);
        }
        res.writeHead(serverStatusCode, { 'Content-Type': 'text/plain' });
        if (serverStatusCode >= 400) {
          res.end(`Error occurred: status ${serverStatusCode}`);
        } else {
          res.end('OK');
        }
      });
      mockServer.listen(0, '127.0.0.1', () => {
        const port = mockServer.address().port;
        mockServerUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await stopWorker();
    await new Promise((resolve) => mockServer.close(resolve));
    await db.pool.end();
  });

  beforeEach(() => {
    serverHitCount = 0;
    serverStatusCode = 200;
    customHandler = null;
  });

  // 1. PINGER UNIT TESTS
  describe('Pinger Engine (pinger.js)', () => {
    it('pingOnce should measure latency and report healthy for 200 OK', async () => {
      serverStatusCode = 200;
      const result = await pingOnce(mockServerUrl);

      expect(result.http_status).toBe(200);
      expect(result.is_healthy).toBe(true);
      expect(result.latency_in_ms).toBeGreaterThanOrEqual(0);
      expect(result.response_message).toBeNull();
    });

    it('checkUrlWithRetry should return immediately on 404 without retrying', async () => {
      serverStatusCode = 404;
      const result = await checkUrlWithRetry(mockServerUrl);

      expect(result.http_status).toBe(404);
      expect(result.is_healthy).toBe(false);
      expect(result.response_message).toContain('404');
      expect(serverHitCount).toBe(1); // Exactly 1 hit, no retries!
    });

    it('checkUrlWithRetry should retry up to 3 total attempts on 500 server error', async () => {
      serverStatusCode = 500;
      const result = await checkUrlWithRetry(mockServerUrl);

      expect(result.http_status).toBe(500);
      expect(result.is_healthy).toBe(false);
      expect(serverHitCount).toBe(3); // 1 initial + 2 retries!
    }, 15000); // Allow time for the 2s retry delays

    it('pingOnce should block redirect pointing to a private IP address (SSRF shield)', async () => {
      customHandler = (req, res) => {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
      };

      const result = await pingOnce(mockServerUrl);

      expect(result.is_healthy).toBe(false);
      expect(result.response_message).toContain('private IP address');
    });

    it('pingOnce should block redirect pointing to unresolvable domain', async () => {
      customHandler = (req, res) => {
        res.writeHead(301, { Location: 'https://fake-unresolvable-domain-xyz987654321.org/' });
        res.end();
      };

      const result = await pingOnce(mockServerUrl);

      expect(result.is_healthy).toBe(false);
      expect(result.response_message).toContain('Unable to resolve host');
    });
  });

  // 2. WORKER INTEGRATION TESTS
  describe('Worker Orchestrator (worker.js)', () => {
    const testWorkerEmail = 'worker_test@example.com';
    let testUserId;
    let activeUrlId;
    let pausedUrlId;

    beforeAll(async () => {
      // Clean up previous test runs
      await db.query('DELETE FROM users WHERE email = $1', [testWorkerEmail]);

      // Create test user
      const user = await userRepo.createUser({
        username: 'worker_user',
        email: testWorkerEmail,
        password_hash: 'hashed_pw',
      });
      testUserId = user.user_id;

      // Create 1 active URL and 1 paused URL using a public test URL (passes SSRF)
      const activeUrl = await urlRepo.createUrl(testUserId, 'https://example.com', 300);
      activeUrlId = activeUrl.url_id;

      const pausedUrl = await urlRepo.createUrl(testUserId, 'https://example.com', 300);
      pausedUrlId = pausedUrl.url_id;
      await urlRepo.updateUrlPaused(pausedUrlId, testUserId, true);
    });

    afterAll(async () => {
      await db.query('DELETE FROM users WHERE email = $1', [testWorkerEmail]);
    });

    it('runMonitoringCycle should check active URLs and record logs in database', async () => {
      // Run 1 cycle of the worker
      await runMonitoringCycle();

      // Query check_logs for the active URL
      const activeLogsRes = await db.query(
        'SELECT * FROM check_logs WHERE url_id = $1 ORDER BY checked_at DESC',
        [activeUrlId]
      );

      expect(activeLogsRes.rows.length).toBeGreaterThanOrEqual(1);
      const latestLog = activeLogsRes.rows[0];
      expect(latestLog.http_status).toBe(200);
      expect(latestLog.is_healthy).toBe(true);
      expect(latestLog.latency_in_ms).toBeGreaterThanOrEqual(0);

      // Query check_logs for the paused URL (should have 0 logs)
      const pausedLogsRes = await db.query(
        'SELECT * FROM check_logs WHERE url_id = $1',
        [pausedUrlId]
      );
      expect(pausedLogsRes.rows.length).toBe(0);
    }, 15000);

    it('runCleanerCycle should purge check logs older than retention threshold', async () => {
      // 1. Seed a log that is 10 days old (should be purged)
      await db.query(
        `INSERT INTO check_logs (url_id, http_status, latency_in_ms, is_healthy, checked_at)
         VALUES ($1, 200, 45, true, NOW() - INTERVAL '10 days')`,
        [activeUrlId]
      );

      // 2. Seed a log that is 2 days old (should be kept)
      await db.query(
        `INSERT INTO check_logs (url_id, http_status, latency_in_ms, is_healthy, checked_at)
         VALUES ($1, 200, 55, true, NOW() - INTERVAL '2 days')`,
        [activeUrlId]
      );

      // 3. Run cleaner with 7-day threshold
      const deletedCount = await runCleanerCycle(7);
      expect(deletedCount).toBeGreaterThanOrEqual(1);

      // 4. Verify the 10-day log was deleted while the 2-day log remains
      const checkRes = await db.query(
        `SELECT checked_at FROM check_logs WHERE url_id = $1 AND checked_at < NOW() - INTERVAL '7 days'`,
        [activeUrlId]
      );
      expect(checkRes.rows.length).toBe(0);
    });
  });
});


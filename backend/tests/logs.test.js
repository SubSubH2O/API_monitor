const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');
const userRepo = require('../src/repositories/user.repository');
const urlRepo = require('../src/repositories/url.repository');
const logRepo = require('../src/repositories/log.repository');

describe('Check Logs API (/api/urls/:id/logs)', () => {
  const userA = {
    username: 'log_user_a',
    email: 'log_user_a@example.com',
    password: 'password123A',
  };

  const userB = {
    username: 'log_user_b',
    email: 'log_user_b@example.com',
    password: 'password123B',
  };

  let tokenA;
  let tokenB;
  let urlAId;
  let checkLog1Id;
  let checkLog2Id;

  beforeAll(async () => {
    // 1. Clean up stale test data
    await db.query('DELETE FROM users WHERE email IN ($1, $2)', [userA.email, userB.email]);

    // 2. Register & Login User A
    await request(app).post('/api/auth/register').send(userA);
    const loginA = await request(app).post('/api/auth/login').send({
      email: userA.email,
      password: userA.password,
    });
    tokenA = loginA.body.token;

    // 3. Register & Login User B
    await request(app).post('/api/auth/register').send(userB);
    const loginB = await request(app).post('/api/auth/login').send({
      email: userB.email,
      password: userB.password,
    });
    tokenB = loginB.body.token;

    // 4. Create a URL for User A
    const userARecord = await userRepo.findUserByEmail(userA.email);
    const urlRecord = await urlRepo.createUrl(userARecord.user_id, 'https://example.com/api', 60);
    urlAId = urlRecord.url_id;

    // 5. Seed 2 check logs for User A's URL
    const log1 = await logRepo.createCheckLog(urlAId, 200, 115, true, null);
    checkLog1Id = log1.check_id;

    const log2 = await logRepo.createCheckLog(urlAId, 500, 420, false, 'Internal Server Error: DB connection failed');
    checkLog2Id = log2.check_id;
  });

  afterAll(async () => {
    await db.query('DELETE FROM users WHERE email IN ($1, $2)', [userA.email, userB.email]);
    await db.pool.end();
  });

  // 1. GET ALL LOGS FOR A URL
  describe('GET /api/urls/:id/logs', () => {
    it('should return all logs for User A URL (200)', async () => {
      const res = await request(app)
        .get(`/api/urls/${urlAId}/logs`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('url_id', urlAId);
      expect(Array.isArray(res.body.logs)).toBe(true);
      expect(res.body.logs.length).toBe(2);

      const firstLog = res.body.logs[0];
      expect(firstLog).toHaveProperty('check_id');
      expect(firstLog).toHaveProperty('http_status');
      expect(firstLog).toHaveProperty('latency_in_ms');
      expect(firstLog).toHaveProperty('is_healthy');
      expect(firstLog).toHaveProperty('checked_at');
    });

    it('should respect custom limit query parameter (200)', async () => {
      const res = await request(app)
        .get(`/api/urls/${urlAId}/logs?limit=1`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.logs.length).toBe(1);
    });

    it('should reject unauthenticated request (401)', async () => {
      const res = await request(app).get(`/api/urls/${urlAId}/logs`);

      expect(res.status).toBe(401);
    });

    it('IDOR Check: User B cannot access User A logs (404)', async () => {
      const res = await request(app)
        .get(`/api/urls/${urlAId}/logs`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('error');
    });

    it('should return 404 for non-existent URL ID', async () => {
      const res = await request(app)
        .get('/api/urls/999999/logs')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(404);
    });
  });

  // 2. GET SPECIFIC LOG BY UUID
  describe('GET /api/urls/:id/logs/:uuid', () => {
    it('should return the specific check log details for User A (200)', async () => {
      const res = await request(app)
        .get(`/api/urls/${urlAId}/logs/${checkLog2Id}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.check_id).toBe(checkLog2Id);
      expect(res.body.url_id).toBe(urlAId);
      expect(res.body.http_status).toBe(500);
      expect(res.body.is_healthy).toBe(false);
      expect(res.body.response_message).toBe('Internal Server Error: DB connection failed');
      expect(res.body.latency_in_ms).toBe(420);
    });

    it('should reject unauthenticated request (401)', async () => {
      const res = await request(app).get(`/api/urls/${urlAId}/logs/${checkLog1Id}`);

      expect(res.status).toBe(401);
    });

    it('IDOR Check: User B cannot view User A specific check log (404)', async () => {
      const res = await request(app)
        .get(`/api/urls/${urlAId}/logs/${checkLog1Id}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('error');
    });

    it('should return 404 for non-existent UUID', async () => {
      const res = await request(app)
        .get(`/api/urls/${urlAId}/logs/00000000-0000-0000-0000-000000000000`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(404);
    });

    it('should return 400 for invalid non-integer URL ID', async () => {
      const res = await request(app)
        .get('/api/urls/not-an-id/logs')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid URL ID');
    });

    it('should return 400 for malformed check UUID', async () => {
      const res = await request(app)
        .get(`/api/urls/${urlAId}/logs/invalid-uuid-123`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid Check Log UUID format');
    });
  });
});

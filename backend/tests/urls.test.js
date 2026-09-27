const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

// Test Users
const userA = {
  username: 'user_a',
  email: 'usera@example.com',
  password: 'password123A',
};

const userB = {
  username: 'user_b',
  email: 'userb@example.com',
  password: 'password123B',
};

let tokenA;
let tokenB;

beforeAll(async () => {
  // Clean up any stale data
  await db.query('DELETE FROM users WHERE email IN ($1, $2)', [userA.email, userB.email]);

  // 1. Register User A and get Token A
  await request(app).post('/api/auth/register').send(userA);
  const loginResA = await request(app).post('/api/auth/login').send({
    email: userA.email,
    password: userA.password,
  });
  tokenA = loginResA.body.token;

  // 2. Register User B and get Token B
  await request(app).post('/api/auth/register').send(userB);
  const loginResB = await request(app).post('/api/auth/login').send({
    email: userB.email,
    password: userB.password,
  });
  tokenB = loginResB.body.token;
});

afterAll(async () => {
  await db.query('DELETE FROM users WHERE email IN ($1, $2)', [userA.email, userB.email]);
  await db.pool.end();
});

describe('URL Management API (/api/urls)', () => {
  let createdUrlId1;
  let createdUrlId2;

  // 1. CREATE URL TESTS
  describe('POST /api/urls', () => {
    it('should create a new monitored URL for User A (201)', async () => {
      const res = await request(app)
        .post('/api/urls')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          original_url: 'https://example.com/api1',
          check_interval: 60,
        });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('url_id');
      expect(res.body.original_url).toBe('https://example.com/api1');
      expect(res.body.paused).toBe(false);
      createdUrlId1 = res.body.url_id;
    });

    it('should allow User A to create a 2nd monitored URL (201)', async () => {
      const res = await request(app)
        .post('/api/urls')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          original_url: 'https://example.com/api2',
          check_interval: 120,
        });

      expect(res.status).toBe(201);
      expect(res.body.original_url).toBe('https://example.com/api2');
      createdUrlId2 = res.body.url_id;
    });

    it('should reject a 3rd URL when User A hits the 2-monitor limit (403)', async () => {
      const res = await request(app)
        .post('/api/urls')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          original_url: 'https://example.com/api3',
        });

      expect(res.status).toBe(403);
      expect(res.body).toHaveProperty('error');
    });

    it('should reject SSRF attempt pointing to loopback 127.0.0.1 (400)', async () => {
      const res = await request(app)
        .post('/api/urls')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          original_url: 'http://127.0.0.1:5432',
        });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });

    it('should reject SSRF attempt in webhook_url pointing to private IP (400)', async () => {
      const res = await request(app)
        .post('/api/urls')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          original_url: 'https://example.com/valid',
          webhook_url: 'http://127.0.0.1:8080/hook',
        });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });

    it('should reject creation without original_url (400)', async () => {
      const res = await request(app)
        .post('/api/urls')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });

    it('should reject unauthenticated request (401)', async () => {
      const res = await request(app)
        .post('/api/urls')
        .send({
          original_url: 'https://example.com',
        });

      expect(res.status).toBe(401);
    });
  });

  // 2. GET URLS TESTS
  describe('GET /api/urls', () => {
    it('should return all URLs registered for User A (200)', async () => {
      const res = await request(app)
        .get('/api/urls')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(2);
      expect(res.body[0]).toHaveProperty('url_id');
      expect(res.body[0]).toHaveProperty('original_url');
    });

    it('should isolate data: User B has 0 URLs (200)', async () => {
      const res = await request(app)
        .get('/api/urls')
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(0);
    });
  });

  // 3. PAUSE / RESUME TESTS
  describe('PATCH /api/urls/:id', () => {
    it('should pause a monitored URL for User A (200)', async () => {
      const res = await request(app)
        .patch(`/api/urls/${createdUrlId1}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ paused: true });

      expect(res.status).toBe(200);
      expect(res.body.paused).toBe(true);
    });

    it('should resume a monitored URL for User A (200)', async () => {
      const res = await request(app)
        .patch(`/api/urls/${createdUrlId1}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ paused: false });

      expect(res.status).toBe(200);
      expect(res.body.paused).toBe(false);
    });

    it('should reject non-boolean paused value (400)', async () => {
      const res = await request(app)
        .patch(`/api/urls/${createdUrlId1}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ paused: 'yes' });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });

    it('IDOR Check: User B cannot pause User A URL (404)', async () => {
      const res = await request(app)
        .patch(`/api/urls/${createdUrlId1}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ paused: true });

      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('error');
    });
  });

  // 4. DELETE URL TESTS
  describe('DELETE /api/urls/:id', () => {
    it('IDOR Check: User B cannot delete User A URL (404)', async () => {
      const res = await request(app)
        .delete(`/api/urls/${createdUrlId1}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
    });

    it('should allow User A to delete their own URL (200)', async () => {
      const res = await request(app)
        .delete(`/api/urls/${createdUrlId1}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('message');
    });

    it('should allow User A to create a new URL now that quota is freed (201)', async () => {
      const res = await request(app)
        .post('/api/urls')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          original_url: 'https://example.com/api-replacement',
        });

      expect(res.status).toBe(201);
      expect(res.body.original_url).toBe('https://example.com/api-replacement');
    });

    it('should reject non-integer URL ID on DELETE (400)', async () => {
      const res = await request(app)
        .delete('/api/urls/invalid-id')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid URL ID');
    });
  });
});

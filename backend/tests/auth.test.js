const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

// Test data
const testUser = {
  username: 'testuser',
  email: 'autotest@example.com',
  password: 'strongpassword123',
};

// CLEANUP: Reset test users before and after running tests
beforeAll(async () => {
  await db.query('DELETE FROM users WHERE email = $1', [testUser.email]);
});

afterAll(async () => {
  await db.query('DELETE FROM users WHERE email = $1', [testUser.email]);
  await db.query("DELETE FROM users WHERE email LIKE 'guest_%@demo.local'");
  await db.pool.end(); // Cleanly close DB connection pool so Jest can exit
});


describe('Authentication API (/api/auth)', () => {
  // Test 1: Register Happy Path
  it('should register a new user successfully (201)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(testUser);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('user_id');
    expect(res.body.email).toBe(testUser.email);
    expect(res.body).not.toHaveProperty('password_hash'); // Security check!
  });

  // Test 2: Duplicate Registration Conflict (409)
  it('should reject registration if email is already taken (409)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(testUser);

    expect(res.status).toBe(409);
    expect(res.body).toHaveProperty('error');
  });

  // Test 3: Short Password Validation (400)
  it('should reject registration with password < 8 chars (400)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        username: 'shortpass',
        email: 'short@example.com',
        password: '123',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('8 characters');
  });

  it('should reject registration with password > 72 chars (400)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        username: 'longpass',
        email: 'longpass@example.com',
        password: 'a'.repeat(73),
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('72 characters');
  });

  it('should reject registration with invalid email format (400)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        username: 'bademail',
        email: 'not-an-email',
        password: 'validpassword123',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Invalid email format');
  });

  // Test 4: Login Happy Path (200 + JWT)
  it('should log in successfully and return a JWT token (200)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: testUser.email,
        password: testUser.password,
      });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(res.body.email).toBe(testUser.email);
  });

  // Test 5: Login with Wrong Password (401)
  it('should reject login with wrong password (401)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: testUser.email,
        password: 'wrongpassword',
      });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid Credentials');
  });

  // Test 6: Logout Happy Path (200 with valid Bearer token)
  it('should log out successfully with valid token (200)', async () => {
    // 1. Log in to get a valid token
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: testUser.email,
        password: testUser.password,
      });

    const token = loginRes.body.token;

    // 2. Call logout with the Bearer token in the Authorization header
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
  });

  // Test 7: Logout without Token (401)
  it('should reject logout if Authorization header is missing (401)', async () => {
    const res = await request(app)
      .post('/api/auth/logout');

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
  });

  // Test 8: Logout with Invalid Token (401)
  it('should reject logout if token is forged or invalid (401)', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', 'Bearer fake_invalid_jwt_token_123');

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
  });

  // Test 9: One-Click Demo Session Generation (201)
  it('should generate an isolated demo guest session with 1 seeded URL and historical logs (201)', async () => {
    const res = await request(app)
      .post('/api/auth/demo');

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('token');
    expect(res.body).toHaveProperty('email');
    expect(res.body).toHaveProperty('username');
    expect(res.body.email).toMatch(/^guest_[0-9a-f-]+@demo\.local$/);

    const token = res.body.token;

    // Verify the demo user can immediately query their monitors and sees the 1 pre-seeded URL
    const urlsRes = await request(app)
      .get('/api/urls')
      .set('Authorization', `Bearer ${token}`);

    expect(urlsRes.status).toBe(200);
    expect(Array.isArray(urlsRes.body)).toBe(true);
    expect(urlsRes.body.length).toBe(1);
    expect(urlsRes.body[0].original_url).toBe('https://httpbin.org/status/200');
    expect(urlsRes.body[0].last_status).toBe('HEALTHY');

    // Verify historical check logs exist for the pre-seeded URL
    const urlId = urlsRes.body[0].url_id;
    const logsRes = await request(app)
      .get(`/api/urls/${urlId}/logs`)
      .set('Authorization', `Bearer ${token}`);

    expect(logsRes.status).toBe(200);
    expect(Array.isArray(logsRes.body.logs)).toBe(true);
    expect(logsRes.body.logs.length).toBe(10);
    expect(logsRes.body.logs[0].http_status).toBe(200);
    expect(logsRes.body.logs[0].is_healthy).toBe(true);

  });
});
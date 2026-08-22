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
});
require('dotenv').config();
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

async function runRaceTest() {
    console.log('=== Step 1: Setting up fresh test user ===');
    const testEmail = `racetest_${Date.now()}@test.com`;
    const testPassword = 'Password123!';

    // Register user
    const regRes = await request(app).post('/api/auth/register').send({
        username: 'RaceTester',
        email: testEmail,
        password: testPassword
    });

    if (regRes.status !== 201) {
        throw new Error(`Register failed: ${JSON.stringify(regRes.body)}`);
    }

    const userId = regRes.body.user_id;

    // Login user
    const loginRes = await request(app).post('/api/auth/login').send({
        email: testEmail,
        password: testPassword
    });

    if (loginRes.status !== 200) {
        throw new Error(`Login failed: ${JSON.stringify(loginRes.body)}`);
    }

    const token = loginRes.body.token;
    console.log(`User registered & logged in (ID: ${userId}, Email: ${testEmail})`);

    // Insert 1st monitor -> leaves exactly 1 slot remaining out of 2
    console.log('=== Step 2: Creating 1st monitor (leaving exactly 1 slot remaining) ===');
    const firstUrlRes = await request(app)
        .post('/api/urls')
        .set('Authorization', `Bearer ${token}`)
        .send({ original_url: 'https://httpbin.org/status/200' });

    if (firstUrlRes.status !== 201) {
        throw new Error(`First URL creation failed: ${JSON.stringify(firstUrlRes.body)}`);
    }
    console.log('1st monitor created successfully. Exactly 1 slot remaining in quota.');

    // Fire 50 simultaneous requests to create the 2nd monitor
    console.log('=== Step 3: Firing 50 simultaneous create-monitor requests ===');
    const CONCURRENCY = 50;
    const startTime = Date.now();

    const promises = Array.from({ length: CONCURRENCY }, (_, i) => {
        return request(app)
            .post('/api/urls')
            .set('Authorization', `Bearer ${token}`)
            .send({ original_url: `https://httpbin.org/status/200?race_attempt=${i}` });
    });

    const responses = await Promise.all(promises);
    const durationMs = Date.now() - startTime;

    console.log(`=== Step 4: Analyzing Results (${CONCURRENCY} requests completed in ${durationMs}ms) ===`);
    let count201 = 0;
    let count403 = 0;
    let otherErrors = [];

    responses.forEach((res, idx) => {
        if (res.status === 201) count201++;
        else if (res.status === 403) count403++;
        else otherErrors.push({ idx, status: res.status, body: res.body });
    });

    console.log(`Status 201 (Created): ${count201}`);
    console.log(`Status 403 (Quota Exceeded): ${count403}`);
    if (otherErrors.length > 0) {
        console.log(`Other Statuses:`, otherErrors);
    }

    // Verify in database
    const dbCountRes = await db.query('SELECT COUNT(*) FROM urls WHERE user_id = $1', [userId]);
    const finalDbCount = parseInt(dbCountRes.rows[0].count, 10);
    console.log(`Final Database URL Count for user ${userId}: ${finalDbCount}`);

    // Cleanup test user (cascades to urls)
    await db.query('DELETE FROM users WHERE user_id = $1', [userId]);
    await db.pool.end();

    if (count201 === 1 && count403 === (CONCURRENCY - 1) && finalDbCount === 2) {
        console.log('\n>>> SUCCESS: Pessimistic row locking held! Exactly 1 succeeded out of 50 concurrent requests. Zero quota leaks. <<<');
    } else {
        console.error('\n>>> FAILURE: Quota breach detected! <<<');
        process.exit(1);
    }
}

runRaceTest().catch(err => {
    console.error('Test crashed:', err);
    process.exit(1);
});

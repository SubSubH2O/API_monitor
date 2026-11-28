require('dotenv').config();
const db = require('../src/config/db');
const urlRepo = require('../src/repositories/url.repository');

// 1. Naive implementation (WITHOUT row lock)
async function naiveCreateUrl(userId, originalUrl) {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        // Naive read: NO FOR UPDATE lock!
        const countRes = await client.query('SELECT COUNT(*) FROM urls WHERE user_id = $1', [userId]);
        const count = parseInt(countRes.rows[0].count, 10);
        if (count >= 2) {
            const err = new Error('URL limit reached. You can only create up to 2 URLs.');
            err.statusCode = 403;
            throw err;
        }

        // Simulate async I/O window (e.g. overlapping network/DNS latency between check and write)
        await new Promise(r => setTimeout(r, 10));

        const res = await client.query(
            'INSERT INTO urls (user_id, original_url, check_interval) VALUES ($1, $2, 60) RETURNING *',
            [userId, originalUrl]
        );
        await client.query('COMMIT');
        return res.rows[0];
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

async function runComparison() {
    console.log('================================================================');
    console.log('       TEST 1: QUOTA RACE CONDITION (BEFORE vs. AFTER)          ');
    console.log('================================================================\n');

    const CONCURRENCY = 50;

    // ---------------------------------------------------------
    // SCENARIO A: WITHOUT ROW LOCK (Naive TOCTOU Bug)
    // ---------------------------------------------------------
    console.log('--- SCENARIO A: WITHOUT ROW LOCK (Naive COUNT(*) < 2) ---');
    const userARes = await db.query(
        "INSERT INTO users (username, email, password_hash) VALUES ('NaiveUser', $1, 'hash') RETURNING user_id",
        [`naive_${Date.now()}@test.com`]
    );
    const userAId = userARes.rows[0].user_id;

    // Seed 1st monitor (1 slot left)
    await db.query(
        "INSERT INTO urls (user_id, original_url, check_interval) VALUES ($1, 'https://example.com/initial', 60)",
        [userAId]
    );
    console.log(`User created. Initial monitors in DB: 1 (Remaining quota: 1).`);
    console.log(`Firing ${CONCURRENCY} concurrent creation requests WITHOUT row lock...`);

    const resultsA = await Promise.allSettled(
        Array.from({ length: CONCURRENCY }, (_, i) => 
            naiveCreateUrl(userAId, `https://example.com/naive-${i}`)
        )
    );

    const successA = resultsA.filter(r => r.status === 'fulfilled').length;
    const failedA = resultsA.filter(r => r.status === 'rejected').length;

    const countARes = await db.query('SELECT COUNT(*) FROM urls WHERE user_id = $1', [userAId]);
    const finalCountA = parseInt(countARes.rows[0].count, 10);

    console.log(`Results Without Lock:`);
    console.log(`  - Succeeded requests: ${successA} (EXPECTED: 1)`);
    console.log(`  - Rejected requests:  ${failedA}`);
    console.log(`  - Final DB monitor count: ${finalCountA} (LIMIT WAS 2!)`);
    if (finalCountA > 2) {
        console.log(`  >>> TOCTOU RACE CONDITION DETECTED! Quota breached by ${finalCountA - 2} extra monitors! <<<\n`);
    }

    // ---------------------------------------------------------
    // SCENARIO B: WITH PESSIMISTIC ROW LOCK (SELECT ... FOR UPDATE)
    // ---------------------------------------------------------
    console.log('--- SCENARIO B: WITH PESSIMISTIC ROW LOCK (SELECT ... FOR UPDATE) ---');
    const userBRes = await db.query(
        "INSERT INTO users (username, email, password_hash) VALUES ('LockedUser', $1, 'hash') RETURNING user_id",
        [`locked_${Date.now()}@test.com`]
    );
    const userBId = userBRes.rows[0].user_id;

    // Seed 1st monitor (1 slot left)
    await db.query(
        "INSERT INTO urls (user_id, original_url, check_interval) VALUES ($1, 'https://example.com/initial', 60)",
        [userBId]
    );
    console.log(`User created. Initial monitors in DB: 1 (Remaining quota: 1).`);
    console.log(`Firing ${CONCURRENCY} concurrent creation requests WITH row lock...`);

    const resultsB = await Promise.allSettled(
        Array.from({ length: CONCURRENCY }, (_, i) => 
            urlRepo.createUrl(userBId, `https://example.com/locked-${i}`, 60)
        )
    );

    const successB = resultsB.filter(r => r.status === 'fulfilled').length;
    const failedB = resultsB.filter(r => r.status === 'rejected').length;

    const countBRes = await db.query('SELECT COUNT(*) FROM urls WHERE user_id = $1', [userBId]);
    const finalCountB = parseInt(countBRes.rows[0].count, 10);

    console.log(`Results With Row Lock:`);
    console.log(`  - Succeeded requests: ${successB} (EXPECTED: 1)`);
    console.log(`  - Rejected requests:  ${failedB} (EXPECTED: 49)`);
    console.log(`  - Final DB monitor count: ${finalCountB} (STRICTLY CAPPED AT 2)`);
    if (successB === 1 && finalCountB === 2) {
        console.log(`  >>> ZERO QUOTA LEAKS: Exactly 1 succeeded, 49 rejected. Row lock held! <<<\n`);
    }

    // Cleanup
    await db.query('DELETE FROM users WHERE user_id IN ($1, $2)', [userAId, userBId]);
    await db.pool.end();
}

runComparison().catch(err => {
    console.error('Benchmark crashed:', err);
    process.exit(1);
});

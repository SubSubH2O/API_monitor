require('dotenv').config();
const db = require('../src/config/db');

async function runDashboardBenchmark() {
    console.log('================================================================');
    console.log('    TEST 3: DASHBOARD QUERY (N+1 vs. SINGLE QUERY LATERAL)      ');
    console.log('================================================================\n');

    // 1. Create a user with 5 monitors to simulate a realistic dashboard
    const userRes = await db.query(
        "INSERT INTO users (username, email, password_hash) VALUES ('BenchUser', $1, 'hash') RETURNING user_id",
        [`bench_${Date.now()}@test.com`]
    );
    const userId = userRes.rows[0].user_id;

    const urls = [];
    for (let i = 1; i <= 5; i++) {
        const u = await db.query(
            "INSERT INTO urls (user_id, original_url, check_interval) VALUES ($1, $2, 60) RETURNING url_id",
            [userId, `https://api.service-${i}.com/health`]
        );
        urls.push(u.rows[0].url_id);
    }
    console.log(`Created test user (ID: ${userId}) with 5 monitored URLs.`);

    // 2. Seed 1,000,000 rows across these 5 URLs
    console.log('Seeding 1,000,000 rows into check_logs via generate_series()...');
    const seedStart = Date.now();
    await db.query(`
        INSERT INTO check_logs (check_id, url_id, http_status, checked_at, latency_in_ms, is_healthy, response_message)
        SELECT
            gen_random_uuid(),
            ($1::int[])[1 + (g % 5)],
            CASE WHEN (g % 50 = 0) THEN 500 ELSE 200 END,
            NOW() - (g * INTERVAL '10 seconds'),
            FLOOR(80 + RANDOM() * 70)::INT,
            (g % 50 != 0),
            'OK'
        FROM generate_series(1, 1000000) g;
    `, [urls]);
    await db.query('VACUUM ANALYZE check_logs;');
    console.log(`Seeded 1,000,000 check logs in ${((Date.now() - seedStart) / 1000).toFixed(2)}s.\n`);

    // -------------------------------------------------------------
    // BENCHMARK 1: Naive N+1 (Sequential Loops without Index)
    // -------------------------------------------------------------
    console.log('--- 1. NAIVE N+1 APPROACH (Without Composite Index) ---');
    await db.query('DROP INDEX IF EXISTS idx_check_logs_url_time;');

    const nPlusOneNoIndexStart = Date.now();
    const urlsRes1 = await db.query('SELECT * FROM urls WHERE user_id = $1', [userId]);
    const dashboardData1 = [];
    for (const url of urlsRes1.rows) {
        // Query 1 per URL: latest status
        const latestRes = await db.query(
            'SELECT http_status, latency_in_ms, checked_at, is_healthy FROM check_logs WHERE url_id = $1 ORDER BY checked_at DESC LIMIT 1',
            [url.url_id]
        );
        // Query 2 per URL: 24h rolling stats
        const statsRes = await db.query(
            "SELECT ROUND(COUNT(CASE WHEN is_healthy = true THEN 1 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS uptime_24h FROM check_logs WHERE url_id = $1 AND checked_at >= NOW() - INTERVAL '24 hours'",
            [url.url_id]
        );
        dashboardData1.push({
            ...url,
            latest: latestRes.rows[0],
            uptime: statsRes.rows[0]?.uptime_24h
        });
    }
    const nPlusOneNoIndexDuration = Date.now() - nPlusOneNoIndexStart;
    console.log(`Total round-trips: ${1 + (urls.length * 2)} (11 queries)`);
    console.log(`Duration: ${nPlusOneNoIndexDuration} ms\n`);

    // -------------------------------------------------------------
    // BENCHMARK 2: Single Query LEFT JOIN LATERAL (Without Index)
    // -------------------------------------------------------------
    console.log('--- 2. SINGLE-QUERY REWRITE (Without Index — Full Seq Scan) ---');
    const singleQuerySql = `
        SELECT 
            u.url_id, u.original_url, u.paused,
            latest.http_status AS last_http_status,
            latest.latency_in_ms AS last_latency_ms,
            stats.uptime_percentage_24h
        FROM urls u
        LEFT JOIN LATERAL (
            SELECT http_status, latency_in_ms, checked_at, is_healthy
            FROM check_logs
            WHERE url_id = u.url_id
            ORDER BY checked_at DESC
            LIMIT 1
        ) latest ON true
        LEFT JOIN LATERAL (
            SELECT 
                ROUND(COUNT(CASE WHEN is_healthy = true THEN 1 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS uptime_percentage_24h
            FROM check_logs
            WHERE url_id = u.url_id 
              AND checked_at >= NOW() - INTERVAL '24 hours'
        ) stats ON true
        WHERE u.user_id = $1;
    `;
    const singleNoIndexStart = Date.now();
    await db.query(singleQuerySql, [userId]);
    const singleNoIndexDuration = Date.now() - singleNoIndexStart;
    console.log(`Total round-trips: 1 query`);
    console.log(`Duration: ${singleNoIndexDuration} ms\n`);

    // -------------------------------------------------------------
    // BENCHMARK 3: Single Query LEFT JOIN LATERAL (WITH Composite B-Tree Index)
    // -------------------------------------------------------------
    console.log('--- 3. PRODUCTION SOLUTION: Single Query + Composite B-Tree Index ---');
    console.log('Re-creating composite index: (url_id, checked_at DESC)...');
    await db.query('CREATE INDEX idx_check_logs_url_time ON check_logs(url_id, checked_at DESC);');
    await db.query('VACUUM ANALYZE check_logs;');

    const singleWithIndexStart = Date.now();
    const prodRes = await db.query(singleQuerySql, [userId]);
    const singleWithIndexDuration = Date.now() - singleWithIndexStart;

    // Run EXPLAIN ANALYZE for internal execution metrics
    const explainRes = await db.query(`EXPLAIN (ANALYZE, BUFFERS) ${singleQuerySql}`, [userId]);
    const execTimeLine = explainRes.rows.find(r => r['QUERY PLAN'].includes('Execution Time'));

    console.log(`Total round-trips: 1 query`);
    console.log(`Node-level round-trip latency: ${singleWithIndexDuration} ms`);
    console.log(`Database internal execution time: ${execTimeLine['QUERY PLAN']}`);
    console.log(`Rows returned: ${prodRes.rows.length}`);

    // Summary Table
    console.log('\n================================================================');
    console.log('                    BENCHMARK RESULTS SUMMARY                   ');
    console.log('================================================================');
    console.log(`1. Naive N+1 (11 queries, No Index)          : ${nPlusOneNoIndexDuration} ms`);
    console.log(`2. Single Query (1 query, No Index)          : ${singleNoIndexDuration} ms`);
    console.log(`3. Single Query + Composite Index (Prod)     : ${singleWithIndexDuration} ms (DB: ${execTimeLine['QUERY PLAN'].trim()})`);
    console.log('================================================================\n');

    // Cleanup test data
    console.log('Cleaning up test data...');
    await db.query('DELETE FROM users WHERE user_id = $1', [userId]);
    await db.query('TRUNCATE check_logs;');
    await db.pool.end();
}

runDashboardBenchmark().catch(err => {
    console.error('Benchmark crashed:', err);
    process.exit(1);
});

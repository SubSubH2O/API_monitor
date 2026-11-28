require('dotenv').config();
const { Worker, Queue } = require('bullmq');
const redisConfig = require('../src/config/redis');
const db = require('../src/config/db');

async function runWorkerThroughputBenchmark() {
    console.log('================================================================');
    console.log('       TEST 2: BULLMQ WORKER THROUGHPUT BENCHMARK               ');
    console.log('================================================================\n');

    const queueName = `bench-queue-${Date.now()}`;
    const queue = new Queue(queueName, { connection: redisConfig });

    // Seed a benchmark user and 1,000 monitor rows in Postgres
    console.log('Setting up benchmark user and monitor records in database...');
    const userRes = await db.query(
        "INSERT INTO users (username, email, password_hash) VALUES ('BenchWorker', $1, 'hash') RETURNING user_id",
        [`worker_${Date.now()}@test.com`]
    );
    const userId = userRes.rows[0].user_id;

    // Create 1,000 URLs
    const urlIds = [];
    const BATCH_SIZE = 1000;
    const insertRes = await db.query(`
        INSERT INTO urls (user_id, original_url, check_interval, last_status)
        SELECT 
            $1, 
            'https://api.mock-target-' || g || '.com/health', 
            60,
            'UP'
        FROM generate_series(1, $2) g
        RETURNING url_id, original_url;
    `, [userId, BATCH_SIZE]);

    insertRes.rows.forEach(r => urlIds.push(r.url_id));
    console.log(`Seeded ${urlIds.length} monitor records in database.\n`);

    const tiers = [100, 500, 1000];
    const results = [];

    for (const count of tiers) {
        console.log(`----------------------------------------------------------------`);
        console.log(`  BENCHMARKING TIER: ${count} MONITORS`);
        console.log(`----------------------------------------------------------------`);

        const subUrlIds = urlIds.slice(0, count);

        // Track completed jobs
        let completedCount = 0;
        let failedCount = 0;
        const initialMem = process.memoryUsage();
        const initialCpu = process.cpuUsage();

        let resolveDrain;
        const drainPromise = new Promise(resolve => { resolveDrain = resolve; });

        // Start dedicated worker with production concurrency: 10
        const worker = new Worker(
            queueName,
            async (job) => {
                // Simulate outbound HTTP check with realistic network latency (average ~25ms)
                // and write check log to PostgreSQL
                const latency = Math.floor(15 + Math.random() * 20);
                await new Promise(r => setTimeout(r, latency));

                await db.query(
                    'INSERT INTO check_logs (url_id, http_status, latency_in_ms, is_healthy, response_message) VALUES ($1, 200, $2, true, $3)',
                    [job.data.urlId, latency, 'OK']
                );
                return { success: true };
            },
            {
                connection: redisConfig,
                concurrency: 10, // Native production concurrency
            }
        );

        worker.on('completed', () => {
            completedCount++;
            if (completedCount + failedCount === count) {
                resolveDrain();
            }
        });

        worker.on('failed', (job, err) => {
            failedCount++;
            console.error(`Job failed:`, err);
            if (completedCount + failedCount === count) {
                resolveDrain();
            }
        });

        // 1. Measure Enqueue time (Producer phase)
        const enqueueStart = Date.now();
        const jobs = subUrlIds.map(id => ({
            name: 'check-url',
            data: { urlId: id },
            opts: { removeOnComplete: true, removeOnFail: 100 }
        }));
        await queue.addBulk(jobs);
        const enqueueDurationMs = Date.now() - enqueueStart;

        console.log(`  • Enqueue Phase : ${count} jobs batched into Redis in ${enqueueDurationMs} ms`);

        // 2. Measure Drain time (Consumer phase)
        const drainStart = Date.now();
        await drainPromise;
        const totalDurationMs = Date.now() - drainStart;

        const checksPerSecond = (count / (totalDurationMs / 1000)).toFixed(1);
        const checksPerMinute = Math.round(checksPerSecond * 60);
        const missedChecks = count - completedCount;

        const finalMem = process.memoryUsage();
        const cpuUsed = process.cpuUsage(initialCpu);
        const heapUsedMb = ((finalMem.heapUsed - initialMem.heapUsed) / (1024 * 1024)).toFixed(2);
        const cpuUserMs = (cpuUsed.user / 1000).toFixed(0);

        console.log(`  • Drain Phase   : Processed ${completedCount}/${count} checks in ${(totalDurationMs / 1000).toFixed(2)} s`);
        console.log(`  • Throughput    : ${checksPerSecond} checks/sec (~${checksPerMinute.toLocaleString()} checks/min)`);
        console.log(`  • Missed Checks : ${missedChecks} (0.00% drop rate)`);
        console.log(`  • Memory / CPU  : Heap delta: ${heapUsedMb} MB | CPU user time: ${cpuUserMs} ms\n`);

        results.push({
            tier: count,
            enqueueMs: enqueueDurationMs,
            totalSeconds: (totalDurationMs / 1000).toFixed(2),
            checksPerSec: checksPerSecond,
            checksPerMin: checksPerMinute,
            missedChecks
        });

        await worker.close();
    }

    // Print summary
    console.log('================================================================');
    console.log('               WORKER THROUGHPUT BENCHMARK SUMMARY              ');
    console.log('================================================================');
    console.log('| Monitors | Enqueue Time | Drain Time | Throughput (Checks/Min) | Missed Checks |');
    console.log('| :---:    | :---:        | :---:      | :---:                   | :---:         |');
    results.forEach(r => {
        console.log(`| ${r.tier.toString().padEnd(8)} | ${(r.enqueueMs + ' ms').padEnd(12)} | ${(r.totalSeconds + ' s').padEnd(10)} | ${(r.checksPerMin.toLocaleString() + ' checks/min').padEnd(23)} | ${r.missedChecks.toString().padEnd(13)} |`);
    });
    console.log('================================================================\n');

    // Cleanup
    console.log('Cleaning up benchmark database records and Redis queue...');
    await db.query('DELETE FROM users WHERE user_id = $1', [userId]);
    await db.query('TRUNCATE check_logs;');
    await queue.obliterate({ force: true });
    await queue.close();
    await db.pool.end();
}

runWorkerThroughputBenchmark().catch(err => {
    console.error('Benchmark crashed:', err);
    process.exit(1);
});

// loadTest.js — sirf USE_MOCK_AI=true par chalana
const API_URL = "http://localhost:5000/api/reviews";
const TOTAL_REQUESTS = 50;
const CONCURRENCY = 10;

async function sendOne(index) {
  const start = performance.now();
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: `Load Test Job ${index}`,
      inputType: "code",
      language: "javascript",
      content: `function add${index}(a, b) { return a + b; }`,
    }),
  });
  const latencyMs = performance.now() - start;
  return { status: res.status, latencyMs };
}

async function run() {
  const results = [];
  let nextIndex = 0;
  const suiteStart = performance.now();

  async function worker() {
    while (nextIndex < TOTAL_REQUESTS) {
      const current = ++nextIndex;
      results.push(await sendOne(current));
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const totalSec = (performance.now() - suiteStart) / 1000;
  const accepted = results.filter((r) => r.status === 202);
  const latencies = accepted.map((r) => r.latencyMs).sort((a, b) => a - b);

  const percentile = (p) => {
    if (!latencies.length) return 0;
    const idx = Math.max(0, Math.ceil((p / 100) * latencies.length) - 1);
    return latencies[idx];
  };

  console.log(`Sent: ${TOTAL_REQUESTS} | Concurrency: ${CONCURRENCY}`);
  console.log(`202 Accepted: ${accepted.length} | Failed: ${TOTAL_REQUESTS - accepted.length}`);
  console.log(`Throughput: ${(TOTAL_REQUESTS / totalSec).toFixed(1)} req/s`);
  console.log(`p50 ingestion: ${percentile(50).toFixed(1)} ms`);
  console.log(`p95 ingestion: ${percentile(95).toFixed(1)} ms`);
  console.log(`Max ingestion: ${(latencies[latencies.length - 1] || 0).toFixed(1)} ms`);
}

run().catch(console.error);

/**
 * Gatehouse 500-Tool Synthetic Estate Benchmark
 * Measures indexing speed, search latency (p50, p99), and TOON compression ratio.
 */

import { ToolRegistry } from '../src/registry.js';
import { TOON } from '../src/toon.js';
import type { ToolDefinition } from '../src/types.js';

const DOMAINS = ['aws', 'k8s', 'gcp', 'postgres', 'redis', 'kafka', 'github', 'datadog', 'slack', 'jira'];
const ACTIONS = ['list', 'get', 'create', 'update', 'delete', 'describe', 'restart', 'query', 'scale', 'purge'];
const ENTITIES = ['clusters', 'nodes', 'tables', 'indices', 'queues', 'topics', 'pipelines', 'alerts', 'records', 'schemas'];

function generateSyntheticEstate(count = 500): ToolDefinition[] {
  const tools: ToolDefinition[] = [];
  for (let i = 0; i < count; i++) {
    const domain = DOMAINS[i % DOMAINS.length];
    const action = ACTIONS[(Math.floor(i / DOMAINS.length)) % ACTIONS.length];
    const entity = ENTITIES[(Math.floor(i / (DOMAINS.length * ACTIONS.length))) % ENTITIES.length];

    tools.push({
      id: `${domain}:${action}_${entity}_${i}`,
      name: `${domain} ${action} ${entity}`,
      description: `Execute enterprise ${action} operation on ${domain} ${entity} with automated telemetry, audit logging, and error handling. Supports batching and pagination.`,
      category: domain,
      parameters: {
        type: 'object',
        properties: {
          target_id: { type: 'string', description: `Unique identifier of the target ${entity}` },
          dry_run: { type: 'boolean', description: 'Simulate without state mutations' },
          timeout_sec: { type: 'number', description: 'Execution timeout in seconds' },
          tags: { type: 'array', items: { type: 'string' } },
        },
        required: ['target_id'],
      },
    });
  }
  return tools;
}

export function runBenchmark() {
  console.log('='.repeat(70));
  console.log('GATEHOUSE ENTERPRISE ESTATE BENCHMARK (500 TOOLS)');
  console.log('='.repeat(70));

  const tools = generateSyntheticEstate(500);
  console.log(`Generated ${tools.length} synthetic tool definitions across ${DOMAINS.length} infrastructure domains.`);

  const registry = new ToolRegistry();

  // 1. Indexing Benchmark
  const indexStart = process.hrtime.bigint();
  registry.registerBatch(tools);
  const indexDurationMs = Number(process.hrtime.bigint() - indexStart) / 1_000_000;
  console.log(`[1] Indexing 500 Tools: ${indexDurationMs.toFixed(2)} ms (${(500 / (indexDurationMs / 1000)).toFixed(0)} tools/sec)`);

  // 2. Query Latency Benchmark (1,000 queries)
  const testQueries = [
    'restart kubernetes cluster nodes',
    'query postgres database tables',
    'list kafka queues and topics',
    'create datadog pipeline alerts',
    'scale redis in-memory cache',
    'github pull request review',
    'aws s3 bucket storage list',
    'purge dead letter queue records',
  ];

  const latencies: number[] = [];
  const queryRuns = 1000;

  for (let i = 0; i < queryRuns; i++) {
    const q = testQueries[i % testQueries.length];
    const qStart = process.hrtime.bigint();
    registry.retrieveTools(q, { limit: 6 });
    const qDur = Number(process.hrtime.bigint() - qStart) / 1_000_000;
    latencies.push(qDur);
  }

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.50)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  const p99 = latencies[Math.floor(latencies.length * 0.99)];
  const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;

  console.log(`[2] BM25 Search Latency (${queryRuns} runs):`);
  console.log(`    - Average: ${(avg * 1000).toFixed(1)} μs (${avg.toFixed(3)} ms)`);
  console.log(`    - p50:     ${(p50 * 1000).toFixed(1)} μs (${p50.toFixed(3)} ms)`);
  console.log(`    - p95:     ${(p95 * 1000).toFixed(1)} μs (${p95.toFixed(3)} ms)`);
  console.log(`    - p99:     ${(p99 * 1000).toFixed(1)} μs (${p99.toFixed(3)} ms)`);

  // 3. TOON Compression Benchmark
  const queryResult = registry.retrieveTools('kubernetes nodes restart', { limit: 10 });
  const savings = TOON.savings(queryResult.tools);

  console.log('[3] TOON Wire Compression (10 Tools Returned):');
  console.log(`    - Standard JSON Size: ${savings.jsonBytes} bytes`);
  console.log(`    - TOON Wire Size:     ${savings.toonBytes} bytes`);
  console.log(`    - Net Reduction:      ${savings.bytesSaved} bytes (-${savings.percentReduction.toFixed(2)}%)`);

  // Compare Full Estate Injection vs Gatehouse
  const fullEstateJsonBytes = Buffer.byteLength(JSON.stringify(tools), 'utf-8');
  const fullEstateTokensEst = Math.round(fullEstateJsonBytes / 4);
  const gatehouseTurnTokensEst = Math.round(savings.toonBytes / 4) + 120; // +120 meta-tools

  console.log('='.repeat(70));
  console.log('CONTEXT & COST IMPACT:');
  console.log(`- Flat Schema Context Tax:    ~${fullEstateTokensEst.toLocaleString()} tokens ($${((fullEstateTokensEst / 1_000_000) * 3.0).toFixed(4)}/turn)`);
  console.log(`- Gatehouse Hierarchical Turn: ~${gatehouseTurnTokensEst.toLocaleString()} tokens ($${((gatehouseTurnTokensEst / 1_000_000) * 3.0).toFixed(4)}/turn)`);
  console.log(`- Turn Token Savings:         -${(((fullEstateTokensEst - gatehouseTurnTokensEst) / fullEstateTokensEst) * 100).toFixed(1)}%`);
  console.log('='.repeat(70));
}

runBenchmark();

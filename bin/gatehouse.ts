#!/usr/bin/env node
/**
 * Gatehouse CLI Driver
 */

import { ToolRegistry } from '../src/registry.js';
import { GatehouseServer } from '../src/server.js';
import { TOON } from '../src/toon.js';
import * as fs from 'node:fs';

const args = process.argv.slice(2);
const command = args[0];

function printHelp() {
  console.log(`
Gatehouse - Two-Tier Hierarchical Tool Retrieval Runtime

Usage:
  gatehouse serve [--socket <path>] [--port <port>]
  gatehouse query <search_term>
  gatehouse toon <file_path>
  gatehouse bench
  gatehouse help
  `);
}

async function main() {
  if (!command || command === 'help' || command === '--help') {
    printHelp();
    return;
  }

  const registry = new ToolRegistry();

  if (command === 'serve') {
    let socketPath: string | undefined;
    let port: number | undefined;

    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--socket' && args[i + 1]) {
        socketPath = args[++i];
      } else if (args[i] === '--port' && args[i + 1]) {
        port = parseInt(args[++i], 10);
      }
    }

    if (!socketPath && !port) {
      socketPath = '/tmp/gatehouse.sock';
    }

    const server = new GatehouseServer(registry, { socketPath, port });
    const address = await server.start();
    console.log(`[GATEHOUSE] Daemon listening on ${address}`);

    process.on('SIGINT', async () => {
      await server.stop();
      process.exit(0);
    });
  } else if (command === 'query') {
    const queryTerm = args.slice(1).join(' ');
    if (!queryTerm) {
      console.error('Error: query term required');
      process.exit(1);
    }
    const res = registry.retrieveTools(queryTerm);
    console.log(res.payload);
  } else if (command === 'toon') {
    const filePath = args[1];
    if (!filePath || !fs.existsSync(filePath)) {
      console.error('Error: valid file path required');
      process.exit(1);
    }
    const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    const encoded = TOON.encode(content);
    const savings = TOON.savings(content);
    console.log(encoded);
    console.error(`\n[Savings] JSON: ${savings.jsonBytes}B -> TOON: ${savings.toonBytes}B (-${savings.percentReduction.toFixed(1)}%)`);
  } else if (command === 'bench') {
    console.log('[GATEHOUSE] Running synthetic estate benchmark...');
    const startTime = Date.now();
    for (let i = 0; i < 500; i++) {
      registry.register({
        id: `tool_${i}`,
        name: `synthetic_op_${i}`,
        description: `Synthetic operation ${i} for distributed cloud cluster and database ops`,
        parameters: { type: 'object', properties: { q: { type: 'string' } } },
      });
    }
    const indexTime = Date.now() - startTime;
    console.log(`[GATEHOUSE] Indexed 500 tools in ${indexTime} ms`);

    const qStart = process.hrtime.bigint();
    const hits = registry.retrieveTools('database cluster ops', { limit: 5 });
    const qDuration = Number(process.hrtime.bigint() - qStart) / 1_000_000;
    console.log(`[GATEHOUSE] Query completed in ${qDuration.toFixed(3)} ms. Hits: ${hits.returnedCount}`);
    console.log(hits.payload);
  } else {
    printHelp();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

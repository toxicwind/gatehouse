import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ToolRegistry } from '../src/registry.js';
import { MCPHandler, MCPInitializeResult, MCPToolCallResult } from '../src/protocol/mcp.js';
import { InteractionsAdapter } from '../src/adapters/interactions.js';

describe('E2E Two-Tier Protocol Simulation', () => {
  it('should execute end-to-end two-tier retrieval loop via MCPHandler', async () => {
    const registry = new ToolRegistry();
    const handler = new MCPHandler(registry);

    // Register 30 synthetic tools
    for (let i = 0; i < 30; i++) {
      registry.register({
        id: `aws:s3_op_${i}`,
        name: `s3_operation_${i}`,
        description: `Perform AWS S3 storage operation ${i} for file buckets and objects`,
        parameters: { type: 'object', properties: { bucket: { type: 'string' } }, required: ['bucket'] },
      });
    }
    registry.register({
      id: 'arxiv:search_papers',
      name: 'search_arxiv_papers',
      description: 'Search academic papers on arXiv preprint repository by category and date',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    });

    // 1. Client calls initialize
    const initRes = await handler.handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    const initResult = initRes?.result as MCPInitializeResult | undefined;
    assert.equal(initResult?.serverInfo?.name, 'gatehouse');

    // 2. Client calls tools/list (receives only Tier-1 meta-tools!)
    const listRes = await handler.handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (listRes?.result as any)?.tools;
    assert.equal(tools.length, 2);
    assert.equal(tools[0].name, 'retrieve_tools');
    assert.equal(tools[1].name, 'describe_tool');

    // 3. Client invokes retrieve_tools
    const callRes = await handler.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'retrieve_tools',
        arguments: { query: 'arxiv papers preprint', limit: 3 },
      },
    });
    const callResult = callRes?.result as MCPToolCallResult | undefined;
    assert.equal(callResult?.isError, false);
    const content = callResult?.content[0]?.text ?? '';
    assert.ok(content.includes('arxiv:search_papers'));

    // 4. Client invokes describe_tool to hydrate full schema
    const descRes = await handler.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'describe_tool',
        arguments: { id: 'arxiv:search_papers' },
      },
    });
    const descResult = descRes?.result as MCPToolCallResult | undefined;
    assert.equal(descResult?.isError, false);
    const descContent = JSON.parse(descResult?.content[0]?.text ?? '{}');
    assert.equal(descContent.id, 'arxiv:search_papers');
    assert.ok(descContent.parameters.properties.query);
  });

  it('should generate valid Google Interactions defer_loading payload', () => {
    const registry = new ToolRegistry();
    registry.register({
      id: 'local:disk_free',
      name: 'disk_free',
      description: 'Get local storage space',
      parameters: { type: 'object' },
    });

    const adapter = new InteractionsAdapter(registry);
    const payload = adapter.generateToolsPayload();
    assert.equal(payload.length, 2); // immediate + deferred
    assert.equal(payload[0].function_declarations[0].name, 'retrieve_tools');
    assert.equal(payload[1].function_declarations[0].name, 'local:disk_free');
    assert.equal(payload[1].function_declarations[0].defer_loading, true);
  });
});

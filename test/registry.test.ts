import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ToolRegistry } from '../src/registry.js';
import type { ToolDefinition } from '../src/types.js';

describe('Tool Registry - Registration and Dynamic Catalog Management', () => {
  let registry: ToolRegistry;

  beforeEach(() => {
    registry = new ToolRegistry();
  });

  it('should register individual tools and batch catalogs', () => {
    const tool1: ToolDefinition = {
      id: 'arxiv:search_papers',
      name: 'Search arXiv Papers',
      description: 'Search preprint server for machine learning papers',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
    };

    registry.register(tool1);
    assert.equal(registry.size, 1);
    assert.deepEqual(registry.get('arxiv:search_papers'), tool1);
  });

  it('should unregister tools and update search index', () => {
    registry.register({
      id: 'tool_a',
      name: 'Tool Alpha',
      description: 'Alpha description',
      parameters: { type: 'object' },
    });
    assert.equal(registry.size, 1);

    const deleted = registry.unregister('tool_a');
    assert.equal(deleted, true);
    assert.equal(registry.size, 0);
    assert.equal(registry.retrieveTools('Alpha').tools.length, 0);
  });

  it('should support Tier-1 retrieveTools with TOON formatting', () => {
    for (let i = 0; i < 10; i++) {
      registry.register({
        id: `k8s:pod_op_${i}`,
        name: `Kubernetes Pod Operation ${i}`,
        description: `Manage kubernetes cluster pods and namespaces ${i}`,
        parameters: { type: 'object', properties: { pod_name: { type: 'string' } } },
      });
    }

    const result = registry.retrieveTools('kubernetes pods', { limit: 5 });
    assert.equal(result.returnedCount, 5);
    assert.ok(result.payload.includes('[mcpproxy:toon/v1]'));
  });

  it('should support Tier-2 describeTool for full schema hydration', () => {
    const fullSchema: ToolDefinition = {
      id: 'postgres:run_query',
      name: 'Execute SQL Query',
      description: 'Executes a read-only SQL query against the database',
      parameters: {
        type: 'object',
        properties: {
          sql: { type: 'string', description: 'SQL statement' },
          timeout_ms: { type: 'number', description: 'Max runtime' },
        },
        required: ['sql'],
      },
    };

    registry.register(fullSchema);
    const described = registry.describeTool('postgres:run_query');
    assert.ok(described);
    assert.equal(described.lossy, false);
    assert.deepEqual(described.parameters, fullSchema.parameters);
  });
});

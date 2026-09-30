import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TOON, TOON_HEADER_PREFIX } from '../src/toon.js';

describe('TOON - Uniform Array Encoding & Header Format', () => {
  it('should encode a uniform array of objects into TOON format with header', () => {
    const data = [
      { id: 'tool_1', name: 'alpha', readOnly: true },
      { id: 'tool_2', name: 'beta', readOnly: false },
      { id: 'tool_3', name: 'gamma', readOnly: true },
    ];

    const encoded = TOON.encode(data);
    assert.ok(encoded.startsWith(TOON_HEADER_PREFIX));
    assert.ok(encoded.includes('[3]{id,name,readOnly}:'));
    assert.ok(encoded.includes('tool_1,alpha,true'));
    assert.ok(encoded.includes('tool_2,beta,false'));
  });

  it('should fallback to standard JSON if array is non-uniform or keys differ', () => {
    const nonUniform = [
      { id: 'tool_1', name: 'alpha' },
      { id: 'tool_2', description: 'missing name' },
    ];
    const encoded = TOON.encode(nonUniform);
    assert.ok(!encoded.startsWith(TOON_HEADER_PREFIX));
    assert.deepEqual(JSON.parse(encoded), nonUniform);
  });

  it('should fallback to standard JSON if data is not an array or is empty', () => {
    assert.deepEqual(JSON.parse(TOON.encode([])), []);
    assert.deepEqual(JSON.parse(TOON.encode({ a: 1 })), { a: 1 });
    assert.equal(TOON.encode('raw_string'), '"raw_string"');
  });
});

describe('TOON - Escaping, Special Characters & Nested Objects', () => {
  it('should properly escape commas, quotes, and newlines in cell values', () => {
    const data = [
      { id: 'tool_1', desc: 'Hello, world!' },
      { id: 'tool_2', desc: 'A string with "quotes" inside' },
      { id: 'tool_3', desc: 'Line 1\nLine 2' },
    ];

    const encoded = TOON.encode(data);
    const decoded = TOON.decode(encoded) as any[];

    assert.equal(decoded.length, 3);
    assert.equal(decoded[0].desc, 'Hello, world!');
    assert.equal(decoded[1].desc, 'A string with "quotes" inside');
    assert.equal(decoded[2].desc, 'Line 1\nLine 2');
  });

  it('should roundtrip nested objects and arrays encoded as JSON strings in cells', () => {
    const data = [
      { id: 't1', schema: { type: 'object', properties: { q: { type: 'string' } } } },
      { id: 't2', schema: { type: 'object', properties: { limit: { type: 'number' } } } },
    ];

    const encoded = TOON.encode(data);
    const decoded = TOON.decode(encoded) as any[];

    assert.equal(decoded.length, 2);
    assert.deepEqual(decoded[0].schema, data[0].schema);
    assert.deepEqual(decoded[1].schema, data[1].schema);
  });

  it('should preserve booleans, integers, floats, and nulls without corruption', () => {
    const data = [
      { active: true, count: 42, score: 3.14159, ref: null, text: 'valid' },
      { active: false, count: -10, score: 0.005, ref: null, text: 'another' },
    ];

    const encoded = TOON.encode(data);
    const decoded = TOON.decode(encoded) as any[];

    assert.equal(decoded[0].active, true);
    assert.equal(decoded[0].count, 42);
    assert.ok(Math.abs((decoded[0].score as number) - 3.14159) < 0.0001);
    assert.equal(decoded[0].ref, null);
    assert.equal(decoded[1].active, false);
    assert.equal(decoded[1].count, -10);
  });
});

describe('TOON - Token and Byte Savings Verification', () => {
  it('should measure positive byte and token savings on realistic tool lists', () => {
    const tools = Array.from({ length: 50 }, (_, i) => ({
      id: `mcp_tool_operation_${i}`,
      name: `operation_${i}`,
      category: 'cloud_infra_ops',
      readOnly: i % 2 === 0,
      version: '1.2.0',
    }));

    const savings = TOON.savings(tools);
    assert.ok(savings.isToon, 'TOON should be applied for 50 homogeneous tools');
    assert.ok(savings.percentReduction > 35, `Expected >35% reduction, got ${savings.percentReduction}%`);
    assert.ok(savings.bytesSaved > 1000);
  });
});

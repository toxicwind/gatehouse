import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BM25Index } from '../src/bm25.js';

describe('BM25 Engine - Subtoken Tokenizer', () => {
  it('should split camelCase and PascalCase tokens', () => {
    const tokens = BM25Index.tokenize('getUserById RestApiV2Client');
    assert.deepEqual(tokens, ['get', 'user', 'by', 'id', 'rest', 'api', 'v2', 'client']);
  });

  it('should split snake_case, kebab-case, and dot/slash delimited identifiers', () => {
    const tokens = BM25Index.tokenize('aws:s3_create_bucket k8s-pod-restart docker.container/list');
    assert.deepEqual(tokens, [
      'aws', 's3', 'create', 'bucket',
      'k8s', 'pod', 'restart',
      'docker', 'container', 'list'
    ]);
  });

  it('should filter non-alphanumeric punctuation and lowercase everything', () => {
    const tokens = BM25Index.tokenize('!!!Query --Database-Table??? (POSTGRESQL)');
    assert.deepEqual(tokens, ['query', 'database', 'table', 'postgresql']);
  });

  it('should handle empty, whitespace, and null inputs gracefully', () => {
    assert.deepEqual(BM25Index.tokenize(''), []);
    assert.deepEqual(BM25Index.tokenize('   \t\n  '), []);
    assert.deepEqual(BM25Index.tokenize(null as any), []);
    assert.deepEqual(BM25Index.tokenize(undefined as any), []);
  });
});

describe('BM25 Engine - Indexing and Ranking Relevance', () => {
  let index: BM25Index;

  beforeEach(() => {
    index = new BM25Index({ k1: 1.2, b: 0.75, exactMatchBoost: 2.0 });
  });

  it('should index single and multiple documents and track corpus stats', () => {
    index.add({ id: 'doc1', text: 'Amazon S3 cloud storage object list' });
    index.add({ id: 'doc2', text: 'Google Cloud Storage GCS bucket object list' });
    index.add({ id: 'doc3', text: 'PostgreSQL database query table relational' });

    assert.equal(index.size, 3);
    assert.ok(index.avgDocLength > 0);
    assert.ok(index.has('doc1'));
    assert.ok(index.has('doc2'));
    assert.ok(index.has('doc3'));
  });

  it('should score documents with higher term frequency higher', () => {
    index.add({ id: 'doc_low', text: 'redis cache database' });
    index.add({ id: 'doc_high', text: 'redis redis redis in-memory cache cluster redis' });
    index.add({ id: 'doc_unrelated', text: 'docker container orchestrator' });

    const results = index.search('redis');
    assert.ok(results.length >= 2);
    assert.equal(results[0].id, 'doc_high');
    assert.equal(results[1].id, 'doc_low');
    assert.ok(results[0].score > results[1].score);
  });

  it('should apply IDF weighting: rare terms contribute more score than common terms', () => {
    index.add({ id: 'docA', text: 'cloud service deployment kubernetes cluster' });
    index.add({ id: 'docB', text: 'cloud service email notification twilio' });
    index.add({ id: 'docC', text: 'cloud service billing finance ledger' });

    const queryResults = index.search('kubernetes service');
    assert.equal(queryResults[0].id, 'docA');
  });

  it('should normalize score by document length (BM25 b parameter)', () => {
    index.add({ id: 'focused', text: 'stripe payment checkout' });
    index.add({
      id: 'diluted',
      text: 'stripe enterprise billing invoice payment ledger accounting tax receipt audit compliance records historical transaction log'
    });

    const results = index.search('checkout');
    assert.equal(results[0].id, 'focused');
  });
});

describe('BM25 Engine - Query Matching: Exact Match vs Fuzzy/Subtoken', () => {
  let index: BM25Index;

  beforeEach(() => {
    index = new BM25Index({ exactMatchBoost: 3.0 });
    index.add({ id: 'aws:s3_list_buckets', text: 'List all S3 buckets in an AWS account' });
    index.add({ id: 'aws:s3_get_object', text: 'Retrieve an object from an AWS S3 bucket' });
    index.add({ id: 'gcp:storage_list_buckets', text: 'List all GCS buckets in Google Cloud' });
    index.add({ id: 'azure:blob_list_containers', text: 'List blob storage containers in Azure' });
  });

  it('should boost exact tool ID match to rank first', () => {
    const results = index.search('aws:s3_list_buckets');
    assert.ok(results.length > 0);
    assert.equal(results[0].id, 'aws:s3_list_buckets');
  });

  it('should resolve subtoken search correctly', () => {
    const results = index.search('s3 buckets');
    assert.ok(results.length >= 2);
    const topIds = results.slice(0, 2).map(r => r.id);
    assert.ok(topIds.includes('aws:s3_list_buckets'));
  });

  it('should rank multi-term intersection above single term matches', () => {
    const results = index.search('aws s3 get object');
    assert.equal(results[0].id, 'aws:s3_get_object');
  });
});

describe('BM25 Engine - Dynamic Mutation & Removal', () => {
  let index: BM25Index;

  beforeEach(() => {
    index = new BM25Index();
    index.add({ id: 'tool_a', text: 'send email notification smtp' });
    index.add({ id: 'tool_b', text: 'post slack channel message' });
    index.add({ id: 'tool_c', text: 'trigger pagerduty incident alert' });
  });

  it('should remove a document and clean up inverted index', () => {
    assert.equal(index.size, 3);
    const removed = index.remove('tool_b');
    assert.equal(removed, true);
    assert.equal(index.size, 2);
    assert.equal(index.has('tool_b'), false);

    const results = index.search('slack');
    assert.equal(results.length, 0);
  });

  it('should return false when removing non-existent document', () => {
    const removed = index.remove('non_existent_tool');
    assert.equal(removed, false);
    assert.equal(index.size, 3);
  });

  it('should update an existing document on duplicate ID addition', () => {
    index.add({ id: 'tool_a', text: 'updated kafka stream consumer' });
    assert.equal(index.size, 3);

    const oldResults = index.search('smtp');
    assert.equal(oldResults.length, 0);

    const newResults = index.search('kafka');
    assert.equal(newResults.length, 1);
    assert.equal(newResults[0].id, 'tool_a');
  });

  it('should completely clear the index', () => {
    index.clear();
    assert.equal(index.size, 0);
    assert.equal(index.avgDocLength, 0);
    assert.equal(index.search('notification').length, 0);
  });
});

describe('BM25 Engine - Empty & Edge Cases', () => {
  it('should return empty array on empty index search', () => {
    const emptyIndex = new BM25Index();
    assert.deepEqual(emptyIndex.search('database'), []);
  });

  it('should return empty array on empty or whitespace query', () => {
    const index = new BM25Index();
    index.add({ id: 't1', text: 'hello world' });
    assert.deepEqual(index.search(''), []);
    assert.deepEqual(index.search('    '), []);
  });

  it('should respect limit parameter and minScore', () => {
    const index = new BM25Index();
    for (let i = 0; i < 20; i++) {
      index.add({ id: `tool_${i}`, text: `common database query tool number ${i}` });
    }

    const limited = index.search('database', { limit: 5 });
    assert.equal(limited.length, 5);

    const highThreshold = index.search('database', { minScore: 9999.0 });
    assert.equal(highThreshold.length, 0);
  });
});

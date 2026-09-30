/**
 * Gatehouse BM25 Engine
 * Subtoken-aware Okapi BM25 implementation with dynamic index mutation.
 * Zero external dependencies.
 */

export interface IndexedDocument {
  id: string;
  text: string;
  [key: string]: unknown;
}

export interface BM25Options {
  k1?: number; // Term frequency saturation (default 1.2)
  b?: number;  // Document length normalization (default 0.75)
  exactMatchBoost?: number; // Score boost for exact ID or token matches (default 2.0)
}

export interface SearchResult<T extends IndexedDocument = IndexedDocument> {
  id: string;
  score: number;
  document: T;
}

export class BM25Index<T extends IndexedDocument = IndexedDocument> {
  public readonly k1: number;
  public readonly b: number;
  public readonly exactMatchBoost: number;

  private docs: Map<string, T> = new Map();
  private docLengths: Map<string, number> = new Map();
  private docTokens: Map<string, string[]> = new Map();
  private invertedIndex: Map<string, Map<string, number>> = new Map();
  private totalLength: number = 0;

  constructor(options: BM25Options = {}) {
    this.k1 = options.k1 ?? 1.2;
    this.b = options.b ?? 0.75;
    this.exactMatchBoost = options.exactMatchBoost ?? 2.0;
  }

  /**
   * Subtoken-aware tokenizer:
   * Splits camelCase, PascalCase, snake_case, kebab-case, dots, colons, slashes, and whitespace.
   */
  public static tokenize(input: string): string[] {
    if (!input || typeof input !== 'string') return [];

    const spaced = input
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z0-9])/g, '$1 $2');

    const rawTokens = spaced.split(/[^a-zA-Z0-9]+/);
    const tokens: string[] = [];

    for (const raw of rawTokens) {
      const normalized = raw.trim().toLowerCase();
      if (normalized.length > 0) {
        tokens.push(normalized);
      }
    }

    return tokens;
  }

  public get size(): number {
    return this.docs.size;
  }

  public get avgDocLength(): number {
    if (this.docs.size === 0) return 0;
    return this.totalLength / this.docs.size;
  }

  public has(id: string): boolean {
    return this.docs.has(id);
  }

  public get(id: string): T | undefined {
    return this.docs.get(id);
  }

  public getAll(): T[] {
    return Array.from(this.docs.values());
  }

  public add(doc: T): void {
    if (!doc || !doc.id) {
      throw new Error('Document must have a valid id');
    }

    if (this.docs.has(doc.id)) {
      this.remove(doc.id);
    }

    const tokens = BM25Index.tokenize(`${doc.id} ${doc.text ?? ''}`);
    const docLen = tokens.length;

    this.docs.set(doc.id, doc);
    this.docLengths.set(doc.id, docLen);
    this.docTokens.set(doc.id, tokens);
    this.totalLength += docLen;

    const tfMap = new Map<string, number>();
    for (const term of tokens) {
      tfMap.set(term, (tfMap.get(term) ?? 0) + 1);
    }

    for (const [term, freq] of tfMap.entries()) {
      let postings = this.invertedIndex.get(term);
      if (!postings) {
        postings = new Map();
        this.invertedIndex.set(term, postings);
      }
      postings.set(doc.id, freq);
    }
  }

  public addBatch(docs: T[]): void {
    for (const doc of docs) {
      this.add(doc);
    }
  }

  public remove(id: string): boolean {
    if (!this.docs.has(id)) {
      return false;
    }

    const docLen = this.docLengths.get(id) ?? 0;
    this.totalLength -= docLen;
    this.docs.delete(id);
    this.docLengths.delete(id);

    const tokens = this.docTokens.get(id) ?? [];
    this.docTokens.delete(id);

    const uniqueTerms = new Set(tokens);
    for (const term of uniqueTerms) {
      const postings = this.invertedIndex.get(term);
      if (postings) {
        postings.delete(id);
        if (postings.size === 0) {
          this.invertedIndex.delete(term);
        }
      }
    }

    return true;
  }

  public clear(): void {
    this.docs.clear();
    this.docLengths.clear();
    this.docTokens.clear();
    this.invertedIndex.clear();
    this.totalLength = 0;
  }

  public search(query: string, options: { limit?: number; minScore?: number } = {}): SearchResult<T>[] {
    const limit = options.limit ?? 10;
    const minScore = options.minScore ?? 0.0001;

    if (this.docs.size === 0) return [];

    const queryTokens = BM25Index.tokenize(query);
    if (queryTokens.length === 0) return [];

    const nDocs = this.docs.size;
    const avgdl = this.avgDocLength;
    const scores = new Map<string, number>();

    const queryTermSet = new Set(queryTokens);
    const normalizedQueryRaw = query.trim().toLowerCase();

    for (const term of queryTokens) {
      const postings = this.invertedIndex.get(term);
      if (!postings || postings.size === 0) continue;

      const df = postings.size;
      const idf = Math.log(1 + (nDocs - df + 0.5) / (df + 0.5));

      for (const [docId, tf] of postings.entries()) {
        const docLen = this.docLengths.get(docId) ?? 1;
        const denominator = tf + this.k1 * (1 - this.b + this.b * (docLen / avgdl));
        const termScore = idf * ((tf * (this.k1 + 1)) / denominator);

        scores.set(docId, (scores.get(docId) ?? 0) + termScore);
      }
    }

    const results: SearchResult<T>[] = [];
    for (const [docId, score] of scores.entries()) {
      let finalScore = score;
      const doc = this.docs.get(docId);
      if (!doc) continue;

      const lowerId = doc.id.toLowerCase();
      if (lowerId === normalizedQueryRaw) {
        finalScore += this.exactMatchBoost * 3.0;
      } else if (lowerId.includes(normalizedQueryRaw) || normalizedQueryRaw.includes(lowerId)) {
        finalScore += this.exactMatchBoost;
      }

      const idTokens = BM25Index.tokenize(doc.id);
      for (const t of idTokens) {
        if (queryTermSet.has(t)) {
          finalScore += this.exactMatchBoost * 0.5;
        }
      }

      if (finalScore >= minScore) {
        results.push({
          id: docId,
          score: finalScore,
          document: doc,
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }
}

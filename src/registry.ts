/**
 * Gatehouse Tool Registry
 * Two-tier catalog manager integrating BM25 dynamic retrieval and TOON schema compaction.
 * Zero external dependencies.
 */

import { BM25Index } from './bm25.js';
import { TOON } from './toon.js';
import type { ToolDefinition, CompactToolSignature, ToolRetrievalResult } from './types.js';

export class ToolRegistry {
  private index: BM25Index<{ id: string; text: string; tool: ToolDefinition }>;
  private tools: Map<string, ToolDefinition> = new Map();

  constructor() {
    this.index = new BM25Index();
  }

  public get size(): number {
    return this.tools.size;
  }

  public register(tool: ToolDefinition): void {
    if (!tool || !tool.id) {
      throw new Error('Tool must have a valid id');
    }

    this.tools.set(tool.id, tool);

    const paramProps = (tool.parameters as any)?.properties;
    const paramNames = paramProps ? Object.keys(paramProps).join(' ') : '';

    const text = [
      tool.name,
      tool.description,
      tool.category ?? '',
      paramNames,
    ].join(' ');

    this.index.add({
      id: tool.id,
      text,
      tool,
    });
  }

  public registerBatch(tools: ToolDefinition[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  public unregister(id: string): boolean {
    const deleted = this.tools.delete(id);
    this.index.remove(id);
    return deleted;
  }

  public get(id: string): ToolDefinition | undefined {
    return this.tools.get(id);
  }

  public list(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  public clear(): void {
    this.tools.clear();
    this.index.clear();
  }

  /**
   * Tier 1: Search the catalog and return compact, token-optimized signatures.
   */
  public retrieveTools(query: string, options: { limit?: number; format?: 'toon' | 'json' } = {}): ToolRetrievalResult {
    const limit = options.limit ?? 10;
    const formatPref = options.format ?? 'toon';

    const matches = this.index.search(query, { limit });
    const compactList: CompactToolSignature[] = matches.map(m => {
      const t = m.document.tool;
      const req = Array.isArray((t.parameters as any)?.required) ? (t.parameters as any).required : [];
      return {
        id: t.id,
        name: t.name,
        description: t.description,
        lossy: t.lossy ?? true,
        category: t.category,
        requiredParams: req,
        score: Number(m.score.toFixed(4)),
      };
    });

    let payload: string;
    let formatUsed: 'toon' | 'json' = 'json';

    if (formatPref === 'toon' && compactList.length > 0) {
      payload = TOON.encode(compactList);
      formatUsed = payload.startsWith('[mcpproxy:toon/v1]') ? 'toon' : 'json';
    } else {
      payload = JSON.stringify(compactList, null, 2);
    }

    return {
      tools: compactList,
      format: formatUsed,
      payload,
      totalAvailable: this.tools.size,
      returnedCount: compactList.length,
    };
  }

  /**
   * Tier 2: Return full lossless schema for an explicitly selected tool.
   */
  public describeTool(id: string): ToolDefinition | undefined {
    const tool = this.tools.get(id);
    if (!tool) return undefined;

    return {
      ...tool,
      lossy: false,
    };
  }
}

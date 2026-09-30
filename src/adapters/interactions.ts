/**
 * Google Interactions API (/v1beta/interactions) Bridge
 * Generates defer_loading: true payloads and handles tool_search routing.
 */

import { ToolRegistry } from '../registry.js';
import type { ToolDefinition } from '../types.js';

export interface GoogleFunctionDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  defer_loading?: boolean;
}

export interface GoogleToolDeclaration {
  function_declarations: GoogleFunctionDeclaration[];
}

export class InteractionsAdapter {
  registry: ToolRegistry;
  constructor(registry: ToolRegistry) { this.registry = registry; }

  public generateToolsPayload(options: { deferLeafTools?: boolean } = {}): GoogleToolDeclaration[] {
    const deferLeaf = options.deferLeafTools ?? true;
    const immediateFunctions: GoogleFunctionDeclaration[] = [
      {
        name: 'retrieve_tools',
        description: 'Dynamic edge BM25 tool search. Returns compact signatures.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Capability keywords' },
            limit: { type: 'number', description: 'Max tools to return' },
          },
          required: ['query'],
        },
      },
      {
        name: 'describe_tool',
        description: 'Hydrate full uncompressed schema for a specific tool ID',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Tool identifier' },
          },
          required: ['id'],
        },
      },
    ];

    const deferredFunctions: GoogleFunctionDeclaration[] = [];

    for (const tool of this.registry.list()) {
      const decl: GoogleFunctionDeclaration = {
        name: tool.id,
        description: tool.description,
        parameters: tool.parameters,
      };

      if (deferLeaf) {
        decl.defer_loading = true;
        deferredFunctions.push(decl);
      } else {
        immediateFunctions.push(decl);
      }
    }

    const result: GoogleToolDeclaration[] = [{ function_declarations: immediateFunctions }];
    if (deferredFunctions.length > 0) {
      result.push({ function_declarations: deferredFunctions });
    }

    return result;
  }
}

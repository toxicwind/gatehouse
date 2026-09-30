/**
 * Model Context Protocol (MCP) Standard Implementation
 * Compatible with 2024-11-05 Specification.
 * Zero external dependencies.
 */

import { ToolRegistry } from '../registry.js';
import type { ToolDefinition } from '../types.js';

export const MCP_VERSION = '2024-11-05';

export interface JSONRPCRequest {
  jsonrpc: '2.0';
  id: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JSONRPCResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

/** Typed result contract for `initialize`. */
export interface MCPInitializeResult {
  protocolVersion: string;
  capabilities: { tools: { listChanged: boolean }; resources: Record<string, unknown> };
  serverInfo: { name: string; version: string };
}

/** Typed result contract for `tools/call`. */
export interface MCPToolCallResult {
  content: { type: string; text: string }[];
  isError: boolean;
}

export class MCPHandler {
  registry: ToolRegistry;
  serverInfo: { name: string; version: string };

  constructor(registry: ToolRegistry, serverInfo?: { name: string; version: string }) {
    this.registry = registry;
    this.serverInfo = serverInfo ?? { name: 'gatehouse', version: '1.0.0' };
  }

  public async handleMessage(req: JSONRPCRequest): Promise<JSONRPCResponse | null> {
    if (req.jsonrpc !== '2.0') {
      return {
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32600, message: 'Invalid Request: jsonrpc must be 2.0' },
      };
    }

    try {
      switch (req.method) {
        case 'initialize':
          return {
            jsonrpc: '2.0',
            id: req.id,
            result: {
              protocolVersion: MCP_VERSION,
              capabilities: {
                tools: { listChanged: false },
                resources: {},
              },
              serverInfo: this.serverInfo,
            },
          };

        case 'notifications/initialized':
          return null;

        case 'ping':
          return { jsonrpc: '2.0', id: req.id, result: 'pong' };

        case 'tools/list':
          return {
            jsonrpc: '2.0',
            id: req.id,
            result: {
              tools: [
                {
                  name: 'retrieve_tools',
                  description: 'Search catalog and retrieve compact signatures using BM25',
                  inputSchema: {
                    type: 'object',
                    properties: {
                      query: { type: 'string', description: 'Search keywords' },
                      limit: { type: 'number', description: 'Maximum tools to retrieve' },
                    },
                    required: ['query'],
                  },
                },
                {
                  name: 'describe_tool',
                  description: 'Get full lossless schema definition for a specific tool ID',
                  inputSchema: {
                    type: 'object',
                    properties: {
                      id: { type: 'string', description: 'Tool identifier' },
                    },
                    required: ['id'],
                  },
                },
              ],
            },
          };

        case 'tools/call': {
          const params = req.params as { name?: string; arguments?: Record<string, unknown> } | undefined;
          if (!params || !params.name) {
            return {
              jsonrpc: '2.0',
              id: req.id,
              error: { code: -32602, message: "Invalid params: 'name' is required" },
            };
          }

          if (params.name === 'retrieve_tools') {
            const query = String(params.arguments?.query ?? '');
            const limit = typeof params.arguments?.limit === 'number' ? params.arguments.limit : 8;
            const res = this.registry.retrieveTools(query, { limit });
            return {
              jsonrpc: '2.0',
              id: req.id,
              result: {
                content: [{ type: 'text', text: res.payload }],
                isError: false,
              },
            };
          }

          if (params.name === 'describe_tool') {
            const id = String(params.arguments?.id ?? '');
            const tool = this.registry.describeTool(id);
            if (!tool) {
              return {
                jsonrpc: '2.0',
                id: req.id,
                result: {
                  content: [{ type: 'text', text: `Tool '${id}' not found in registry.` }],
                  isError: true,
                },
              };
            }
            return {
              jsonrpc: '2.0',
              id: req.id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(tool, null, 2) }],
                isError: false,
              },
            };
          }

          return {
            jsonrpc: '2.0',
            id: req.id,
            result: {
              content: [{ type: 'text', text: `Tool '${params.name}' not found.` }],
              isError: true,
            },
          };
        }

        default:
          return {
            jsonrpc: '2.0',
            id: req.id,
            error: { code: -32601, message: `Method not found: ${req.method}` },
          };
      }
    } catch (err: any) {
      return {
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32603, message: err.message },
      };
    }
  }
}

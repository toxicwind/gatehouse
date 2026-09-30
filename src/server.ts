/**
 * Gatehouse Standalone Server
 * Dual-transport server: Unix Domain Socket and TCP JSON-RPC 2.0.
 */

import * as net from 'node:net';
import * as fs from 'node:fs';
import { ToolRegistry } from './registry.js';
import { MCPHandler, JSONRPCRequest } from './protocol/mcp.js';

export interface ServerOptions {
  socketPath?: string;
  port?: number;
  host?: string;
}

export class GatehouseServer {
  private registry: ToolRegistry;
  private mcp: MCPHandler;
  private server: net.Server | null = null;
  private options: ServerOptions;

  constructor(registry: ToolRegistry, options: ServerOptions = {}) {
    this.registry = registry;
    this.mcp = new MCPHandler(registry);
    this.options = options;
  }

  public async start(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.server = net.createServer(socket => {
        this.handleConnection(socket);
      });

      this.server.on('error', err => {
        reject(err);
      });

      if (this.options.socketPath) {
        const sockPath = this.options.socketPath;
        if (fs.existsSync(sockPath)) {
          try {
            fs.unlinkSync(sockPath);
          } catch {}
        }
        this.server.listen(sockPath, () => {
          resolve(`unix:${sockPath}`);
        });
      } else {
        const port = this.options.port ?? 9224;
        const host = this.options.host ?? '127.0.0.1';
        this.server.listen(port, host, () => {
          resolve(`tcp://${host}:${port}`);
        });
      }
    });
  }

  public async stop(): Promise<void> {
    return new Promise(resolve => {
      if (this.server) {
        this.server.close(() => {
          if (this.options.socketPath && fs.existsSync(this.options.socketPath)) {
            try {
              fs.unlinkSync(this.options.socketPath);
            } catch {}
          }
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  private handleConnection(socket: net.Socket): void {
    let buffer = '';

    socket.on('data', async chunk => {
      buffer += chunk.toString('utf-8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const request = JSON.parse(line) as JSONRPCRequest;
          const response = await this.mcp.handleMessage(request);
          if (response) {
            socket.write(JSON.stringify(response) + '\n');
          }
        } catch (err: any) {
          socket.write(
            JSON.stringify({
              jsonrpc: '2.0',
              id: null,
              error: { code: -32700, message: `Parse error: ${err.message}` },
            }) + '\n'
          );
        }
      }
    });
  }
}

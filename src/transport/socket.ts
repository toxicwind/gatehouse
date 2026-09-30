/**
 * Gatehouse IPC Socket Transport
 * Unix Domain Socket & Windows Named Pipe with length-prefixed and newline framing.
 * Zero external dependencies.
 */

import * as net from 'node:net';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

export type FramingMode = 'length-prefixed' | 'newline-delimited';

export interface SocketTransportOptions {
  socketPath?: string;
  framing?: FramingMode;
  heartbeatIntervalMs?: number;
  requestTimeoutMs?: number;
}

export interface WireMessage {
  id?: string | number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
  jsonrpc?: '2.0';
}

export class StreamFramer extends EventEmitter {
  private buffer: Buffer = Buffer.alloc(0);

  constructor(
    private readonly socket: net.Socket,
    private readonly mode: FramingMode = 'newline-delimited'
  ) {
    super();
    this.socket.on('data', (chunk: Buffer) => this.handleData(chunk));
    this.socket.on('error', (err: Error) => this.emit('error', err));
    this.socket.on('close', (hadError: boolean) => this.emit('close', hadError));
  }

  private handleData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);

    if (this.mode === 'length-prefixed') {
      while (this.buffer.length >= 4) {
        const messageLength = this.buffer.readUInt32BE(0);
        if (this.buffer.length < 4 + messageLength) {
          break;
        }

        const messageBytes = this.buffer.subarray(4, 4 + messageLength);
        this.buffer = this.buffer.subarray(4 + messageLength);

        try {
          const parsed = JSON.parse(messageBytes.toString('utf-8')) as WireMessage;
          this.emit('message', parsed);
        } catch (err: any) {
          this.emit('protocol_error', new Error(`Failed to parse length-prefixed JSON: ${err.message}`));
        }
      }
    } else {
      let newlineIdx = this.buffer.indexOf(0x0a); // '\n'
      while (newlineIdx !== -1) {
        const lineBytes = this.buffer.subarray(0, newlineIdx);
        this.buffer = this.buffer.subarray(newlineIdx + 1);

        if (lineBytes.length > 0) {
          try {
            const parsed = JSON.parse(lineBytes.toString('utf-8')) as WireMessage;
            this.emit('message', parsed);
          } catch (err: any) {
            this.emit('protocol_error', new Error(`Failed to parse newline-delimited JSON: ${err.message}`));
          }
        }
        newlineIdx = this.buffer.indexOf(0x0a);
      }
    }
  }

  public send(msg: WireMessage): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.socket.destroyed || !this.socket.writable) {
        return reject(new Error('Socket is closed or not writable'));
      }

      const jsonStr = JSON.stringify(msg);
      const payload = Buffer.from(jsonStr, 'utf-8');

      if (this.mode === 'length-prefixed') {
        const header = Buffer.alloc(4);
        header.writeUInt32BE(payload.length, 0);
        const packet = Buffer.concat([header, payload]);
        this.socket.write(packet, (err) => (err ? reject(err) : resolve()));
      } else {
        const packet = Buffer.concat([payload, Buffer.from('\n', 'utf-8')]);
        this.socket.write(packet, (err) => (err ? reject(err) : resolve()));
      }
    });
  }
}

export class SocketServer extends EventEmitter {
  private server: net.Server | null = null;
  private readonly clients = new Map<string, { socket: net.Socket; framer: StreamFramer }>();
  public readonly socketPath: string;
  private readonly framing: FramingMode;

  constructor(options?: SocketTransportOptions) {
    super();
    this.framing = options?.framing ?? 'newline-delimited';
    this.socketPath = options?.socketPath ?? SocketServer.getDefaultSocketPath('gatehouse.sock');
  }

  public static getDefaultSocketPath(filename: string): string {
    if (process.platform === 'win32') {
      return path.join('\\\\?\\pipe', filename);
    }
    const runtimeDir = process.env.XDG_RUNTIME_DIR || os.tmpdir();
    return path.join(runtimeDir, filename);
  }

  public async start(): Promise<void> {
    if (process.platform !== 'win32' && fs.existsSync(this.socketPath)) {
      try {
        fs.unlinkSync(this.socketPath);
      } catch {}
    }

    return new Promise((resolve, reject) => {
      this.server = net.createServer((socket: net.Socket) => {
        const clientId = randomUUID();
        const framer = new StreamFramer(socket, this.framing);
        this.clients.set(clientId, { socket, framer });

        this.emit('client_connected', { clientId });

        framer.on('message', (msg: WireMessage) => {
          this.emit('message', { clientId, message: msg, respond: (res: WireMessage) => framer.send(res) });
        });

        framer.on('error', (err: Error) => {
          this.emit('client_error', { clientId, error: err });
        });

        socket.on('close', () => {
          this.clients.delete(clientId);
          this.emit('client_disconnected', { clientId });
        });
      });

      this.server.on('error', (err) => reject(err));

      this.server.listen(this.socketPath, () => {
        if (process.platform !== 'win32') {
          try {
            fs.chmodSync(this.socketPath, 0o600);
          } catch {}
        }
        resolve();
      });
    });
  }

  public async close(): Promise<void> {
    for (const { socket } of this.clients.values()) {
      socket.destroy();
    }
    this.clients.clear();

    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => {
        if (process.platform !== 'win32' && fs.existsSync(this.socketPath)) {
          try {
            fs.unlinkSync(this.socketPath);
          } catch {}
        }
        this.server = null;
        resolve();
      });
    });
  }
}

# Gatehouse Quickstart Guide

Get up and running with Gatehouse in under 60 seconds.

## 1. Prerequisites
- Bun (v1.0.0+) or Node.js (v18.0.0+)

## 2. Starting the Daemon
```bash
# Start Unix domain socket listener
bun run bin/gatehouse.ts serve --socket /tmp/gatehouse.sock

# Or start on TCP
bun run bin/gatehouse.ts serve --port 9224
```

## 3. Integrating with Claude Desktop / Cursor MCP
Add the following to your claude_desktop_config.json:

```json
{
  "mcpServers": {
    "gatehouse": {
      "command": "bun",
      "args": ["run", "bin/gatehouse.ts", "serve", "--socket", "/tmp/gatehouse.sock"]
    }
  }
}
```

## 4. Running Benchmarks
```bash
bun run benchmarks/synthetic-estate.ts
```

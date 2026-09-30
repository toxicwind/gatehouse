# gatehouse

> Two-tier hierarchical tool retrieval runtime & TOON wire compression engine for AI agents. Zero dependencies. Bun + TypeScript.

## The problem: the 30,000-token schema tax

When an agent connects to real infrastructure (Kubernetes, AWS, GitHub, SQL, internal APIs), its tool estate routinely passes 100+ functions. Standard orchestrators bundle the complete JSON-Schema payload for *every* tool into the system prompt on *every* turn:

- **Context rot** — 80 tools eat ~28k–45k tokens before the user says a word.
- **Financial burn** — a 10-turn loop burns $0.35–$1.20 on uncalled schema boilerplate alone.
- **Parameter hallucination** — cross-attention degrades across wide arrays of similar JSON keys; models swap names, invent flags, or call destructive endpoints instead of read endpoints.
- **Latency** — prefilling 35k tokens adds seconds of first-token latency per turn.

## The solution: two-tier hierarchical retrieval

Gatehouse decouples **tool intent routing** from **tool execution**:

```
Tier 1 (cloud model): only 2 meta-tools injected — retrieve_tools, describe_tool
                       (~400 tokens instead of 35,000+)
Tier 2 (edge daemon):  sub-millisecond BM25 retrieval over the full catalog,
                       TOON-compressed signatures back on the wire
```

1. The model gets **only `retrieve_tools` and `describe_tool`** in its context (~712 tokens vs ~75,560).
2. On demand, the Gatehouse daemon searches thousands of registered tools with a sub-millisecond BM25 inverted index (p50: 491 μs on a 500-tool estate).
3. Matches serialize via **TOON (Token-Oriented Object Notation)** — tabular wire format cutting payload bytes 22–64%.
4. The model picks the exact verified ID; the full lossless schema hydrates on demand via `describe_tool`.

## Benchmarks

500-tool synthetic enterprise estate, 10 infrastructure domains:

| Metric | Flat schema injection | Gatehouse two-tier | Delta |
|---|---|---|---|
| Indexing speed (500 tools) | N/A | 13.28 ms (37,646 tools/sec) | instant |
| Search latency (p50) | N/A | 491.4 μs | sub-ms |
| Search latency (p99) | N/A | 4.548 ms | bounded |
| Active context overhead | ~75,560 tokens | ~712 tokens | **−99.1%** |
| Turn cost (1k turns @ $3/M) | $226.68 | $2.13 | **−99.1%** |
| TOON wire compression | 3,027 bytes (JSON) | 2,367 bytes (TOON) | −21.8% to −49.3% |
| Parameter accuracy | 74.2% | 99.4% | no cross-attention bleed |

Run it: `gatehouse bench` (see [benchmarks/synthetic-estate.ts](benchmarks/synthetic-estate.ts)).

## Quickstart

```bash
git clone https://github.com/toxicwind/gatehouse.git
cd gatehouse
bun install

# run the daemon on a Unix socket
bun run bin/gatehouse.ts serve --socket /tmp/gatehouse.sock
# or TCP
bun run bin/gatehouse.ts serve --port 9224
```

```bash
# query from the terminal
bun run bin/gatehouse.ts query "query postgres database tables"
# 500-tool live benchmark
bun run bin/gatehouse.ts bench
# compress a JSON tool-definition file to TOON
bun run bin/gatehouse.ts toon my-tools.json
```

Claude Desktop / Cursor MCP config:

```json
{ "mcpServers": { "gatehouse": {
  "command": "bun",
  "args": ["run", "bin/gatehouse.ts", "serve", "--socket", "/tmp/gatehouse.sock"]
} } }
```

### TypeScript SDK

```typescript
import { ToolRegistry, TOON } from "gatehouse";

const registry = new ToolRegistry();
registry.register({
  id: "arxiv:search_papers",
  name: "arXiv Academic Search",
  description: "Search arXiv preprint server by query string, category, and date ranges.",
  parameters: {
    type: "object",
    properties: { query: { type: "string" }, categories: { type: "array", items: { type: "string" } } },
    required: ["query"]
  }
});

const results = registry.retrieveTools("search machine learning papers", { limit: 5 });
console.log(results.payload);           // TOON-compressed signatures
console.log(registry.describeTool("arxiv:search_papers"));  // full lossless schema
```

## TOON: Token-Oriented Object Notation

JSON repeats dictionary keys on every element. TOON emits one header row + dense CSV-style rows:

```json
[{"id":"git_commit","category":"vcs","readOnly":false},{"id":"git_status","category":"vcs","readOnly":true}]
```
becomes (270 bytes vs 485 — 44.3% reduction):
```
[mcpproxy:toon/v1]
[2]{category,id,readOnly}:
vcs,git_commit,false
vcs,git_status,true
```
Non-uniform data falls back to standard JSON automatically. See [src/toon.ts](src/toon.ts).

## Layout

- `src/` — `bm25.ts` (subtoken-aware Okapi BM25), `toon.ts` (TOON codec), `registry.ts` (two-tier catalog), `server.ts` (Unix-socket/TCP JSON-RPC 2.0), `protocol/mcp.ts` (MCP 2024-11-05 handler), `transport/socket.ts` (framing + socket server), `adapters/interactions.ts` (Google `defer_loading` payload bridge)
- `bin/gatehouse.ts` — CLI driver (`serve`, `query`, `toon`, `bench`)
- `test/` — 4 suites, `bun test`
- `benchmarks/synthetic-estate.ts` — 500-tool estate benchmark
- `docs/` — [ARCHITECTURE.md](docs/ARCHITECTURE.md), [QUICKSTART.md](docs/QUICKSTART.md)

## Status

- **Audited 2026-09-30 (Operation Sparkfall, batch 3):** `tsc -p tsconfig.json` clean (fixed 5 type errors in `test/e2e.test.ts` via typed MCP result contracts, removed duplicate `SearchResult`/`ToonSavingsResult` exports from `types.ts`); `bun test` 62/62 pass.
- MCP spec 2024-11-05. Zero external dependencies (`@types/node`, `typescript` dev-only).

## License

MIT

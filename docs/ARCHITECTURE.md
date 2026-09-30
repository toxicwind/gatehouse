# Gatehouse Technical Architecture Specification
**Document Version:** 1.0.0
**Target Runtimes:** Bun v1.2+, Node.js v18+ (ESM)

---

## 1. Architectural Motivation

Modern foundation models collapse in accuracy, skyrocket in per-turn cost, and suffer catastrophic parameter hallucination when forced to ingest flat OpenAPI/JSON-Schema catalogs containing 50+ tools.

Let the total tool estate be T = {t1, t2, ..., tN}. In flat injection architectures, as N >= 50, static schema definitions consume upwards of 30,000 to 75,000 tokens before the user issues a query.

Gatehouse substitutes this with an on-demand, two-tier parametric discovery protocol:

F_BM25(UserQuery, T) -> T_active, where |T_active| << |T|

---

## 2. Two-Tier Discovery Protocol

### Tier-1: Cloud Meta-Tools
The model is provisioned with exactly two universal meta-tools:
- `retrieve_tools(query, limit?)`: Evaluates semantic intents against the edge catalog.
- `describe_tool(id)`: Hydrates the full, lossless schema for an explicitly selected tool identifier.

### Tier-2: Edge Gatehouse Daemon
When `retrieve_tools` is called, Gatehouse evaluates the query against an in-memory Okapi BM25 inverted index across thousands of registered tools in sub-millisecond latency (p50: 491 us).

---

## 3. TOON (Token-Oriented Object Notation) Wire Protocol

TOON eliminates redundant dictionary key definitions across uniform arrays:

```
[mcpproxy:toon/v1]
[N]{key1,key2,...}:
val1,val2,...
val1,val2,...
```

### Uniform Array Gating Heuristic
Gatehouse evaluates whether:

Density Ratio = Bytes_TOON / Bytes_JSON < 0.90

If true, TOON is emitted; otherwise, standard JSON is preserved.

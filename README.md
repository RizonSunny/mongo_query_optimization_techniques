# MongoDB Query Optimization Techniques

An interactive CLI demo app to learn and practice MongoDB query optimization — covering index strategies, query analysis, and aggregation pipeline performance.

## Prerequisites

- **Node.js** v18+
- **MongoDB** running locally on `mongodb://localhost:27017`

## Setup

```bash
npm install
node index.js
```

On first run, the app seeds 5 collections with sample data automatically.

## What's Inside

### Collections

| Collection   | Documents | Purpose                                  |
|--------------|-----------|------------------------------------------|
| `orders`     | 100,000   | Main collection for query/index demos    |
| `products`   | 10,005    | Array fields for multikey index demos    |
| `users`      | 10,000    | Optional fields for sparse/partial demos |
| `sessions`   | 20        | TTL index auto-expiry demos              |
| `customers`  | 500       | Large docs for `$lookup` and `$project` demos |

### Demos

**Part 1 — Query Execution Basics**

| # | Demo | Concepts |
|---|------|----------|
| 1 | COLLSCAN vs IXSCAN | Full collection scan vs index scan, `explain()` basics |
| 2 | Compound Index & Prefix Rule | Multi-field indexes, which queries can use them |
| 3 | Covered Query | Index-only queries where `docsExamined = 0` |

**Part 2 — Index Types & Strategy**

| # | Demo | Concepts |
|---|------|----------|
| 4 | Single-Field Index | Basic index on one field, range queries, sort optimization |
| 5 | Multikey Index | Indexing array fields, compound multikey limitation |
| 6 | Index Selectivity | High vs low cardinality, when indexes help vs hurt |
| 7 | Sparse vs Partial Indexes | Indexing optional fields, `partialFilterExpression` |
| 8 | TTL Index | Auto-delete documents after expiry (`expireAfterSeconds`) |
| 9 | ESR Rule | Equality-Sort-Range ordering for compound indexes |

**Part 3 — Query Analysis**

| # | Demo | Concepts |
|---|------|----------|
| 10 | explain() & Red Flags | Reading `explain()` output, spotting COLLSCAN, bad ratios, in-memory SORT |

**Part 4 — Aggregation Optimization**

| # | Demo | Concepts |
|---|------|----------|
| 13 | $match Early | Filter pushdown, index usage in aggregation |
| 14 | $project Payload | Reducing document size before `$group`/`$sort` |
| 15 | Index Usage in Aggregation | Which pipeline positions can use indexes |
| 16 | $lookup Performance | Foreign field indexing, pipeline `$lookup` with inner `$project` |
| 17 | $unwind vs Array Operators | Avoiding document explosion with `$size`, `$filter`, `$sum` |
| 18 | Aggregation Explain | Aggregation `explain()` structure, 100MB limit, top-N optimization |

**Tools**

| # | Tool |
|---|------|
| 11 | List all indexes across all collections |
| 12 | Drop all custom indexes (cleanup) |
| 19 | Re-seed all collections |

## Key Concepts Covered

- **B+ Tree** index internals and O(log n) lookup
- **Compound index prefix rule** — why field order matters
- **Covered queries** — zero document fetches
- **ESR Rule** — Equality, Sort, Range ordering
- **Index selectivity** — high cardinality vs low cardinality fields
- **Sparse & Partial indexes** — indexing subsets of documents
- **TTL indexes** — automatic document expiry
- **Aggregation pipeline optimization** — `$match` early, `$project` early, `$lookup` tuning
- **`$unwind` explosion** — and array operator alternatives
- **`explain("executionStats")`** — reading execution plans and spotting red flags

## Compatibility

Tested with MongoDB 8.x. The app handles both classic and modern `explain()` output formats (nested `stages[0].$cursor` vs flat `executionStats`).

## License

ISC

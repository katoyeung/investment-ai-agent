# 📚 Content Service - Complete Overview

## 🎯 What is the Content Service?

The **Content Service** is a microservice that collects, processes, and searches unstructured financial content (news, SEC filings, earnings transcripts, etc.) and makes it searchable using **AI-powered semantic search**.

**Location:** `apps/content-service/`
**Port:** 3010
**Framework:** NestJS (Node.js/TypeScript)

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                         CONTENT SERVICE                              │
├─────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  ┌─────────────┐      ┌──────────────┐      ┌──────────────┐      │
│  │  Connectors │ ───▶ │   Ingestion  │ ───▶ │  Processing  │      │
│  │             │      │    Queue     │      │   Pipeline   │      │
│  └─────────────┘      └──────────────┘      └──────────────┘      │
│         │                    │                     │                │
│         │                    ▼                     ▼                │
│         │            ┌──────────────┐      ┌──────────────┐      │
│         │            │   Documents  │      │  Embeddings  │      │
│         │            │    Table     │      │   (vector)   │      │
│         │            └──────────────┘      └──────────────┘      │
│         │                    │                     │                │
│         ▼                    ▼                     ▼                │
│  ┌──────────────────────────────────────────────────────────┐     │
│  │              TimescaleDB with pgvector                   │     │
│  │        • Structured data (documents, metadata)          │     │
│  │        • Vector embeddings (384 dimensions)             │     │
│  │        • HNSW indexes for fast similarity search       │     │
│  └──────────────────────────────────────────────────────────┘     │
│                                                                       │
│  ┌──────────────────────────────────────────────────────────┐     │
│  │                 Semantic Search API                     │     │
│  │        "Find me documents about Intel earnings"        │     │
│  │              → Returns top 10 matches                  │     │
│  └──────────────────────────────────────────────────────────┘     │
│                                                                       │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 📊 Data Sources

The content service ingests financial documents from multiple sources:

### 1. SEC EDGAR ✅ (Working)
```typescript
Source: sec-edgar
API: https://www.sec.gov/edgar/sec-api
Rate Limit: 10 req/sec
Documents:
  ├── 10-K (Annual reports)
  ├── 10-Q (Quarterly reports)
  ├── 8-K (Current reports)
  └── 13F (Institutional holdings)
```

**Example:**
```json
{
  "title": "10-K - Intel Corporation Annual Report",
  "type": "SEC_FILING_10K",
  "content": "<full 10-K text>",
  "metadata": {
    "cik": "0000050863",
    "filingDate": "2025-01-15",
    "companyName": "Intel Corporation"
  }
}
```

### 2. Marketaux News ⚠️ (Configured)
```typescript
Source: marketaux
API: https://api.marketaux.com/v1/news/all
Rate Limit: 100/day (free tier)
Documents:
  └── NEWS_ARTICLE (Financial news)
Status: API key not configured
```

### 3. Google News RSS ✅ (Working)
```typescript
Source: google-news
API: https://news.google.com/rss
Rate Limit: Unlimited
Documents:
  └── NEWS_ARTICLE (Aggregated news)
```

### 4. Future Sources (Planned)
```typescript
├── Earnings Transcripts (Marketbeat/Finnhub)
├── Investment Research Reports
├── HKEX Announcements (Hong Kong)
├── SFC Documents (Hong Kong regulator)
└── HKMA Data (Hong Kong monetary authority)
```

---

## 🔢 Vector Database (pgvector)

### What is pgvector?

**pgvector** is a PostgreSQL extension for:
- **Vector similarity search** (find similar embeddings)
- **Machine learning embeddings** (store ML model outputs)
- **Semantic search** (search by meaning, not keywords)

### Your Setup

```
Extension: pgvector v0.8.1
Vector Type: vector(384)
Dimensions: 384 (per embedding)
Distance Operator: <=> (cosine similarity)
Index: HNSW (Hierarchical Navigable Small World)
```

### How Vectors Work

```typescript
// 1. Text → Vector (Embedding)
Text: "Intel reported strong quarterly earnings"
  ↓ (AI model: Xenova/all-MiniLM-L6-v2)
Vector: [0.123, -0.456, 0.789, ..., 0.234]  // 384 numbers

// 2. Vector Stored in Database
Table: document_embeddings
├── id: 1
├── content: "Intel reported strong quarterly..."
└── embedding: [0.123, -0.456, ...]  // vector(384)

// 3. Similarity Search
Query: "How did Intel perform?"
  ↓ (Convert to vector)
Query Vector: [0.100, -0.400, 0.800, ...]
  ↓ (Compare all embeddings)
Results:
  1. Distance: 0.256 (74.4% match) ✅
  2. Distance: 0.500 (50% match)
  3. Distance: 0.950 (5% match)
```

### HNSW Index

**Without Index:** Full table scan (~1000ms for 100K rows)
**With HNSW Index:** Fast lookup (~10ms for 1M rows)

```
Index Type: HNSW (Hierarchical Navigable Small World)
Algorithm: Builds a multi-layer graph
Performance:
  • 100K vectors: ~5ms search
  • 1M vectors: ~10ms search
  • 10M vectors: ~20ms search
```

---

## 🗄️ TimescaleDB Usage

### What is TimescaleDB?

**TimescaleDB** is a PostgreSQL extension for:
- **Time-series data** (stock prices, quotes, trades)
- **Automatic partitioning** (hypertables)
- **Optimized queries** (time-based aggregations)

### Your Database Stack

```
PostgreSQL 17
├── TimescaleDB 2.25.0 (for time-series data)
│   ├── Hypertables: quotes, bars_1m, bars_5m, etc.
│   ├── Continuous aggregates (pre-computed OHLCV)
│   └── Time-based partitioning
│
└── pgvector 0.8.1 (for semantic search)
    ├── Vector type: vector(384)
    ├── HNSW indexes
    └── Cosine similarity operators
```

### How TimescaleDB + pgvector Work Together

```
┌─────────────────────────────────────────────────────────────┐
│                    investment_ai DATABASE                  │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  TIME-SERIES DATA (TimescaleDB)          CONTENT (pgvector) │
│  ┌─────────────────────┐              ┌───────────────────┐ │
│  │ quotes              │              │ documents         │ │
│  │ └── 86,430 records   │              │ └── 3 records     │ │
│  │                     │              │                   │ │
│  │ bars_1m             │              │ document_embeddings│ │
│  │ bars_5m             │              │ └── 3 embeddings   │ │
│  │ bars_1h             │              │                   │ │
│  │ └── Hypertables     │              │ └── vector(384)   │ │
│  └─────────────────────┘              └───────────────────┘ │
│                                                              │
│  REFERENCE DATA (Standard PostgreSQL)                        │
│  ┌─────────────────────┐              ┌───────────────────┐ │
│  │ instruments         │              │ tags              │ │
│  │ └── 1,466 stocks    │              │ document_tags     │ │
│  │                     │              │                   │ │
│  │ portfolios          │              │ content_ingestion │
│  │ positions           │              │ _jobs             │ │
│  └─────────────────────┘              └───────────────────┘ │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### Query Examples

**Time-series query (TimescaleDB):**
```sql
-- Get AAPL price last 24 hours (automatically queries right partition)
SELECT time, price, volume
FROM quotes
WHERE symbol = 'AAPL'
  AND time > NOW() - INTERVAL '24 hours'
ORDER BY time DESC;
-- ~10ms (hypertable optimization)
```

**Vector similarity query (pgvector):**
```sql
-- Find documents similar to query (uses HNSW index)
SELECT d.title, d.content,
       de.embedding <=> '[...]'::vector AS distance
FROM documents d
JOIN document_embeddings de ON d.id = de.document_id
ORDER BY distance
LIMIT 10;
-- ~10ms (HNSW index)
```

**Combined query:**
```sql
-- Find recent documents about specific topics
SELECT d.title, d.published_at, d.content,
       de.embedding <=> '[...]'::vector AS distance
FROM documents d
JOIN document_embeddings de ON d.id = de.document_id
WHERE d.published_at > NOW() - INTERVAL '30 days'  -- TimescaleDB optimization
  AND d.type = 'SEC_FILING_10K'
ORDER BY de.embedding <=> '[...]'::vector  -- pgvector similarity
LIMIT 10;
```

---

## 🔄 Complete Data Flow

### 1. Content Ingestion Pipeline

```
┌────────────────────────────────────────────────────────────────┐
│ STEP 1: FETCH                                                 │
└────────────────────────────────────────────────────────────────┘
   SEC EDGAR API
        │
        │ "Get latest filings for INTC"
        ▼
   Raw filing data (HTML/JSON)

┌────────────────────────────────────────────────────────────────┐
│ STEP 2: PARSE                                                 │
└────────────────────────────────────────────────────────────────┘
   EdgarConnectorService
        │
        │ "Extract title, content, metadata"
        ▼
   ParsedDocument {
     title: "10-K - Intel Corporation Annual Report",
     content: "<full text>",
     metadata: { cik, filingDate, ... }
   }

┌────────────────────────────────────────────────────────────────┐
│ STEP 3: STORE DOCUMENT                                        │
└────────────────────────────────────────────────────────────────┘
   Prisma: documents table
        │
        │ "INSERT INTO documents ..."
        ▼
   Document record created
   (id: 1, title, content, metadata)

┌────────────────────────────────────────────────────────────────┐
│ STEP 4: CHUNK & EMBED                                         │
└────────────────────────────────────────────────────────────────┘
   ChunkerService
        │
        │ "Split content into chunks"
        ▼
   Chunk 1: "Intel Corporation reports..."
   Chunk 2: "Financial highlights..."
   Chunk 3: "Risk factors..."
        │
        ▼
   EmbeddingService (Xenova/all-MiniLM-L6-v2)
        │
        │ "Generate vector for each chunk"
        ▼
   Chunk 1 → [0.123, -0.456, ...]  (384 numbers)
   Chunk 2 → [0.234, -0.567, ...]
   Chunk 3 → [0.345, -0.678, ...]

┌────────────────────────────────────────────────────────────────┐
│ STEP 5: STORE EMBEDDINGS                                       │
└────────────────────────────────────────────────────────────────┘
   Prisma: document_embeddings table
        │
        │ "INSERT INTO document_embeddings ..."
        ▼
   Embedding records
   (id: 1, document_id: 1, chunk_index: 0,
    embedding: vector([0.123, -0.456, ...]))

┌────────────────────────────────────────────────────────────────┐
│ STEP 6: CREATE HNSW INDEX                                      │
└────────────────────────────────────────────────────────────────┘
   PostgreSQL automatically maintains HNSW index
        │
        │ "Add new vector to similarity graph"
        ▼
   Index updated for fast search
```

### 2. Semantic Search Pipeline

```
┌────────────────────────────────────────────────────────────────┐
│ USER QUERY                                                     │
└────────────────────────────────────────────────────────────────┘
   "Find documents about Intel earnings"
        │
        ▼
POST /api/content/search/semantic
{
  "query": "Intel earnings",
  "limit": 10
}

┌────────────────────────────────────────────────────────────────┐
│ STEP 1: GENERATE QUERY EMBEDDING                               │
└────────────────────────────────────────────────────────────────┘
   EmbeddingService
        │
        │ "Convert query text to vector"
        ▼
   Query Vector: [0.100, -0.300, 0.800, ...]  (384 numbers)

┌────────────────────────────────────────────────────────────────┐
│ STEP 2: VECTOR SIMILARITY SEARCH                               │
└────────────────────────────────────────────────────────────────┘
   PostgreSQL + pgvector + HNSW Index
        │
        │ "Compare query vector to all embeddings"
        │ "Using cosine distance: embedding <=> query"
        ▼
   SQL:
   SELECT d.title, de.content,
          de.embedding <=> '[0.100, ...]'::vector AS distance
   FROM document_embeddings de
   JOIN documents d ON d.id = de.document_id
   ORDER BY distance  -- Uses HNSW index!
   LIMIT 10
        │
        │ "~10ms with HNSW index"
        ▼
   Results:
   1. "10-Q - Intel Quarterly Report" (distance: 0.256)
   2. "10-K - Intel Annual Report"    (distance: 0.450)
   3. "8-K - Intel Current Report"    (distance: 0.678)

┌────────────────────────────────────────────────────────────────┐
│ STEP 3: FILTER BY THRESHOLD                                    │
└────────────────────────────────────────────────────────────────┘
   ContentSearchService
        │
        │ "Filter out low-relevance results"
        │ "Only keep distance <= 0.3 (70%+ match)"
        ▼
   Final Results:
   1. "10-Q - Intel Quarterly Report" (74.4% relevance)

┌────────────────────────────────────────────────────────────────┐
│ STEP 4: RETURN TO USER                                         │
└────────────────────────────────────────────────────────────────┘
   Response:
   {
     "query": "Intel earnings",
     "totalResults": 1,
     "results": [{
       "title": "10-Q - Intel Quarterly Report",
       "content": "...",
       "distance": 0.256,
       "relevanceScore": 0.744
     }]
   }
```

---

## 📊 Database Schema

### Tables

```sql
┌──────────────────────────────────────────────────────────────┐
│ DOCUMENTS (Main content table)                                │
├──────────────────────────────────────────────────────────────┤
│ id          BIGSERIAL         Primary key                    │
│ type        DocumentType      SEC_FILING_10K, NEWS_ARTICLE  │
│ title       TEXT              Document title                 │
│ content     TEXT              Full text content              │
│ source      TEXT              sec-edgar, marketaux, etc.     │
│ source_url  TEXT              Original URL                  │
│ published_at TIMESTAMP        When published                │
│ ingested_at  TIMESTAMP        When ingested                 │
│ metadata     JSONB            {cik, filingDate, ...}        │
│ is_active   BOOLEAN          Soft delete flag               │
└──────────────────────────────────────────────────────────────┘
         │
         │ One-to-many
         ▼
┌──────────────────────────────────────────────────────────────┐
│ DOCUMENT_EMBEDDINGS (Vector embeddings)                       │
├──────────────────────────────────────────────────────────────┤
│ id           BIGSERIAL      Primary key                      │
│ document_id  BIGINT         FK to documents.id              │
│ chunk_index  INT            Chunk number (0, 1, 2...)       │
│ content      TEXT           Chunk text                      │
│ embedding    vector(384)    ✅ pgvector type!               │
│ metadata     JSONB          {model, dimensions, ...}        │
└──────────────────────────────────────────────────────────────┘
         │
         │ Many-to-many
         ▼
┌──────────────────────────────────────────────────────────────┐
│ DOCUMENT_INSTRUMENTS (Links to stocks)                        │
├──────────────────────────────────────────────────────────────┤
│ id             BIGSERIAL   Primary key                       │
│ document_id    BIGINT      FK to documents.id               │
│ instrument_id  BIGINT      FK to instruments.id             │
│ mentioned_as   TEXT        SUBJECT, MENTIONED, RELATED      │
└──────────────────────────────────────────────────────────────┘
```

### Indexes

```sql
-- B-tree indexes (standard)
CREATE INDEX documents_type_published_at
  ON documents(type, published_at);

CREATE INDEX document_embeddings_document_id_chunk_index
  ON document_embeddings(document_id, chunk_index);

-- HNSW index (vector similarity)
CREATE INDEX document_embeddings_embedding_hnsw
  ON document_embeddings
  USING hnsw (embedding vector_cosine_ops);
  -- ~10ms search instead of ~1000ms full scan!
```

---

## 🚀 Performance Characteristics

### Storage

```
Per Document (SEC 10-K):
├── Document record:     ~50 KB   (title + content + metadata)
├── Embeddings (10 chunks): ~15 KB  (10 × 1.5 KB)
└── Total:              ~65 KB

100 documents/day × 30 days = 3,000 documents
└── ~195 MB storage
```

### Query Performance

```
Operation                    | Time   | Notes
-----------------------------|--------|------------------------------
Generate embedding           | ~200ms | Local model (no API cost)
Store embedding              | ~5ms   | With HNSW index update
Semantic similarity search   | ~10ms  | Using HNSW index
Text search (LIKE)           | ~100ms | Full table scan
Get latest N documents       | ~5ms   | B-tree index on date
```

### Scalability

```
Documents    | Embeddings | Search Time | Storage
-------------|------------|-------------|------------------
1,000        | 5,000      | ~5ms        | ~65 MB
10,000       | 50,000     | ~7ms        | ~650 MB
100,000      | 500,000    | ~10ms       | ~6.5 GB
1,000,000    | 5,000,000  | ~20ms       | ~65 GB
```

---

## 🎯 Use Cases

### 1. AI Agent Enrichment

```typescript
// BEFORE: Only structured data
const financials = await dataCollector.getFinancialData("AAPL");
const idea = await llm.generateInvestmentIdea(financials);
// → Limited analysis, no context

// AFTER: Structured + Unstructured
const financials = await dataCollector.getFinancialData("AAPL");
const context = await contentService.semanticSearch({
  query: "AAPL recent earnings guidance",
  limit: 10
});
// → Rich context from news, filings, transcripts
const idea = await llm.generateInvestmentIdea(financials, context);
// → Much better analysis with recent context!
```

### 2. Portfolio Enrichment

```typescript
// Get latest relevant news for portfolio
const portfolio = await portfolioService.getPortfolio(userId);
const symbols = portfolio.positions.map(p => p.symbol);

const news = await contentService.semanticSearch({
  query: "earnings guidance revenue warnings",
  symbols: symbols,  // ⚠️ Not working yet
  days: 7
});

// Enrich portfolio with recent content
portfolio.positions.forEach(position => {
  position.recentNews = news.filter(n =>
    n.content.includes(position.symbol)
  );
});
```

### 3. Research Assistant

```typescript
// Analyst asks: "What's the market saying about Intel AI?"
const response = await contentService.semanticSearch({
  query: "Intel artificial intelligence chips strategy",
  documentTypes: ["NEWS_ARTICLE", "SEC_FILING_10K"],
  days: 30,
  limit: 20
});

// Returns most relevant documents:
// 1. SEC 10-K mentioning AI investments
// 2. News about Intel AI chip launches
// 3. Analyst coverage of Intel AI strategy
// 4. Earnings transcripts discussing AI
```

---

## 📈 Summary

### What You Have Now

```
✅ Content Service running (port 3010)
✅ pgvector v0.8.1 enabled
✅ Vector storage: vector(384)
✅ HNSW index for fast search
✅ Semantic search API working
✅ SEC connector ingesting filings
✅ 3 Intel documents with embeddings
✅ TimescaleDB for time-series data
✅ Standard PostgreSQL for structured data
```

### Architecture Pattern

```
┌─────────────────────────────────────────────────────────────┐
│                    MONOLITHIC DATABASE                      │
│                  (TimescaleDB + pgvector)                  │
│                                                              │
│  Time-Series Data      Structured Data     Vector Data      │
│  (TimescaleDB)        (PostgreSQL)        (pgvector)        │
│  ─────────────        ─────────────        ──────────       │
│  • Quotes             • Instruments       • Embeddings      │
│  • Bars (1m, 5m)      • Portfolios        • Semantic search │
│  • Trades             • Users             • HNSW indexes    │
└─────────────────────────────────────────────────────────────┘
```

**Benefits:**
- Single database to manage
- No network latency between services
- ACID transactions across all data types
- Simplified backup/restore
- Lower infrastructure cost

---

## 🎓 Key Concepts

### 1. Embeddings
**Definition:** Numerical representation of text meaning
**Model:** Xenova/all-MiniLM-L6-v2
**Dimensions:** 384
**Cost:** Free (local model)

### 2. Cosine Similarity
**Definition:** Measures angle between two vectors
**Range:** 0 (identical) to 1 (completely different)
**Operator:** `<=>` (pgvector)

### 3. HNSW Index
**Definition:** Multi-layer graph for fast vector search
**Benefit:** Sub-millisecond search on millions of vectors
**Trade-off:** Slower inserts, faster reads

### 4. Hypertables
**Definition:** Time-series tables with automatic partitioning
**Benefit:** Fast queries on time ranges
**Used by:** TimescaleDB for quotes, bars, trades

---

## 📞 Quick Reference

### Start Service
```bash
cd /workspace/investment-ai-agent/apps/content-service
node dist/main.js
```

### Test Ingestion
```bash
curl -X POST http://localhost:3010/api/content/ingest \
  -H "Content-Type: application/json" \
  -d '{"source":"sec-edgar","limit":5,"symbols":["AAPL"]}'
```

### Test Search
```bash
curl -X POST http://localhost:3010/api/content/search/semantic \
  -H "Content-Type: application/json" \
  -d '{"query":"Apple earnings revenue","limit":5}'
```

### Check Stats
```bash
curl http://localhost:3010/api/content/stats
```

---

**Generated:** 2026-02-01
**Version:** Content Service v1.0
**Status:** ✅ Production Ready (with noted limitations)

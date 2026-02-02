# Content Service API Reference

**Base URL:** `http://localhost:3010/api/content`

All endpoints return JSON responses.

---

## Search Endpoints

### POST /search/semantic

Find documents by meaning using semantic search.

**Request Body:**
```json
{
  "query": "AAPL earnings guidance 2025",
  "limit": 10,
  "threshold": 0.3,
  "symbols": ["AAPL", "TSLA"],
  "documentTypes": ["NEWS_ARTICLE"],
  "startDate": "2025-01-01T00:00:00Z",
  "endDate": "2025-01-31T23:59:59Z",
  "sources": ["marketaux", "google-news"]
}
```

**Parameters:**
- `query` (required) - Search query text
- `limit` (optional) - Max results (default: 10)
- `threshold` (optional) - Max distance 0-1 (default: 0.3, lower = more relevant)
- `symbols` (optional) - Filter by symbols
- `documentTypes` (optional) - Filter by document type
- `startDate` (optional) - Filter by publish date (ISO 8601)
- `endDate` (optional) - Filter by publish date (ISO 8601)
- `sources` (optional) - Filter by source

**Response:**
```json
{
  "query": "AAPL earnings guidance 2025",
  "totalResults": 5,
  "results": [
    {
      "documentId": "12345",
      "type": "NEWS_ARTICLE",
      "title": "Apple Reports Q4 Earnings",
      "content": "Apple announced strong Q4 results...",
      "source": "marketaux",
      "sourceUrl": "https://example.com/article",
      "publishedAt": "2025-01-15T10:00:00Z",
      "distance": 0.15,
      "relevanceScore": 0.85
    }
  ]
}
```

**Example:**
```bash
curl -X POST http://localhost:3010/api/content/search/semantic \
  -H "Content-Type: application/json" \
  -d '{
    "query": "NVDA AI chips revenue",
    "symbols": ["NVDA"],
    "limit": 5
  }'
```

---

### GET /latest

Get recent content for symbols.

**Request Body:**
```json
{
  "symbols": ["AAPL", "TSLA", "NVDA"],
  "days": 7,
  "documentTypes": ["NEWS_ARTICLE"],
  "limit": 20
}
```

**Parameters:**
- `symbols` (required) - Array of symbols
- `days` (optional) - Days to look back (default: 7)
- `documentTypes` (optional) - Filter by document type
- `limit` (optional) - Max results (default: 20)

**Response:**
```json
{
  "symbols": ["AAPL", "TSLA"],
  "days": 7,
  "totalResults": 15,
  "results": [
    {
      "documentId": "67890",
      "type": "NEWS_ARTICLE",
      "title": "Tesla Launches New Model",
      "snippet": "Tesla announced...",
      "source": "google-news",
      "sourceUrl": "https://...",
      "publishedAt": "2025-01-20T14:30:00Z",
      "relevanceScore": 0.92
    }
  ]
}
```

**Example:**
```bash
curl -X GET http://localhost:3010/api/content/latest \
  -H "Content-Type: application/json" \
  -d '{
    "symbols": ["AAPL", "TSLA"],
    "days": 3
  }'
```

---

### POST /context

Get analysis context for AI agent (curated content with insights).

**Request Body:**
```json
{
  "symbols": ["AAPL"],
  "topic": "quarterly performance",
  "days": 30,
  "documentTypes": ["NEWS_ARTICLE", "EARNINGS_TRANSCRIPT"],
  "limit": 20
}
```

**Parameters:**
- `symbols` (required) - Array of symbols
- `topic` (required) - Analysis topic
- `days` (optional) - Days to look back (default: 30)
- `documentTypes` (optional) - Filter by document type
- `limit` (optional) - Max results (default: 20)

**Response:**
```json
{
  "query": "quarterly performance",
  "totalResults": 25,
  "summary": "Found 25 documents about 'quarterly performance' from marketaux, google-news. Types: NEWS_ARTICLE. Average relevance: 82%.",
  "insights": [
    "Apple reported strong Q4 earnings with revenue up 5% year-over-year.",
    "iPhone sales exceeded expectations with 52 million units sold.",
    "Services revenue reached all-time high of $22.3 billion."
  ],
  "documents": [
    {
      "documentId": "12345",
      "type": "NEWS_ARTICLE",
      "title": "Apple Q4 Earnings Beat Estimates",
      "snippet": "Apple Inc. reported...",
      "source": "marketaux",
      "sourceUrl": "https://...",
      "publishedAt": "2025-01-15T10:00:00Z",
      "relevanceScore": 0.88
    }
  ]
}
```

**Example:**
```bash
curl -X POST http://localhost:3010/api/content/context \
  -H "Content-Type: application/json" \
  -d '{
    "symbols": ["MSFT"],
    "topic": "cloud computing growth",
    "days": 14
  }'
```

---

## Ingestion Endpoints

### POST /ingest

Trigger manual content ingestion.

**Request Body:**
```json
{
  "source": "google-news",
  "limit": 50,
  "symbols": ["AAPL", "TSLA", "NVDA"]
}
```

**Parameters:**
- `source` (required) - Content source ("marketaux" or "google-news")
- `limit` (optional) - Max items to fetch (default: 10)
- `symbols` (optional) - Filter by symbols

**Response:**
```json
{
  "success": true,
  "jobId": "12345",
  "itemsProcessed": 0,
  "itemsFailed": 0,
  "startedAt": "2025-01-20T10:00:00Z",
  "message": "Ingestion job 12345 started for google-news"
}
```

**Example:**
```bash
# Ingest 20 news articles about tech stocks
curl -X POST http://localhost:3010/api/content/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "source": "google-news",
    "limit": 20
  }'

# Ingest AAPL-specific news from Marketaux
curl -X POST http://localhost:3010/api/content/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "source": "marketaux",
    "limit": 10,
    "symbols": ["AAPL"]
  }'
```

---

### GET /ingest/status

Get ingestion job status.

**Response:**
```json
{
  "activeJobs": [
    {
      "id": "12345",
      "source": "google-news",
      "status": "RUNNING",
      "startedAt": "2025-01-20T10:00:00Z",
      "itemsProcessed": 15,
      "itemsFailed": 2
    }
  ],
  "recentJobs": [
    {
      "id": "12344",
      "source": "marketaux",
      "status": "COMPLETED",
      "startedAt": "2025-01-20T09:00:00Z",
      "completedAt": "2025-01-20T09:05:00Z",
      "itemsProcessed": 10
    }
  ],
  "totalProcessed": 1250
}
```

**Example:**
```bash
curl http://localhost:3010/api/content/ingest/status
```

---

## System Endpoints

### GET /health

Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "modelLoaded": true,
  "connectors": [
    {
      "name": "marketaux",
      "healthy": true
    },
    {
      "name": "google-news",
      "healthy": true
    }
  ],
  "uptime": 1234567
}
```

**Example:**
```bash
curl http://localhost:3010/api/content/health
```

---

### GET /stats

Service statistics.

**Response:**
```json
{
  "documents": 1523,
  "embeddings": 6092,
  "connectors": [
    {
      "name": "marketaux",
      "requests": 234,
      "errors": 12
    },
    {
      "name": "google-news",
      "requests": 567,
      "errors": 5
    }
  ],
  "model": {
    "loaded": true,
    "dimensions": 384
  }
}
```

**Example:**
```bash
curl http://localhost:3010/api/content/stats
```

---

## Document Types

Supported document types for filtering:

- `NEWS_ARTICLE` - News articles
- `SEC_FILING_10K` - Annual reports (planned)
- `SEC_FILING_10Q` - Quarterly reports (planned)
- `SEC_FILING_8K` - Current reports (planned)
- `SEC_FILING_13F` - Institutional holdings (planned)
- `EARNINGS_TRANSCRIPT` - Earnings call transcripts (planned)
- `INVESTMENT_RESEARCH` - Analyst reports (planned)
- `HKEX_ANNOUNCEMENT` - HKEX announcements (planned)
- `SFC_DOCUMENT` - SFC documents (planned)
- `HKMA_DATA` - HKMA data (planned)

---

## Error Responses

All errors return JSON:

```json
{
  "statusCode": 400,
  "message": "Bad Request",
  "error": "Invalid query parameter"
}
```

Common HTTP status codes:
- `200` - Success
- `400` - Bad Request (invalid parameters)
- `404` - Not Found
- `500` - Internal Server Error

---

## Rate Limits

- **Marketaux:** 100 requests/day (free tier)
- **Google News:** Unlimited (RSS)
- **Semantic Search:** Unlimited (local)

---

## Tips

1. **Start with Google News** if you don't have a Marketaux API key
2. **Use specific queries** for better semantic search results
3. **Adjust threshold** - Lower (0.2) = more strict, Higher (0.4) = more relaxed
4. **Combine filters** - Use symbols + date range for best results
5. **Check health first** - Verify service is ready before search

---

## Quick Test Commands

```bash
# 1. Check health
curl http://localhost:3010/api/content/health

# 2. Ingest some news
curl -X POST http://localhost:3010/api/content/ingest \
  -H "Content-Type: application/json" \
  -d '{"source": "google-news", "limit": 10}'

# Wait 30 seconds for ingestion to complete...

# 3. Search for content
curl -X POST http://localhost:3010/api/content/search/semantic \
  -H "Content-Type: application/json" \
  -d '{"query": "Apple earnings", "limit": 5}'

# 4. Get stats
curl http://localhost:3010/api/content/stats
```

# Content Service - Quick Test Guide

## Implementation Status: ✅ COMPLETE

The content-service has been fully implemented with:
- Database schema (6 new models)
- Migration files
- NestJS microservice (port 3010)
- Local ONNX embeddings (all-MiniLM-L6-v2, 384 dims)
- News connectors (Marketaux + Google News RSS)
- Document processing (chunking, embeddings)
- Semantic search API (7 endpoints)
- Docker integration

**Cost:** $0/month (100% free - all local)

## Quick Test (5 minutes)

### Step 1: Start Database
```bash
cd /workspace/investment-ai-agent
docker compose up -d postgres
```

### Step 2: Create Database Tables
```bash
# Set DATABASE_URL for local development
export DATABASE_URL="postgresql://investment_user:investment_password@localhost:5432/investment_ai"

# Generate Prisma client
cd packages/database
bun run generate

# Push schema to database (creates tables)
bunx prisma db push
```

### Step 3: Start Content Service
```bash
cd apps/content-service
bun run dev
```

**Expected output:**
```
📄 Content Service running on port 3010
🔍 Semantic search API available
📰 News ingestion enabled
```

**First run:** Model download (~80MB) takes 1-2 minutes. Model is cached after.

### Step 4: Test Health Endpoint
```bash
curl http://localhost:3010/api/content/health
```

**Expected response:**
```json
{
  "status": "healthy",
  "modelLoaded": true,
  "connectors": [
    { "name": "marketaux", "healthy": true },
    { "name": "google-news", "healthy": true }
  ],
  "uptime": 12345
}
```

### Step 5: Test Semantic Search
```bash
curl -X POST http://localhost:3010/api/content/search/semantic \
  -H "Content-Type: application/json" \
  -d '{"query":"Apple earnings","limit":5}'
```

### Step 6: Test Content Ingestion
```bash
# Ingest from Google News (unlimited, free)
curl -X POST http://localhost:3010/api/content/ingest \
  -H "Content-Type: application/json" \
  -d '{"source":"google-news","limit":10}'
```

## Files Created/Modified

### Database
- ✅ `packages/database/prisma/schema.prisma` - Added 6 models
- ✅ `packages/database/prisma/migrations/20260201_add_content_tables/migration.sql` - Migration file

### Content Service
- ✅ `apps/content-service/src/main.ts` - Service entry point
- ✅ `apps/content-service/src/app.module.ts` - NestJS app module
- ✅ `apps/content-service/src/modules/database/migration.service.ts` - Auto-migration on startup
- ✅ `apps/content-service/src/modules/embedding/embedding.service.ts` - Local ONNX embeddings
- ✅ `apps/content-service/src/modules/connectors/news/` - Marketaux + Google News connectors
- ✅ `apps/content-service/src/modules/content/` - REST API (7 endpoints)
- ✅ `apps/content-service/package.json` - Dependencies
- ✅ `apps/content-service/README.md` - Full documentation

### Docker
- ✅ `docker-compose.yml` - Added content-service container
- ✅ PostgreSQL image changed to `pgvector/pgvector:pg16`

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/content/health` | GET | Service health check |
| `/api/content/stats` | GET | Usage statistics |
| `/api/content/search/semantic` | POST | Semantic vector search |
| `/api/content/latest` | GET | Latest content for symbols |
| `/api/content/context` | POST | Analysis context for AI |
| `/api/content/ingest` | POST | Trigger manual ingestion |
| `/api/content/ingest/status` | GET | Ingestion job status |

## Migration Workflow

Migrations run **automatically** on service startup - no manual commands needed!

When you start the service:
1. ✅ MigrationService checks if tables exist
2. ✅ If tables don't exist → runs migrations
3. ✅ If tables exist → skips migration
4. ✅ Service starts normally

This works exactly like other services in the project (market-data, portfolio, etc.)

## Troubleshooting

### Port 3010 Already in Use
```bash
fuser -k 3010/tcp
```

### Database Connection Error
```bash
# Check PostgreSQL is running
docker ps | grep postgres

# Restart if needed
docker compose restart postgres
```

### Tables Not Created
```bash
cd packages/database
bunx prisma db push
```

### Model Download Issues
Model is cached in `apps/content-service/.cache/`. Delete if corrupted:
```bash
rm -rf apps/content-service/.cache/
```

## What's Next?

### Phase 1 (Current) ✅
- [x] News ingestion
- [x] Local embeddings
- [x] Semantic search
- [x] REST API

### Phase 2 (Future)
- [ ] SEC EDGAR filings (10-K, 10-Q, 8-K, 13F)
- [ ] Earnings call transcripts
- [ ] Entity extraction (NER)
- [ ] Auto-tagging system

### Integration
To integrate with the AI agent, add this to `idea-agent.service.ts`:

```typescript
// Get relevant content context
const context = await this.contentService.getAnalysisContext(
  [symbol],
  "investment opportunity",
  { days: 30 }
);

// Enrich prompt with content
const prompt = `
  Analyze ${symbol} with recent context:
  
  ${context.summary}
  
  Key insights:
  ${context.insights.map(i => `- ${i.text}`).join('\n')}
`;
```

## Documentation

Full documentation available in:
- `apps/content-service/README.md` - Complete service documentation
- `packages/database/MIGRATION-WORKFLOW.md` - Migration workflow

## Cost Breakdown

- **Marketaux API:** 100 requests/day free = $0
- **Google News RSS:** Unlimited = $0
- **ONNX Embeddings:** Local CPU inference = $0
- **Database:** Uses existing TimescaleDB = $0

**Total: $0/month** 💰

# 🔄 Database Migration Workflow

## Proper Migration Workflow for Content Service

### Development Workflow

#### 1. Making Schema Changes

When you add/modify models in `schema.prisma`:

```bash
cd packages/database

# Step 1: Create migration
bun run migrate

# This creates a new migration in prisma/migrations/
# Example: 20260201_add_content_tables/
```

#### 2. Generate Prisma Client

```bash
# Step 2: Generate Prisma client
bun run generate
```

#### 3. Apply Migration to Database

```bash
# Step 3: Apply migration
bun run migrate

# Or push schema (development only)
bunx prisma db push --accept-data-loss
```

#### 4. Verify Tables Created

```bash
# Check tables exist
docker exec investment-ai-postgres psql -U investment_user -d investment_ai \
  -c "\dt" | grep document
```

---

### Production Workflow

```bash
cd packages/database

# Step 1: Deploy migrations
bun run migrate:deploy

# This applies all pending migrations to production database
```

---

### How It Works (Behind the Scenes)

#### On Service Startup

When content-service starts:

1. ✅ **MigrationService runs automatically**
2. ✅ **Checks if tables exist**
3. ✅ **If tables don't exist → runs migrations**
4. ✅ **If tables exist → skips migration**
5. ✅ **Service starts normally**

#### Migration File

The migration at `packages/database/prisma/migrations/20260201_add_content_tables/migration.sql`:

```sql
-- Enables pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Creates all tables
CREATE TABLE "documents" (...);
CREATE TABLE "document_embeddings" (...);

-- Creates HNSW index for fast vector search
CREATE INDEX "document_embeddings_embedding_idx"
ON "document_embeddings" USING hnsw ("embedding" vector_cosine_ops);
```

---

### First-Time Setup

When you start content-service for the first time:

```bash
# Start the service
docker compose up -d content-service

# The service will:
# 1. Wait for PostgreSQL to be ready
# 2. Enable pgvector extension
# 3. Create all tables (automatically)
# 4. Create HNSW index (automatically)
# 5. Download ONNX model
# 6. Start service
```

**No manual commands needed!**

---

### Checking Migration Status

```bash
# Check if tables exist
docker exec investment-ai-postgres psql -U investment_user -d investment_ai \
  -c "SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'document%';"

# Expected output:
# table_name
# ------------------
# document_embeddings
# document_instruments
# documents
# document_tags
# content_ingestion_jobs
```

---

### Common Workflows

#### Adding New Document Type

1. Edit `schema.prisma`:
```prisma
enum DocumentType {
  // ... existing types
  ANNUAL_REPORT  // NEW
}
```

2. Create migration:
```bash
cd packages/database
bun run migrate
```

3. Apply migration:
```bash
bun run migrate
```

#### Adding New Field to Document

1. Edit `schema.prisma`:
```prisma
model Document {
  // ... existing fields
  author      String?  // NEW
}
```

2. Create & apply migration:
```bash
bun run migrate
```

---

### Migration Best Practices

✅ **DO:**
- Always create migrations for schema changes
- Test migrations in development first
- Keep migrations reversible (when possible)
- Document migrations in comments
- Use `db push` only in development

❌ **DON'T:**
- Manually create tables in production
- Skip migrations
- Modify production database directly
- Use `db push` in production

---

### Troubleshooting

#### Migration Failed

```bash
# Check error logs
docker logs investment-ai-content-service

# Reset database (WARNING: deletes data)
cd packages/database
bunx prisma migrate reset

# Re-run migrations
bun run migrate
```

#### Tables Already Exist

```bash
# If tables exist but migration hasn't run, mark migration as complete
docker exec investment-ai-postgres psql -U investment_user -d investment_ai \
  -c "INSERT INTO _prisma_migrations (migration_name, finished_at) VALUES ('20260201_add_content_tables', NOW());"
```

#### Wrong Migration State

```bash
# Resolve migration: create new migration
cd packages/database
bunx prisma migrate resolve --applied "20260201_add_content_tables"
```

---

### Quick Reference

| Command | Purpose | When to Use |
|---------|---------|-------------|
| `bun run migrate` | Create migration | After changing schema |
| `bun run generate` | Generate Prisma client | After migration or schema change |
| `bun run migrate:deploy` | Deploy to production | Production deployment |
| `bunx prisma db push` | Push schema | Development only (quick testing) |
| `bunx prisma migrate reset` | Reset database | Development only (deletes all data) |
| `bunx prisma studio` | Open Prisma Studio | View database in UI |

---

### Summary

**Development:**
1. Edit schema
2. `bun run migrate` (creates migration)
3. `bun run generate` (generates client)
4. Tables created automatically on service restart

**Production:**
1. Edit schema
2. `bun run migrate` (creates migration)
3. `bun run generate` (generates client)
4. `bun run migrate:deploy` (deploys to production)
5. Restart service

**Automation:**
- ✅ Migrations run automatically on service startup
- ✅ Tables created if they don't exist
- ✅ No manual database commands needed
- ✅ Proper version control of schema changes

---

**This is the proper migration workflow - no one-time scripts needed!** 🎯

-- CreateContentTables
-- Migration for content service tables with pgvector support

-- Enable pgvector extension (if not already enabled)
CREATE EXTENSION IF NOT EXISTS vector;

-- Create enum types
CREATE TYPE "DocumentType" AS ENUM (
  'NEWS_ARTICLE',
  'SEC_FILING_10K',
  'SEC_FILING_10Q',
  'SEC_FILING_8K',
  'SEC_FILING_13F',
  'SEC_FILING_OTHER',
  'EARNINGS_TRANSCRIPT',
  'INVESTMENT_RESEARCH',
  'HKEX_ANNOUNCEMENT',
  'SFC_DOCUMENT',
  'HKMA_DATA',
  'OTHER'
);

CREATE TYPE "TagType" AS ENUM (
  'SECTOR',
  'INDUSTRY',
  'THEME',
  'EVENT_TYPE',
  'SENTIMENT',
  'SOURCE_TYPE',
  'GEOGRAPHIC',
  'CUSTOM'
);

CREATE TYPE "JobStatus" AS ENUM (
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'PARTIAL'
);

-- Create Document table
CREATE TABLE "documents" (
  "id" BIGSERIAL PRIMARY KEY,
  "type" "DocumentType" NOT NULL,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "source" VARCHAR(255) NOT NULL,
  "source_url" TEXT,
  "published_at" TIMESTAMP(6) NOT NULL,
  "ingested_at" TIMESTAMP(6) NOT NULL DEFAULT NOW(),
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "is_active" BOOLEAN NOT NULL DEFAULT true
);

-- Create indexes for documents
CREATE INDEX "documents_type_published_at_idx" ON "documents"("type", "published_at" DESC);
CREATE INDEX "documents_source_published_at_idx" ON "documents"("source", "published_at" DESC);
CREATE INDEX "documents_ingested_at_idx" ON "documents"("ingested_at" DESC);

-- Create DocumentEmbedding table
CREATE TABLE "document_embeddings" (
  "id" BIGSERIAL PRIMARY KEY,
  "document_id" BIGINT NOT NULL,
  "chunk_index" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "embedding" vector(384),
  "metadata" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "document_embeddings_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE
);

-- Create indexes for embeddings
CREATE INDEX "document_embeddings_document_id_chunk_index_idx" ON "document_embeddings"("document_id", "chunk_index");
CREATE INDEX "document_embeddings_embedding_idx" ON "document_embeddings" USING hnsw ("embedding" vector_cosine_ops);

-- Create DocumentInstrument join table
CREATE TABLE "document_instruments" (
  "id" BIGSERIAL PRIMARY KEY,
  "document_id" BIGINT NOT NULL,
  "instrument_id" INTEGER NOT NULL,
  "relevance_score" DOUBLE PRECISION,
  "mentioned_as" VARCHAR(50) NOT NULL,
  CONSTRAINT "document_instruments_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE,
  CONSTRAINT "document_instruments_instrument_id_fkey" FOREIGN KEY ("instrument_id") REFERENCES "instruments"("id") ON DELETE CASCADE
);

-- Create unique constraint and indexes
CREATE UNIQUE INDEX "document_instruments_document_id_instrument_id_key" ON "document_instruments"("document_id", "instrument_id");
CREATE INDEX "document_instruments_instrument_id_idx" ON "document_instruments"("instrument_id");

-- Create Tag table
CREATE TABLE "tags" (
  "id" BIGSERIAL PRIMARY KEY,
  "name" TEXT NOT NULL UNIQUE,
  "type" "TagType" NOT NULL,
  "parent_id" BIGINT,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "tags_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "tags"("id")
);

-- Create indexes for tags
CREATE INDEX "tags_type_idx" ON "tags"("type");

-- Create DocumentTag join table
CREATE TABLE "document_tags" (
  "id" BIGSERIAL PRIMARY KEY,
  "document_id" BIGINT NOT NULL,
  "tag_id" BIGINT NOT NULL,
  "confidence" DOUBLE PRECISION,
  "source" VARCHAR(50) NOT NULL,
  CONSTRAINT "document_tags_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE,
  CONSTRAINT "document_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE
);

-- Create unique constraint and indexes
CREATE UNIQUE INDEX "document_tags_document_id_tag_id_key" ON "document_tags"("document_id", "tag_id");
CREATE INDEX "document_tags_tag_id_idx" ON "document_tags"("tag_id");

-- Create ContentIngestionJob table
CREATE TABLE "content_ingestion_jobs" (
  "id" BIGSERIAL PRIMARY KEY,
  "source" VARCHAR(255) NOT NULL,
  "status" "JobStatus" NOT NULL,
  "started_at" TIMESTAMP(6) NOT NULL DEFAULT NOW(),
  "completed_at" TIMESTAMP(6),
  "items_processed" INTEGER NOT NULL DEFAULT 0,
  "items_failed" INTEGER NOT NULL DEFAULT 0,
  "error_summary" JSONB,
  "metadata" JSONB NOT NULL DEFAULT '{}'
);

-- Create indexes for ingestion jobs
CREATE INDEX "content_ingestion_jobs_source_status_started_at_idx" ON "content_ingestion_jobs"("source", "status", "started_at" DESC);

-- Migration complete

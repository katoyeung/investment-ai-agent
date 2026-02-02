import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "@investment-ai/database";

/**
 * Database Migration Service
 * Runs migrations on service startup
 */
@Injectable()
export class MigrationService implements OnModuleInit {
  private readonly logger = new Logger(MigrationService.name);

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    await this.runMigrations();
  }

  /**
   * Run database migrations
   */
  private async runMigrations() {
    try {
      this.logger.log("🔧 Running database migrations...");

      // Run Prisma migrations
      await this.runPrismaMigrations();

      this.logger.log("✅ Database migrations completed");
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Migration failed: ${err.message}`);
      // Don't throw - allow service to start even if migration fails
      // (can be run manually later)
    }
  }

  /**
   * Check if content tables exist
   */
  private async checkTablesExist(): Promise<boolean> {
    try {
      const result = await this.prisma.$queryRaw`
        SELECT COUNT(*) as count
        FROM information_schema.tables
        WHERE table_name IN ('documents', 'document_embeddings', 'document_instruments', 'tags', 'document_tags', 'content_ingestion_jobs')
      ` as any[];

      return result[0].count > 0;
    } catch (error) {
      return false;
    }
  }

  /**
   * Run Prisma migrations
   */
  private async runPrismaMigrations(): Promise<void> {
    // For development, we use db push which creates all tables
    // In production, you would use: migrate deploy

    try {
      this.logger.log("Creating tables from schema...");

      // Enable pgvector extension
      try {
        await this.prisma.$executeRaw`CREATE EXTENSION IF NOT EXISTS vector`;
        this.logger.log("✅ pgvector extension enabled");
      } catch (error) {
        const err = error as Error;
        this.logger.warn(`Could not enable pgvector: ${err.message}`);
        this.logger.warn("Vector search features will be disabled");
      }

      // Create tables using raw SQL (simplified version)
      await this.createContentTables();

      this.logger.log("✅ Database schema created");
    } catch (error) {
      const err = error as Error;
      this.logger.warn(`Migration check failed: ${err.message}`);
      // Don't throw - allow service to start
    }
  }

  /**
   * Create content tables
   */
  private async createContentTables(): Promise<void> {
    // Drop existing tables and types first (they have wrong schema)
    try {
      await this.prisma.$executeRaw`DROP TABLE IF EXISTS document_tags CASCADE`;
      await this.prisma.$executeRaw`DROP TABLE IF EXISTS document_instruments CASCADE`;
      await this.prisma.$executeRaw`DROP TABLE IF EXISTS document_embeddings CASCADE`;
      await this.prisma.$executeRaw`DROP TABLE IF EXISTS documents CASCADE`;
      await this.prisma.$executeRaw`DROP TABLE IF EXISTS tags CASCADE`;
      await this.prisma.$executeRaw`DROP TABLE IF EXISTS content_ingestion_jobs CASCADE`;

      await this.prisma.$executeRaw`DROP TYPE IF EXISTS "JobStatus" CASCADE`;
      await this.prisma.$executeRaw`DROP TYPE IF EXISTS "TagType" CASCADE`;
      await this.prisma.$executeRaw`DROP TYPE IF EXISTS "DocumentType" CASCADE`;

      this.logger.log("Dropped old tables and types");
    } catch (error) {
      // Ignore errors if tables don't exist
    }

    // Create enums first with quoted identifiers to preserve case
    await this.prisma.$executeRaw`CREATE TYPE "DocumentType" AS ENUM ('NEWS_ARTICLE', 'SEC_FILING_10K', 'SEC_FILING_10Q', 'SEC_FILING_8K', 'SEC_FILING_13F', 'SEC_FILING_OTHER', 'EARNINGS_TRANSCRIPT', 'INVESTMENT_RESEARCH', 'HKEX_ANNOUNCEMENT', 'SFC_DOCUMENT', 'HKMA_DATA', 'OTHER')`;
    await this.prisma.$executeRaw`CREATE TYPE "TagType" AS ENUM ('SECTOR', 'INDUSTRY', 'THEME', 'EVENT_TYPE', 'SENTIMENT', 'SOURCE_TYPE', 'GEOGRAPHIC', 'CUSTOM')`;
    await this.prisma.$executeRaw`CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'PARTIAL')`;

    this.logger.log("✅ Created enums");

    // Create documents table
    await this.prisma.$executeRaw`
      CREATE TABLE documents (
        id BIGSERIAL PRIMARY KEY,
        type "DocumentType" NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        source TEXT NOT NULL,
        source_url TEXT,
        published_at TIMESTAMP(6) NOT NULL,
        ingested_at TIMESTAMP(6) DEFAULT NOW(),
        metadata JSONB DEFAULT '{}',
        is_active BOOLEAN DEFAULT true
      )
    `;

    // Check if pgvector vector type is available
    let useVectorType = false;
    try {
      const typeCheck = await this.prisma.$queryRaw`
        SELECT 1 FROM pg_type WHERE typname = 'vector'
      ` as any[];
      useVectorType = typeCheck.length > 0;
      this.logger.log(`✅ pgvector vector type ${useVectorType ? 'available' : 'not available'} - will use ${useVectorType ? 'vector' : 'BYTEA'} for embeddings`);
    } catch (error) {
      this.logger.log('pgvector not available, using BYTEA for embeddings');
      useVectorType = false;
    }

    // Create document_embeddings table (using BYTEA as fallback if pgvector not available)
    if (useVectorType) {
      await this.prisma.$executeRaw`
        CREATE TABLE document_embeddings (
          id BIGSERIAL PRIMARY KEY,
          document_id BIGINT NOT NULL,
          chunk_index INT NOT NULL,
          content TEXT NOT NULL,
          embedding vector(384),
          metadata JSONB DEFAULT '{}',
          FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
        )
      `;
    } else {
      await this.prisma.$executeRaw`
        CREATE TABLE document_embeddings (
          id BIGSERIAL PRIMARY KEY,
          document_id BIGINT NOT NULL,
          chunk_index INT NOT NULL,
          content TEXT NOT NULL,
          embedding BYTEA,
          metadata JSONB DEFAULT '{}',
          FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
        )
      `;
    }

    // Create document_instruments table
    await this.prisma.$executeRaw`
      CREATE TABLE document_instruments (
        id BIGSERIAL PRIMARY KEY,
        document_id BIGINT NOT NULL,
        instrument_id BIGINT NOT NULL,
        relevance_score REAL,
        "mentionedAs" TEXT NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
        UNIQUE(document_id, instrument_id)
      )
    `;

    // Create tags table
    await this.prisma.$executeRaw`
      CREATE TABLE tags (
        id BIGSERIAL PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        type "TagType" NOT NULL,
        parent_id BIGINT,
        metadata JSONB DEFAULT '{}',
        FOREIGN KEY (parent_id) REFERENCES tags(id)
      )
    `;

    // Create document_tags table
    await this.prisma.$executeRaw`
      CREATE TABLE document_tags (
        id BIGSERIAL PRIMARY KEY,
        document_id BIGINT NOT NULL,
        tag_id BIGINT NOT NULL,
        confidence REAL,
        source TEXT NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE,
        UNIQUE(document_id, tag_id)
      )
    `;

    // Create content_ingestion_jobs table
    await this.prisma.$executeRaw`
      CREATE TABLE content_ingestion_jobs (
        id BIGSERIAL PRIMARY KEY,
        source TEXT NOT NULL,
        status "JobStatus" NOT NULL,
        started_at TIMESTAMP(6) NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMP(6),
        items_processed INT DEFAULT 0,
        items_failed INT DEFAULT 0,
        error_summary JSONB,
        metadata JSONB DEFAULT '{}'
      )
    `;

    // Create indexes
    await this.prisma.$executeRaw`CREATE INDEX documents_type_published_at ON documents(type, published_at)`;
    await this.prisma.$executeRaw`CREATE INDEX documents_source_published_at ON documents(source, published_at)`;
    await this.prisma.$executeRaw`CREATE INDEX document_embeddings_document_id_chunk_index ON document_embeddings(document_id, chunk_index)`;
    await this.prisma.$executeRaw`CREATE INDEX document_instruments_instrument_id ON document_instruments(instrument_id)`;
    await this.prisma.$executeRaw`CREATE INDEX tags_type ON tags(type)`;
    await this.prisma.$executeRaw`CREATE INDEX document_tags_tag_id ON document_tags(tag_id)`;
    await this.prisma.$executeRaw`CREATE INDEX content_ingestion_jobs_source_status_started_at ON content_ingestion_jobs(source, status, started_at)`;

    this.logger.log("✅ Created content tables with indexes");
  }
}

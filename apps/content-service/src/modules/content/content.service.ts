import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "@investment-ai/database";
import { ContentSearchService } from "./content-search.service";
import { EmbeddingService } from "../embedding/embedding.service";
import { ChunkerService } from "../processing/chunker.service";
import { MarketauxConnectorService } from "../connectors/news/marketaux/marketaux-connector.service";
import { GoogleNewsConnectorService } from "../connectors/news/google-news/google-news-connector.service";
import { EdgarConnectorService } from "../connectors/sec/edgar-api.connector";
import { FinnhubEarningsConnector } from "../connectors/earnings/finnhub-earnings-connector.service";
import { DocumentType } from "@investment-ai/database";

/**
 * Ingestion options
 */
export interface IngestionOptions {
  source: string;
  limit?: number;
  symbols?: string[];
}

/**
 * Ingestion result
 */
export interface IngestionResult {
  jobId: string;
  itemsProcessed: number;
  itemsFailed: number;
  startedAt: Date;
}

/**
 * Health status
 */
export interface HealthStatus {
  healthy: boolean;
  modelLoaded: boolean;
  connectors: {
    name: string;
    healthy: boolean;
    lastFetch?: Date;
  }[];
  uptime: number;
}

/**
 * Service stats
 */
export interface ServiceStats {
  documents: number;
  embeddings: number;
  connectors: {
    name: string;
    requests: number;
    errors: number;
  }[];
  model: {
    loaded: boolean;
    dimensions: number;
  };
}

/**
 * Content Service
 *
 * Main orchestrator for content ingestion, processing, and search
 */
@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);
  private readonly startTime = Date.now();

  constructor(
    private prisma: PrismaService,
    private searchService: ContentSearchService,
    private embeddingService: EmbeddingService,
    private chunkerService: ChunkerService,
    private marketauxConnector: MarketauxConnectorService,
    private googleNewsConnector: GoogleNewsConnectorService,
    private edgarConnector: EdgarConnectorService,
    private finnhubEarningsConnector: FinnhubEarningsConnector,
  ) {}

  /**
   * Semantic search
   */
  async semanticSearch(query: string, options: any) {
    return this.searchService.semanticSearch(query, options);
  }

  /**
   * Get latest content
   */
  async getLatestContent(symbols: string[], options: any) {
    return this.searchService.getLatestContent(symbols, options);
  }

  /**
   * Get analysis context
   */
  async getAnalysisContext(symbols: string[], topic: string, options: any) {
    return this.searchService.getAnalysisContext(symbols, topic, options);
  }

  /**
   * Trigger content ingestion
   */
  async ingestContent(options: IngestionOptions): Promise<IngestionResult> {
    const { source, limit = 10, symbols } = options;

    this.logger.log(`Starting ingestion: ${source} (limit: ${limit})`);

    // Create ingestion job
    const job = await this.prisma.contentIngestionJob.create({
      data: {
        source,
        status: "RUNNING",
        startedAt: new Date(),
        metadata: {
          limit,
          symbols,
        },
      },
    });

    // Process ingestion asynchronously
    this.processIngestion(job.id, source, limit, symbols).catch((error) => {
      this.logger.error(`Ingestion failed: ${error}`);
    });

    return {
      jobId: job.id.toString(),
      itemsProcessed: 0,
      itemsFailed: 0,
      startedAt: job.startedAt,
    };
  }

  /**
   * Process ingestion in background
   */
  private async processIngestion(
    jobId: bigint,
    source: string,
    limit: number,
    symbols?: string[]
  ) {
    let itemsProcessed = 0;
    let itemsFailed = 0;
    const errors: string[] = [];

    try {
      // Select connector based on source
      const connector = this.selectConnector(source);
      if (!connector) {
        throw new Error(`Unknown connector: ${source}`);
      }

      this.logger.debug(`Starting ingestion for ${source} with symbols:`, symbols);
      // Fetch content
      const rawItems = await connector.fetchRecent({ limit, symbols });
      this.logger.debug(`Fetched ${rawItems.length} items from ${source}`);

      // Process each item
      for (const item of rawItems) {
        try {
          // Parse content with context symbols
          const parseResult = await connector.parse(item, symbols);
          if (!parseResult.success || !parseResult.content) {
            itemsFailed++;
            errors.push(`${item.id}: ${parseResult.error}`);
            continue;
          }

          const parsed = parseResult.content;

          // Check if document already exists
          const existing = await this.prisma.document.findFirst({
            where: {
              sourceUrl: parsed.sourceUrl,
            },
          });

          if (existing) {
            this.logger.debug(`Document already exists: ${item.id}`);
            itemsProcessed++;
            continue;
          }

          // Create document
          const document = await this.prisma.document.create({
            data: {
              type: parsed.type,
              title: parsed.title,
              content: parsed.content,
              source: parsed.source,
              sourceUrl: parsed.sourceUrl,
              publishedAt: parsed.publishedAt,
              metadata: parsed.metadata,
            },
          });

          // Link to instruments
          if (parsed.mentionedSymbols && parsed.mentionedSymbols.length > 0) {
            for (const symbol of parsed.mentionedSymbols) {
              const instrument = await this.prisma.instrument.findFirst({
                where: { symbol },
              });

              if (instrument) {
                await this.prisma.documentInstrument.create({
                  data: {
                    documentId: document.id,
                    instrumentId: instrument.id,
                    mentionedAs: "MENTIONED",
                  },
                });
              }
            }
          }

          // Generate embeddings
          await this.generateEmbeddingsForDocument(document.id, parsed.content);

          itemsProcessed++;
          this.logger.debug(`Processed document ${document.id}`);
        } catch (error) {
          itemsFailed++;
          errors.push(`${item.id}: ${error}`);
          this.logger.error(`Failed to process item ${item.id}: ${error}`);
        }
      }

      // Update job status
      await this.prisma.contentIngestionJob.update({
        where: { id: jobId },
        data: {
          status: itemsFailed === 0 ? "COMPLETED" : "PARTIAL",
          completedAt: new Date(),
          itemsProcessed,
          itemsFailed,
          errorSummary: errors.slice(0, 10), // Keep first 10 errors
        },
      });

      this.logger.log(
        `Ingestion completed: ${itemsProcessed} processed, ${itemsFailed} failed`
      );
    } catch (error) {
      const err = error as Error;
      console.error(`[ContentService] Ingestion job ${jobId} failed:`, err);
      console.error(`[ContentService] Error stack:`, err.stack);
      this.logger.error(`Ingestion job ${jobId} failed: ${err}`);

      await this.prisma.contentIngestionJob.update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          completedAt: new Date(),
          itemsProcessed,
          itemsFailed,
          errorSummary: {
            error: err.message,
            stack: err.stack,
          },
        },
      });
    }
  }

  /**
   * Generate embeddings for a document
   */
  private async generateEmbeddingsForDocument(
    documentId: bigint,
    content: string
  ) {
    try {
      // Chunk document
      const chunks = this.chunkerService.chunk(content);

      this.logger.debug(`Generating ${chunks.length} embeddings for document ${documentId}`);

      // Generate embeddings for all chunks
      const texts = chunks.map((c) => c.content);
      const embeddings = await this.embeddingService.generateEmbeddingsBatch(
        texts
      );

      // Check if vector type is available
      let useVectorType = false;
      try {
        const typeCheck = await this.prisma.$queryRaw`
          SELECT 1 FROM pg_type WHERE typname = 'vector'
        ` as any[];
        useVectorType = typeCheck.length > 0;
      } catch (error) {
        // pgvector not available, use BYTEA
      }

      // Store embeddings using raw SQL
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const embedding = embeddings[i];
        const metadataStr = JSON.stringify(chunk.metadata);

        if (useVectorType) {
          // Use vector type (pgvector available)
          const embeddingStr = `[${embedding.join(",")}]`;
          await this.prisma.$executeRaw`
            INSERT INTO document_embeddings (document_id, chunk_index, content, embedding, metadata)
            VALUES (${documentId}, ${chunk.index}, ${chunk.content}, ${embeddingStr}::vector, ${metadataStr}::jsonb)
          `;
        } else {
          // Use BYTEA (fallback when pgvector not available)
          const embeddingBuffer = Buffer.from(new Float32Array(embedding).buffer);
          await this.prisma.$executeRaw`
            INSERT INTO document_embeddings (document_id, chunk_index, content, embedding, metadata)
            VALUES (${documentId}, ${chunk.index}, ${chunk.content}, ${embeddingBuffer}::bytea, ${metadataStr}::jsonb)
          `;
        }
      }

      this.logger.debug(`Stored ${chunks.length} embeddings for document ${documentId}`);
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Failed to generate embeddings for document ${documentId}: ${err}`);
      throw error;
    }
  }

  /**
   * Get ingestion status
   */
  async getIngestionStatus() {
    const activeJobs = await this.prisma.contentIngestionJob.findMany({
      where: {
        status: {
          in: ["PENDING", "RUNNING"],
        },
      },
      orderBy: {
        startedAt: "desc",
      },
      take: 10,
    });

    const recentJobs = await this.prisma.contentIngestionJob.findMany({
      orderBy: {
        startedAt: "desc",
      },
      take: 10,
    });

    const totalProcessed = await this.prisma.contentIngestionJob.aggregate({
      _sum: {
        itemsProcessed: true,
      },
    });

    return {
      activeJobs: activeJobs.map((j) => ({
        id: j.id.toString(),
        source: j.source,
        status: j.status,
        startedAt: j.startedAt,
        itemsProcessed: j.itemsProcessed,
        itemsFailed: j.itemsFailed,
      })),
      recentJobs: recentJobs.map((j) => ({
        id: j.id.toString(),
        source: j.source,
        status: j.status,
        startedAt: j.startedAt,
        completedAt: j.completedAt,
        itemsProcessed: j.itemsProcessed,
      })),
      totalProcessed: totalProcessed._sum.itemsProcessed || 0,
    };
  }

  /**
   * Health check
   */
  async getHealth(): Promise<HealthStatus> {
    const modelLoaded = this.embeddingService.isModelLoaded();
    const marketauxHealth = await this.marketauxConnector.healthCheck();
    const googleNewsHealth = await this.googleNewsConnector.healthCheck();
    const secHealth = await this.edgarConnector.healthCheck();
    const finnhubHealth = await this.finnhubEarningsConnector.healthCheck();

    const connectors = [
      {
        name: "marketaux",
        healthy: marketauxHealth,
      },
      {
        name: "google-news",
        healthy: googleNewsHealth,
      },
      {
        name: "sec-edgar",
        healthy: secHealth,
      },
      {
        name: "finnhub-earnings",
        healthy: finnhubHealth,
      },
    ];

    const healthy = modelLoaded && connectors.every((c) => c.healthy);

    return {
      healthy,
      modelLoaded,
      connectors,
      uptime: Date.now() - this.startTime,
    };
  }

  /**
   * Get service stats
   */
  async getStats(): Promise<ServiceStats> {
    const documentCount = await this.prisma.document.count();
    const embeddingCount = await this.prisma.documentEmbedding.count();

    const marketauxStats = this.marketauxConnector.getStats();
    const googleNewsStats = this.googleNewsConnector.getStats();
    const secStats = this.edgarConnector.getStats();
    const finnhubStats = this.finnhubEarningsConnector.getStats();

    const modelStats = this.embeddingService.getStats();

    return {
      documents: documentCount,
      embeddings: embeddingCount,
      connectors: [
        {
          name: "marketaux",
          requests: marketauxStats.requestCount,
          errors: marketauxStats.errorCount,
        },
        {
          name: "google-news",
          requests: googleNewsStats.requestCount,
          errors: googleNewsStats.errorCount,
        },
        {
          name: "sec-edgar",
          requests: secStats.requestCount,
          errors: secStats.errorCount,
        },
        {
          name: "finnhub-earnings",
          requests: finnhubStats.requestCount,
          errors: finnhubStats.errorCount,
        },
      ],
      model: {
        loaded: modelStats.modelLoaded,
        dimensions: modelStats.dimensions,
      },
    };
  }

  /**
   * Select connector by source name
   */
  private selectConnector(source: string) {
    switch (source) {
      case "marketaux":
        return this.marketauxConnector;
      case "google-news":
        return this.googleNewsConnector;
      case "sec":
      case "sec-edgar":
        return this.edgarConnector;
      case "finnhub":
      case "finnhub-earnings":
        return this.finnhubEarningsConnector;
      default:
        return null;
    }
  }
}

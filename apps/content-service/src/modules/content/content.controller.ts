import { Controller, Get, Post, Body, Logger } from "@nestjs/common";
import { ContentService } from "./content.service";
import {
  SemanticSearchDto,
  LatestContentDto,
  AnalysisContextDto,
  TriggerIngestionDto,
} from "./content.dto";

/**
 * Content Controller
 *
 * REST API endpoints for content search and retrieval
 * Base path: /api/content
 */
@Controller("content")
export class ContentController {
  private readonly logger = new Logger(ContentController.name);

  constructor(private readonly contentService: ContentService) {}

  /**
   * Semantic search - find documents by meaning
   * POST /api/content/search/semantic
   *
   * Example:
   * {
   *   "query": "AAPL earnings guidance 2025",
   *   "symbols": ["AAPL"],
   *   "limit": 10,
   *   "threshold": 0.3
   * }
   */
  @Post("search/semantic")
  async semanticSearch(@Body() dto: SemanticSearchDto) {
    this.logger.debug(`Semantic search: "${dto.query}"`);

    const options = {
      limit: dto.limit,
      threshold: dto.threshold,
      filters: {
        symbols: dto.symbols,
        documentTypes: dto.documentTypes,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        sources: dto.sources,
      },
    };

    const results = await this.contentService.semanticSearch(
      dto.query,
      options
    );

    return {
      query: dto.query,
      totalResults: results.length,
      results: results.map((r) => ({
        documentId: r.documentId.toString(),
        type: r.type,
        title: r.title,
        content: r.content.substring(0, 500) + "...", // Preview only
        source: r.source,
        sourceUrl: r.sourceUrl,
        publishedAt: r.publishedAt.toISOString(),
        distance: r.distance,
        relevanceScore: r.relevanceScore,
      })),
    };
  }

  /**
   * Get latest content for symbols
   * GET /api/content/latest?symbols=AAPL,TSLA&days=7
   */
  @Get("latest")
  async getLatestContent(@Body() dto: LatestContentDto) {
    this.logger.debug(`Get latest content for: ${dto.symbols.join(", ")}`);

    const results = await this.contentService.getLatestContent(
      dto.symbols,
      {
        days: dto.days,
        documentTypes: dto.documentTypes,
        limit: dto.limit,
      }
    );

    return {
      symbols: dto.symbols,
      days: dto.days,
      totalResults: results.length,
      results: results.map((r) => ({
        documentId: r.documentId.toString(),
        type: r.type,
        title: r.title,
        snippet: r.content.substring(0, 200) + "...",
        source: r.source,
        sourceUrl: r.sourceUrl,
        publishedAt: r.publishedAt.toISOString(),
        relevanceScore: r.relevanceScore,
      })),
    };
  }

  /**
   * Get analysis context for AI agent
   * POST /api/content/context
   *
   * Example:
   * {
   *   "symbols": ["AAPL"],
   *   "topic": "quarterly performance",
   *   "days": 30
   * }
   */
  @Post("context")
  async getAnalysisContext(@Body() dto: AnalysisContextDto) {
    this.logger.debug(
      `Get analysis context for ${dto.symbols.join(", ")} - ${dto.topic}`
    );

    const context = await this.contentService.getAnalysisContext(
      dto.symbols,
      dto.topic,
      {
        days: dto.days,
        documentTypes: dto.documentTypes,
        limit: dto.limit,
      }
    );

    return {
      query: context.query,
      totalResults: context.totalResults,
      summary: context.summary,
      insights: context.insights,
      documents: context.documents.map((r) => ({
        documentId: r.documentId.toString(),
        type: r.type,
        title: r.title,
        snippet: r.content.substring(0, 300) + "...",
        source: r.source,
        sourceUrl: r.sourceUrl,
        publishedAt: r.publishedAt.toISOString(),
        relevanceScore: r.relevanceScore,
      })),
    };
  }

  /**
   * Trigger manual content ingestion
   * POST /api/content/ingest
   *
   * Example:
   * {
   *   "source": "marketaux",
   *   "limit": 10,
   *   "symbols": ["AAPL", "TSLA"]
   * }
   */
  @Post("ingest")
  async triggerIngestion(@Body() dto: TriggerIngestionDto) {
    this.logger.log(`Manual ingestion triggered: ${dto.source}`);

    const result = await this.contentService.ingestContent({
      source: dto.source,
      limit: dto.limit,
      symbols: dto.symbols,
    });

    return {
      success: true,
      jobId: result.jobId,
      itemsProcessed: result.itemsProcessed,
      itemsFailed: result.itemsFailed,
      startedAt: result.startedAt,
      message: `Ingestion job ${result.jobId} started for ${dto.source}`,
    };
  }

  /**
   * Get ingestion status
   * GET /api/content/ingest/status
   */
  @Get("ingest/status")
  async getIngestionStatus() {
    const status = await this.contentService.getIngestionStatus();

    return {
      activeJobs: status.activeJobs,
      recentJobs: status.recentJobs,
      totalProcessed: status.totalProcessed,
    };
  }

  /**
   * Health check
   * GET /api/content/health
   */
  @Get("health")
  async healthCheck() {
    const health = await this.contentService.getHealth();

    return {
      status: health.healthy ? "healthy" : "unhealthy",
      modelLoaded: health.modelLoaded,
      connectors: health.connectors,
      uptime: health.uptime,
    };
  }

  /**
   * Get service stats
   * GET /api/content/stats
   */
  @Get("stats")
  async getStats() {
    const stats = await this.contentService.getStats();

    return {
      documents: stats.documents,
      embeddings: stats.embeddings,
      connectors: stats.connectors,
      model: stats.model,
    };
  }
}

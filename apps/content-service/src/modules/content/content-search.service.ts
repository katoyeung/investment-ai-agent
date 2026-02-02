import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "@investment-ai/database";
import { DocumentType } from "@investment-ai/database";
import { EmbeddingService } from "../embedding/embedding.service";

/**
 * Search filters
 */
export interface SearchFilters {
  symbols?: string[];
  documentTypes?: DocumentType[];
  startDate?: Date;
  endDate?: Date;
  sources?: string[];
}

/**
 * Search options
 */
export interface SearchOptions {
  limit?: number;
  threshold?: number; // Maximum distance (0-1, default: 0.3)
  filters?: SearchFilters;
}

/**
 * Search result with relevance score
 */
export interface SearchResult {
  documentId: bigint;
  type: DocumentType;
  title: string;
  content: string;
  source: string;
  sourceUrl: string;
  publishedAt: Date;
  distance: number; // Lower is better (0 = identical, 1 = completely different)
  relevanceScore: number; // Higher is better (0-1)
}

/**
 * Content bundle for AI analysis
 */
export interface ContentBundle {
  query: string;
  totalResults: number;
  documents: SearchResult[];
  summary: string;
  insights: string[];
}

/**
 * Content Search Service
 *
 * Provides semantic search using pgvector embeddings
 *
 * Key features:
 * 1. Semantic similarity search (find documents by meaning, not just keywords)
 * 2. Hybrid search (combines semantic and keyword search)
 * 3. Filtering by type, date, symbols, source
 * 4. Relevance scoring
 */
@Injectable()
export class ContentSearchService {
  private readonly logger = new Logger(ContentSearchService.name);

  constructor(
    private prisma: PrismaService,
    private embeddingService: EmbeddingService,
  ) {}

  /**
   * Semantic search - find documents by meaning
   * @param query - Search query text
   * @param options - Search options
   * @returns Array of relevant documents
   */
  async semanticSearch(
    query: string,
    options: SearchOptions = {}
  ): Promise<SearchResult[]> {
    const {
      limit = 10,
      threshold = 0.3, // Cosine distance threshold
      filters,
    } = options;

    this.logger.debug(
      `Semantic search: "${query}" (limit: ${limit}, threshold: ${threshold})`
    );

    try {
      // Generate embedding for query
      const queryEmbedding = await this.embeddingService.generateEmbedding(
        query
      );

      // Build SQL query with filters
      let whereClause = "WHERE de.embedding IS NOT NULL";
      const params: any = {
        limit,
      };

      if (filters) {
        if (filters.documentTypes && filters.documentTypes.length > 0) {
          whereClause += ` AND d.type = ANY(ARRAY[${filters.documentTypes.map((t) => `'${t}'`).join(",")}])`;
        }
        if (filters.symbols && filters.symbols.length > 0) {
          whereClause += ` AND EXISTS (
            SELECT 1 FROM document_instruments di
            WHERE di.document_id = d.id
            AND di.instrument_id IN (
              SELECT id FROM instruments
              WHERE symbol = ANY(ARRAY[${filters.symbols.map((s) => `'${s}'`).join(",")}])
            )
          )`;
        }
        if (filters.startDate) {
          whereClause += ` AND d.published_at >= '${filters.startDate.toISOString()}'`;
        }
        if (filters.endDate) {
          whereClause += ` AND d.published_at <= '${filters.endDate.toISOString()}'`;
        }
        if (filters.sources && filters.sources.length > 0) {
          whereClause += ` AND d.source = ANY(ARRAY[${filters.sources.map((s) => `'${s}'`).join(",")}])`;
        }
      }

      // Semantic search using cosine distance (<=> operator)
      const embeddingStr = `[${queryEmbedding.join(",")}]`;
      const sql = `
        SELECT
          d.id as document_id,
          d.type,
          d.title,
          de.content,
          d.source,
          d.source_url,
          d.published_at,
          de.embedding <=> '${embeddingStr}'::vector as distance
        FROM documents d
        JOIN document_embeddings de ON d.id = de.document_id
        ${whereClause}
        ORDER BY de.embedding <=> '${embeddingStr}'::vector
        LIMIT ${params.limit}
      `;

      // Execute raw SQL query
      const results = await this.prisma.$queryRawUnsafe<any[]>(sql);

      // Convert to SearchResult format and filter by threshold
      const searchResults: SearchResult[] = results
        .filter((r) => r.distance <= threshold)
        .map((r) => ({
          documentId: BigInt(r.document_id),
          type: r.type,
          title: r.title,
          content: r.content,
          source: r.source,
          sourceUrl: r.source_url,
          publishedAt: new Date(r.published_at),
          distance: parseFloat(r.distance),
          relevanceScore: 1 - parseFloat(r.distance), // Convert distance to relevance
        }));

      this.logger.debug(
        `Found ${searchResults.length} relevant documents`
      );

      return searchResults;
    } catch (error) {
      this.logger.error(`Semantic search failed: ${error}`);
      throw error;
    }
  }

  /**
   * Get latest content for specific symbols
   * @param symbols - Array of symbols
   * @param options - Get options
   * @returns Array of recent documents
   */
  async getLatestContent(
    symbols: string[],
    options: {
      days?: number;
      documentTypes?: DocumentType[];
      limit?: number;
    } = {}
  ): Promise<SearchResult[]> {
    const { days = 7, documentTypes, limit = 20 } = options;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // Use semantic search with a generic query to get recent content
    // This is a workaround - ideally we'd have a dedicated "get recent" endpoint
    const results = await this.semanticSearch("recent news and updates", {
      limit,
      threshold: 1.0, // Get all results
      filters: {
        symbols,
        documentTypes,
        startDate,
      },
    });

    // Sort by published date (most recent first)
    return results.sort(
      (a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()
    );
  }

  /**
   * Get analysis context for AI agent
   * Aggregates relevant documents and extracts key insights
   * @param symbols - Array of symbols
   * @param topic - Analysis topic
   * @param options - Context options
   * @returns Content bundle with documents and insights
   */
  async getAnalysisContext(
    symbols: string[],
    topic: string,
    options: {
      days?: number;
      documentTypes?: DocumentType[];
      limit?: number;
    } = {}
  ): Promise<ContentBundle> {
    const { days = 30, limit = 20 } = options;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    this.logger.debug(
      `Getting analysis context for ${symbols.join(", ")} - ${topic}`
    );

    // Search for relevant documents
    const documents = await this.semanticSearch(topic, {
      limit,
      threshold: 0.4,
      filters: {
        symbols,
        startDate,
      },
    });

    // Extract insights from top results
    const insights = this.extractInsights(documents);

    // Generate summary
    const summary = this.generateSummary(documents, topic);

    return {
      query: topic,
      totalResults: documents.length,
      documents: documents.slice(0, 5), // Return top 5 for context
      summary,
      insights,
    };
  }

  /**
   * Extract key insights from search results
   */
  private extractInsights(results: SearchResult[]): string[] {
    const insights: string[] = [];

    for (const result of results.slice(0, 10)) {
      // Extract first sentence or two as insight
      const sentences = result.content.split(/[.!?]+/);
      if (sentences.length > 0) {
        const insight = sentences[0].trim();
        if (insight.length > 20 && insight.length < 200) {
          insights.push(`${insight}.`);
        }
      }
    }

    return insights.slice(0, 5); // Return top 5 insights
  }

  /**
   * Generate summary of search results
   */
  private generateSummary(results: SearchResult[], topic: string): string {
    if (results.length === 0) {
      return `No relevant documents found for "${topic}".`;
    }

    const types = [...new Set(results.map((r) => r.type))];
    const sources = [...new Set(results.map((r) => r.source))];
    const avgRelevance =
      results.reduce((sum, r) => sum + r.relevanceScore, 0) / results.length;

    return `Found ${results.length} documents about "${topic}" from ${sources.join(", ")}. ` +
      `Types: ${types.join(", ")}. ` +
      `Average relevance: ${(avgRelevance * 100).toFixed(0)}%.`;
  }

  /**
   * Hybrid search (semantic + keyword)
   * Combines vector similarity with text matching
   * @param query - Search query
   * @param options - Search options
   * @returns Array of relevant documents
   */
  async hybridSearch(
    query: string,
    options: SearchOptions = {}
  ): Promise<SearchResult[]> {
    // For now, just use semantic search
    // TODO: Combine with full-text search using pg_trgm
    return this.semanticSearch(query, options);
  }
}

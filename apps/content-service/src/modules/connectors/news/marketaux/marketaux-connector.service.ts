import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios, { AxiosInstance } from "axios";
import { DocumentType } from "@investment-ai/database";
import {
  IContentConnector,
  RawContentItem,
  FetchOptions,
  ContentExtractionResult,
  ParsedContent,
  RateLimitInfo,
} from "../../base/content-connector.interface";
import { BaseConnectorService } from "../../base/base-connector.service";
import { DataSourceProviderService } from "../../../data-source-provider/data-source-provider.service";

/**
 * Marketaux News Connector
 * Free tier: 100 requests/day
 * Documentation: https://www.marketaux.com/documentation/
 *
 * Rate limits:
 * - Free: 100 requests/day
 * - No rate limit per minute (but be respectful)
 */
@Injectable()
export class MarketauxConnectorService extends BaseConnectorService implements IContentConnector {
  readonly name = "marketaux";
  readonly documentType = DocumentType.NEWS_ARTICLE;

  private readonly client: AxiosInstance;
  private readonly baseUrl = "https://api.marketaux.com/v1/news/all";
  private readonly providerName = "marketaux";

  constructor(
    private configService: ConfigService,
    private dataSourceProviderService: DataSourceProviderService,
  ) {
    super();

    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: 10000,
    });
  }

  /**
   * Get API key from database (with fallback to .env)
   */
  private async getApiKey(): Promise<string> {
    // Try database first
    const dbKey = await this.dataSourceProviderService.getApiKey(this.providerName);
    if (dbKey) {
      return dbKey;
    }

    // Fallback to environment variable
    const envKey = this.configService.get<string>("MARKETAUX_API_KEY") || "";
    if (envKey) {
      this.logger.warn("Using MARKETAUX_API_KEY from environment - consider migrating to database");
    }

    return envKey;
  }

  /**
   * Fetch recent news articles
   */
  async fetchRecent(options: FetchOptions = {}): Promise<RawContentItem[]> {
    const {
      limit = 10,
      startDate,
      endDate,
      symbols,
    } = options;

    await this.respectRateLimit();

    const apiKey = await this.getApiKey();
    if (!apiKey) {
      this.logger.error("MARKETAUX_API_KEY not configured in database or environment");
      return [];
    }

    return this.fetchWithRetry(async () => {
      const params: Record<string, any> = {
        api_token: apiKey,
        limit: Math.min(limit, 100), // Max 100 per request
        language: "en",
        sort: "published_at",
        order: "desc",
      };

      // Filter by symbols if provided
      if (symbols && symbols.length > 0) {
        params.symbols = symbols.join(",");
      }

      // Date range filter
      if (startDate) {
        params.published_after = startDate.toISOString();
      }
      if (endDate) {
        params.published_before = endDate.toISOString();
      }

      this.logger.debug(`Fetching ${limit} news articles from Marketaux`);

      const response = await this.client.get("", { params });

      const rawData = response.data;

      if (!rawData.data || !Array.isArray(rawData.data)) {
        throw new Error("Invalid response format from Marketaux");
      }

      const items = rawData.data.map((article: any) => this.mapToRawItem(article));

      this.logger.debug(`Fetched ${items.length} articles from Marketaux`);

      return items;
    });
  }

  /**
   * Fetch a specific article by UUID
   */
  async fetchById(id: string): Promise<RawContentItem | null> {
    await this.respectRateLimit();

    const apiKey = await this.getApiKey();
    if (!apiKey) {
      this.logger.error("MARKETAUX_API_KEY not configured");
      return null;
    }

    try {
      const response = await this.fetchWithRetry(async () => {
        return await this.client.get("", {
          params: {
            api_token: apiKey,
            id: id,
          },
        });
      });

      const article = response.data.data?.[0];
      if (!article) {
        return null;
      }

      return this.mapToRawItem(article);
    } catch (error) {
      this.logger.error(`Failed to fetch article ${id}: ${error}`);
      return null;
    }
  }

  /**
   * Parse raw article into structured format
   */
  async parse(raw: RawContentItem, contextSymbols?: string[]): Promise<ContentExtractionResult> {
    try {
      // Extract symbols from title and content using regex
      const extractedSymbols = this.extractSymbols(
        raw.title + " " + raw.content
      );

      // Merge with context symbols (symbols requested during fetch)
      const allSymbols = new Set([...extractedSymbols]);
      if (contextSymbols && contextSymbols.length > 0) {
        contextSymbols.forEach(s => allSymbols.add(s));
      }

      const mentionedSymbols = Array.from(allSymbols);

      // Build metadata
      const metadata: Record<string, any> = {
        ...raw.metadata,
        source: "marketaux",
        fetchedAt: new Date().toISOString(),
        contextSymbols,
      };

      const parsed: ParsedContent = {
        type: DocumentType.NEWS_ARTICLE,
        title: raw.title,
        content: this.cleanText(raw.content),
        source: "marketaux",
        sourceUrl: raw.url,
        publishedAt: raw.publishedAt,
        metadata,
        mentionedSymbols,
      };

      return {
        success: true,
        content: parsed,
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to parse article: ${error}`,
        retryable: false,
      };
    }
  }

  /**
   * Get rate limit info
   */
  getRateLimit(): RateLimitInfo {
    return {
      requestsPerDay: 100,
      requestsPerMinute: undefined, // No per-minute limit
      windowMs: 24 * 60 * 60 * 1000, // 24 hours
    };
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    const apiKey = await this.getApiKey();
    if (!apiKey) {
      return false;
    }

    try {
      const response = await this.client.get("", {
        params: {
          api_token: apiKey,
          limit: 1,
        },
        timeout: 5000,
      });

      return response.status === 200;
    } catch (error) {
      this.logger.error(`Marketaux health check failed: ${error}`);
      return false;
    }
  }

  /**
   * Map Marketaux article to RawContentItem
   */
  private mapToRawItem(article: any): RawContentItem {
    return {
      id: article.uuid || article.id,
      title: article.title || "Untitled",
      content: article.description || article.snippet || article.text || "",
      url: article.url || article.link || "",
      publishedAt: article.published_at
        ? new Date(article.published_at)
        : new Date(),
      metadata: {
        source: "marketaux",
        entities: article.entities || [],
        snippet: article.snippet,
        image_url: article.image_url,
      },
    };
  }
}

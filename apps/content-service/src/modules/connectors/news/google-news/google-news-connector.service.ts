import { Injectable } from "@nestjs/common";
import Parser from "rss-parser";
import { DocumentType } from "@investment-ai/database";
import {
  IContentConnector,
  RawContentItem,
  FetchOptions,
  ContentExtractionResult,
  ParsedContent,
} from "../../base/content-connector.interface";
import { BaseConnectorService } from "../../base/base-connector.service";

/**
 * Google News RSS Connector
 * Completely free, unlimited requests
 * Uses Google News RSS feeds
 *
 * No API key required
 * No rate limits (but be respectful)
 */
@Injectable()
export class GoogleNewsConnectorService extends BaseConnectorService implements IContentConnector {
  readonly name = "google-news";
  readonly documentType = DocumentType.NEWS_ARTICLE;

  private readonly parser = new Parser({
    timeout: 10000,
    customFields: {
      item: [
        ["media:content", "media"],
        ["media:thumbnail", "thumbnail"],
        ["description", "description"],
      ],
    },
  });

  /**
   * Fetch recent news from Google News RSS
   */
  async fetchRecent(options: FetchOptions = {}): Promise<RawContentItem[]> {
    const { limit = 20, symbols } = options;

    await this.respectRateLimit();

    return this.fetchWithRetry(async () => {
      // Build RSS URL based on symbols or general news
      let rssUrl = "https://news.google.com/rss";

      if (symbols && symbols.length > 0) {
        // Search for specific symbols
        const query = symbols.join(" OR ");
        rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
      } else {
        // General news (simpler URL)
        rssUrl = "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en";
      }

      this.logger.debug(`Fetching news from Google News RSS: ${rssUrl}`);

      const feed = await this.parser.parseURL(rssUrl);

      const items = (feed.items || [])
        .slice(0, limit)
        .map((item) => this.mapToRawItem(item));

      this.logger.debug(`Fetched ${items.length} articles from Google News`);

      return items;
    });
  }

  /**
   * Fetch by ID (not supported for RSS)
   */
  async fetchById(id: string): Promise<RawContentItem | null> {
    this.logger.warn(`fetchById not supported for Google News RSS`);
    return null;
  }

  /**
   * Parse raw article
   */
  async parse(raw: RawContentItem, contextSymbols?: string[]): Promise<ContentExtractionResult> {
    try {
      // Google News often provides snippets, not full content
      // We'll need to fetch the full article from the source URL
      const content = raw.content || raw.metadata?.description || "";

      // Extract symbols from title and content using regex
      const extractedSymbols = this.extractSymbols(raw.title + " " + content);

      // Merge with context symbols (symbols requested during fetch)
      const allSymbols = new Set([...extractedSymbols]);
      if (contextSymbols && contextSymbols.length > 0) {
        contextSymbols.forEach(s => allSymbols.add(s));
      }

      const mentionedSymbols = Array.from(allSymbols);

      const parsed: ParsedContent = {
        type: DocumentType.NEWS_ARTICLE,
        title: raw.title,
        content: this.cleanText(content),
        source: "google-news",
        sourceUrl: raw.url,
        publishedAt: raw.publishedAt,
        metadata: {
          ...raw.metadata,
          source: "google-news",
          fetchedAt: new Date().toISOString(),
          contextSymbols,
        },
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
   * Get rate limit info (no hard limits)
   */
  getRateLimit() {
    return {
      requestsPerMinute: undefined,
      requestsPerDay: undefined,
      windowMs: undefined,
    };
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    try {
      const feed = await this.parser.parseURL(
        "https://news.google.com/rss?hl=en-US&gl=US"
      );
      return !!feed && !!feed.items;
    } catch (error) {
      this.logger.error(`Google News health check failed: ${error}`);
      return false;
    }
  }

  /**
   * Map RSS item to RawContentItem
   */
  private mapToRawItem(item: any): RawContentItem {
    // Extract content from description or content field
    let content = "";
    if (item.content) {
      // Strip HTML tags
      content = item.content.replace(/<[^>]*>/g, "");
    } else if (item["content:encoded"]) {
      content = item["content:encoded"];
    } else if (item.description) {
      content = item.description;
    }

    return {
      id: item.guid || item.link,
      title: item.title || "Untitled",
      content: content,
      url: item.link,
      publishedAt: item.pubDate ? new Date(item.pubDate) : new Date(),
      metadata: {
        source: "google-news",
        description: item.description,
        creator: item.creator,
        categories: item.categories || [],
      },
    };
  }
}

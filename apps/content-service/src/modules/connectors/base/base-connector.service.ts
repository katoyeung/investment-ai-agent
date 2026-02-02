import { Injectable, Logger } from "@nestjs/common";
import { IContentConnector, RawContentItem, FetchOptions, RateLimitInfo } from "./content-connector.interface";

/**
 * Base service for content connectors with retry logic and error handling
 * Extend this class to implement specific connectors
 */
@Injectable()
export abstract class BaseConnectorService implements IContentConnector {
  protected readonly logger: Logger;
  protected lastFetchTime: Date | null = null;
  protected requestCount = 0;
  protected errorCount = 0;

  // Subclasses must override this
  abstract readonly name: string;
  abstract readonly documentType: any; // DocumentType from Prisma

  constructor() {
    // Subclasses should define the name property
    const className = this.constructor.name;
    this.logger = new Logger(className);
  }

  /**
   * Fetch recent content (must be implemented by subclass)
   */
  abstract fetchRecent(options?: FetchOptions): Promise<RawContentItem[]>;

  /**
   * Fetch by ID (must be implemented by subclass)
   */
  abstract fetchById(id: string): Promise<RawContentItem | null>;

  /**
   * Parse content (must be implemented by subclass)
   */
  abstract parse(raw: RawContentItem): Promise<any>;

  /**
   * Get rate limit info (default: no limits)
   */
  getRateLimit(): RateLimitInfo {
    return {
      requestsPerMinute: undefined,
      requestsPerDay: undefined,
      windowMs: undefined,
    };
  }

  /**
   * Health check (default: checks error rate)
   */
  async healthCheck(): Promise<boolean> {
    const errorRate = this.requestCount > 0
      ? this.errorCount / this.requestCount
      : 0;

    return errorRate < 0.5; // Healthy if less than 50% error rate
  }

  /**
   * Fetch with retry logic
   */
  protected async fetchWithRetry<T>(
    fetchFn: () => Promise<T>,
    options: {
      maxAttempts?: number;
      baseDelayMs?: number;
      maxDelayMs?: number;
    } = {}
  ): Promise<T> {
    const {
      maxAttempts = 3,
      baseDelayMs = 1000,
      maxDelayMs = 10000,
    } = options;

    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        this.requestCount++;
        const result = await fetchFn();
        this.lastFetchTime = new Date();
        return result;
      } catch (error) {
        lastError = error as Error;
        this.errorCount++;

        const isLastAttempt = attempt === maxAttempts;
        if (isLastAttempt) {
          this.logger.error(
            `Fetch failed after ${maxAttempts} attempts: ${lastError.message}`
          );
          throw lastError;
        }

        // Exponential backoff
        const delay = Math.min(
          baseDelayMs * Math.pow(2, attempt - 1),
          maxDelayMs
        );

        this.logger.warn(
          `Fetch attempt ${attempt}/${maxAttempts} failed: ${lastError.message}. ` +
          `Retrying in ${delay}ms...`
        );

        await this.sleep(delay);
      }
    }

    throw lastError;
  }

  /**
   * Rate limit delay if needed
   */
  protected async respectRateLimit(): Promise<void> {
    const rateLimit = this.getRateLimit();

    if (!rateLimit.requestsPerMinute) {
      return; // No rate limit
    }

    if (this.lastFetchTime) {
      const timeSinceLastFetch = Date.now() - this.lastFetchTime.getTime();
      const minTimeBetweenRequests = (60 * 1000) / rateLimit.requestsPerMinute;

      if (timeSinceLastFetch < minTimeBetweenRequests) {
        const waitTime = minTimeBetweenRequests - timeSinceLastFetch;
        this.logger.debug(`Rate limit: waiting ${waitTime}ms`);
        await this.sleep(waitTime);
      }
    }
  }

  /**
   * Utility: Sleep for specified milliseconds
   */
  protected sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Utility: Clean and normalize text
   */
  protected cleanText(text: string): string {
    return text
      .replace(/\s+/g, ' ') // Collapse whitespace
      .replace(/\n{3,}/g, '\n\n') // Max 2 consecutive newlines
      .trim();
  }

  /**
   * Utility: Extract stock/crypto symbols from text
   * Simple regex-based extraction (can be enhanced)
   */
  protected extractSymbols(text: string): string[] {
    // Common ticker patterns: $AAPL, AAPL, BTC-USD, etc.
    const tickerPatterns = [
      /\$([A-Z]{2,5})\b/g, // $TSLA
      /\b([A-Z]{2,5})[- ](USD|USDT)\b/g, // BTC-USD
      /\b(AAPL|MSFT|GOOGL|AMZN|TSLA|META|NVDA|NFLX|AMD|INTC)\b/g, // Common stocks
    ];

    const symbols = new Set<string>();

    for (const pattern of tickerPatterns) {
      const matches = text.matchAll(pattern);
      for (const match of matches) {
        symbols.add(match[1]);
      }
    }

    return Array.from(symbols);
  }

  /**
   * Get connector stats
   */
  getStats() {
    return {
      name: this.name,
      requestCount: this.requestCount,
      errorCount: this.errorCount,
      errorRate: this.requestCount > 0
        ? this.errorCount / this.requestCount
        : 0,
      lastFetchTime: this.lastFetchTime,
    };
  }
}

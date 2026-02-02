import { DocumentType } from "@investment-ai/database";

/**
 * Raw content item from external source
 */
export interface RawContentItem {
  id: string;
  title: string;
  content: string;
  url: string;
  publishedAt: Date;
  metadata?: Record<string, any>;
}

/**
 * Parsed content ready for database storage
 */
export interface ParsedContent {
  type: DocumentType;
  title: string;
  content: string;
  source: string;
  sourceUrl: string;
  publishedAt: Date;
  metadata: Record<string, any>;
  mentionedSymbols?: string[]; // Extracted stock/crypto symbols
}

/**
 * Fetch options for content retrieval
 */
export interface FetchOptions {
  limit?: number;
  startDate?: Date;
  endDate?: Date;
  symbols?: string[];
  filters?: Record<string, any>;
}

/**
 * Rate limit information
 */
export interface RateLimitInfo {
  requestsPerMinute?: number;
  requestsPerDay?: number;
  windowMs?: number;
}

/**
 * Content extraction result
 */
export interface ContentExtractionResult {
  success: boolean;
  content?: ParsedContent;
  error?: string;
  retryable?: boolean;
}

/**
 * Base interface for all content connectors
 * All connectors (news, SEC, earnings, etc.) must implement this
 */
export interface IContentConnector {
  /**
   * Unique name for this connector
   */
  readonly name: string;

  /**
   * Type of documents this connector produces
   */
  readonly documentType: DocumentType;

  /**
   * Fetch recent content from the source
   * @param options - Fetch parameters
   * @returns Array of raw content items
   */
  fetchRecent(options?: FetchOptions): Promise<RawContentItem[]>;

  /**
   * Fetch a specific content item by ID or URL
   * @param id - Unique identifier or URL
   * @returns Raw content item or null if not found
   */
  fetchById(id: string): Promise<RawContentItem | null>;

  /**
   * Parse raw content into structured format
   * Extract symbols, metadata, etc.
   * @param raw - Raw content from source
   * @param contextSymbols - Symbols that were requested during fetch (for linking)
   * @returns Parsed content ready for database
   */
  parse(raw: RawContentItem, contextSymbols?: string[]): Promise<ContentExtractionResult>;

  /**
   * Get rate limit information for this connector
   * @returns Rate limit details
   */
  getRateLimit(): RateLimitInfo;

  /**
   * Test if connector is healthy and can fetch data
   * @returns true if connector is working
   */
  healthCheck(): Promise<boolean>;
}

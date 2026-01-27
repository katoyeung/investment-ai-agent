/**
 * FinancialDataCacheService
 *
 * Multi-tier caching system for financial data with configurable TTLs
 * Provides significant performance improvement by reducing redundant API calls
 *
 * Cache Tiers:
 * - REALTIME: 5 minutes (for live prices, quotes)
 * - SHORT: 15 minutes (for recent trends, analyst ratings)
 * - MEDIUM: 24 hours (for daily financial data, fundamentals)
 * - LONG: 7 days (for historical data, institutional holdings)
 */

import { Injectable, Logger } from '@nestjs/common';
import { FinancialData, HistoricalTrendData, AnalystRatingsData, FundFlowData, InstitutionalHoldingsData } from '@investment-ai/shared';

// Cache tier definitions
export enum CacheTier {
  REALTIME = 'REALTIME',   // 5 minutes
  SHORT = 'SHORT',         // 15 minutes
  MEDIUM = 'MEDIUM',       // 24 hours
  LONG = 'LONG',           // 7 days
}

// Cache TTL configuration (in milliseconds)
const CACHE_TTL = {
  [CacheTier.REALTIME]: 5 * 60 * 1000,      // 5 minutes
  [CacheTier.SHORT]: 15 * 60 * 1000,        // 15 minutes
  [CacheTier.MEDIUM]: 24 * 60 * 60 * 1000,  // 24 hours
  [CacheTier.LONG]: 7 * 24 * 60 * 60 * 1000, // 7 days
};

// Cache entry structure
interface CacheEntry<T> {
  data: T;
  cachedAt: Date;
  tier: CacheTier;
  source: string;
  hits: number;
}

// Cache statistics
interface CacheStats {
  hits: number;
  misses: number;
  totalRequests: number;
  hitRate: number;
  entries: number;
  tierStats: {
    [key in CacheTier]: { hits: number; misses: number; entries: number };
  };
}

// Cache key structure
type CacheKey = string;

@Injectable()
export class FinancialDataCacheService {
  private readonly logger = new Logger(FinancialDataCacheService.name);

  // In-memory cache storage (could be replaced with Redis for distributed caching)
  private cache = new Map<CacheKey, CacheEntry<any>>();

  // Statistics tracking
  private stats = {
    hits: 0,
    misses: 0,
    tierStats: {
      [CacheTier.REALTIME]: { hits: 0, misses: 0, entries: 0 },
      [CacheTier.SHORT]: { hits: 0, misses: 0, entries: 0 },
      [CacheTier.MEDIUM]: { hits: 0, misses: 0, entries: 0 },
      [CacheTier.LONG]: { hits: 0, misses: 0, entries: 0 },
    },
  };

  constructor() {
    this.logger.log('FinancialDataCacheService initialized with multi-tier caching');

    // Start periodic cleanup of expired entries (every 10 minutes)
    setInterval(() => this.cleanupExpiredEntries(), 10 * 60 * 1000);
  }

  /**
   * Get cached financial data
   * @param symbol - Stock symbol
   * @param tier - Cache tier to check
   * @returns Cached data or null if not found/expired
   */
  getFinancialData(symbol: string, tier: CacheTier = CacheTier.SHORT): FinancialData | null {
    return this.get<FinancialData>(this.buildKey('financial', symbol), tier);
  }

  /**
   * Set cached financial data
   * @param symbol - Stock symbol
   * @param data - Financial data to cache
   * @param tier - Cache tier
   * @param source - Data source name
   */
  setFinancialData(symbol: string, data: FinancialData, tier: CacheTier = CacheTier.SHORT, source: string): void {
    this.set(this.buildKey('financial', symbol), data, tier, source);
  }

  /**
   * Get cached trend data
   */
  getTrendData(symbol: string, tier: CacheTier = CacheTier.SHORT): HistoricalTrendData | null {
    return this.get<HistoricalTrendData>(this.buildKey('trend', symbol), tier);
  }

  /**
   * Set cached trend data
   */
  setTrendData(symbol: string, data: HistoricalTrendData, tier: CacheTier = CacheTier.SHORT, source: string): void {
    this.set(this.buildKey('trend', symbol), data, tier, source);
  }

  /**
   * Get cached analyst ratings
   */
  getAnalystRatings(symbol: string, tier: CacheTier = CacheTier.SHORT): AnalystRatingsData | null {
    return this.get<AnalystRatingsData>(this.buildKey('analyst', symbol), tier);
  }

  /**
   * Set cached analyst ratings
   */
  setAnalystRatings(symbol: string, data: AnalystRatingsData, tier: CacheTier = CacheTier.SHORT, source: string): void {
    this.set(this.buildKey('analyst', symbol), data, tier, source);
  }

  /**
   * Get cached fund flow data
   */
  getFundFlow(symbol: string, tier: CacheTier = CacheTier.REALTIME): FundFlowData | null {
    return this.get<FundFlowData>(this.buildKey('flow', symbol), tier);
  }

  /**
   * Set cached fund flow data
   */
  setFundFlow(symbol: string, data: FundFlowData, tier: CacheTier = CacheTier.REALTIME, source: string): void {
    this.set(this.buildKey('flow', symbol), data, tier, source);
  }

  /**
   * Get cached institutional holdings
   */
  getInstitutionalHoldings(symbol: string, tier: CacheTier = CacheTier.MEDIUM): InstitutionalHoldingsData | null {
    return this.get<InstitutionalHoldingsData>(this.buildKey('institutional', symbol), tier);
  }

  /**
   * Set cached institutional holdings
   */
  setInstitutionalHoldings(symbol: string, data: InstitutionalHoldingsData, tier: CacheTier = CacheTier.MEDIUM, source: string): void {
    this.set(this.buildKey('institutional', symbol), data, tier, source);
  }

  /**
   * Generic get method with tier fallback
   * Checks if cache entry exists and is not expired
   * Automatically tracks hits/misses
   */
  private get<T>(key: CacheKey, preferredTier: CacheTier): T | null {
    const entry = this.cache.get(key);

    if (!entry) {
      this.recordMiss(preferredTier);
      this.logger.debug(`Cache MISS: ${key} (${preferredTier})`);
      return null;
    }

    // Check if expired
    const now = Date.now();
    const elapsed = now - entry.cachedAt.getTime();
    const ttl = CACHE_TTL[entry.tier];

    if (elapsed > ttl) {
      // Expired - remove from cache
      this.cache.delete(key);
      this.updateTierStats(entry.tier, -1); // Decrease entry count
      this.recordMiss(preferredTier);
      this.logger.debug(`Cache EXPIRED: ${key} (${entry.tier}, ${Math.floor(elapsed / 1000)}s old)`);
      return null;
    }

    // Cache hit
    entry.hits++;
    this.recordHit(entry.tier);
    const age = Math.floor(elapsed / 1000);
    this.logger.debug(`Cache HIT: ${key} (${entry.tier}, ${age}s old, ${entry.hits} hits)`);

    return entry.data as T;
  }

  /**
   * Generic set method
   */
  private set<T>(key: CacheKey, data: T, tier: CacheTier, source: string): void {
    const existingEntry = this.cache.get(key);

    const entry: CacheEntry<T> = {
      data,
      cachedAt: new Date(),
      tier,
      source,
      hits: 0,
    };

    this.cache.set(key, entry);

    // Update entry count stats
    if (existingEntry) {
      this.updateTierStats(existingEntry.tier, -1);
    }
    this.updateTierStats(tier, 1);

    this.logger.debug(`Cache SET: ${key} (${tier}, source: ${source})`);
  }

  /**
   * Get all cached data for a symbol (all types)
   */
  getAllForSymbol(symbol: string): {
    financial: FinancialData | null;
    trend: HistoricalTrendData | null;
    analyst: AnalystRatingsData | null;
    flow: FundFlowData | null;
    institutional: InstitutionalHoldingsData | null;
  } {
    return {
      financial: this.getFinancialData(symbol),
      trend: this.getTrendData(symbol),
      analyst: this.getAnalystRatings(symbol),
      flow: this.getFundFlow(symbol),
      institutional: this.getInstitutionalHoldings(symbol),
    };
  }

  /**
   * Invalidate specific cache entry
   */
  invalidate(symbol: string, dataType: string): void {
    const key = this.buildKey(dataType, symbol);
    if (this.cache.delete(key)) {
      this.logger.log(`Cache INVALIDATED: ${key}`);
    }
  }

  /**
   * Invalidate all cache entries for a symbol
   */
  invalidateSymbol(symbol: string): void {
    const dataTypes = ['financial', 'trend', 'analyst', 'flow', 'institutional'];
    let count = 0;
    for (const type of dataTypes) {
      const key = this.buildKey(type, symbol);
      if (this.cache.delete(key)) {
        count++;
      }
    }
    this.logger.log(`Cache INVALIDATED: ${count} entries for ${symbol}`);
  }

  /**
   * Clear all cache entries
   */
  clear(): void {
    const size = this.cache.size;
    this.cache.clear();

    // Reset tier stats
    for (const tier of Object.values(CacheTier)) {
      this.stats.tierStats[tier].entries = 0;
    }

    this.logger.log(`Cache CLEARED: ${size} entries removed`);
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    const totalRequests = this.stats.hits + this.stats.misses;
    const hitRate = totalRequests > 0 ? (this.stats.hits / totalRequests) * 100 : 0;

    return {
      hits: this.stats.hits,
      misses: this.stats.misses,
      totalRequests,
      hitRate: parseFloat(hitRate.toFixed(2)),
      entries: this.cache.size,
      tierStats: { ...this.stats.tierStats },
    };
  }

  /**
   * Get cache entries by tier
   */
  getEntriesByTier(tier: CacheTier): Array<{ key: string; age: number; source: string; hits: number }> {
    const now = Date.now();
    const entries: Array<{ key: string; age: number; source: string; hits: number }> = [];

    for (const [key, entry] of this.cache.entries()) {
      if (entry.tier === tier) {
        entries.push({
          key,
          age: Math.floor((now - entry.cachedAt.getTime()) / 1000),
          source: entry.source,
          hits: entry.hits,
        });
      }
    }

    return entries;
  }

  /**
   * Cleanup expired entries (called periodically)
   */
  private cleanupExpiredEntries(): void {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, entry] of this.cache.entries()) {
      const elapsed = now - entry.cachedAt.getTime();
      const ttl = CACHE_TTL[entry.tier];

      if (elapsed > ttl) {
        this.cache.delete(key);
        this.updateTierStats(entry.tier, -1);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.logger.log(`Cache cleanup: removed ${cleaned} expired entries`);
    }
  }

  /**
   * Build cache key
   */
  private buildKey(dataType: string, symbol: string): CacheKey {
    return `${dataType}:${symbol.toUpperCase()}`;
  }

  /**
   * Record cache hit
   */
  private recordHit(tier: CacheTier): void {
    this.stats.hits++;
    this.stats.tierStats[tier].hits++;
  }

  /**
   * Record cache miss
   */
  private recordMiss(tier: CacheTier): void {
    this.stats.misses++;
    this.stats.tierStats[tier].misses++;
  }

  /**
   * Update tier entry count
   */
  private updateTierStats(tier: CacheTier, delta: number): void {
    this.stats.tierStats[tier].entries += delta;
  }

  /**
   * Get cache size information
   */
  getSizeInfo(): {
    totalEntries: number;
    entriesByTier: { [key in CacheTier]: number };
    estimatedMemoryUsage: string;
  } {
    const entriesByTier: { [key in CacheTier]: number } = {
      [CacheTier.REALTIME]: 0,
      [CacheTier.SHORT]: 0,
      [CacheTier.MEDIUM]: 0,
      [CacheTier.LONG]: 0,
    };

    for (const entry of this.cache.values()) {
      entriesByTier[entry.tier]++;
    }

    // Rough estimate: each entry ~1KB on average
    const estimatedBytes = this.cache.size * 1024;
    const estimatedMemoryUsage = this.formatBytes(estimatedBytes);

    return {
      totalEntries: this.cache.size,
      entriesByTier,
      estimatedMemoryUsage,
    };
  }

  /**
   * Format bytes to human readable
   */
  private formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  /**
   * Get warm cache status (symbols with all data types cached)
   */
  getWarmSymbols(): string[] {
    const symbolDataTypes = new Map<string, Set<string>>();

    for (const [key, entry] of this.cache.entries()) {
      const [dataType, symbol] = key.split(':');
      if (!symbolDataTypes.has(symbol)) {
        symbolDataTypes.set(symbol, new Set());
      }
      symbolDataTypes.get(symbol)!.add(dataType);
    }

    // Return symbols that have all 5 data types cached
    const requiredTypes = new Set(['financial', 'trend', 'analyst', 'flow', 'institutional']);
    const warmSymbols: string[] = [];

    for (const [symbol, types] of symbolDataTypes.entries()) {
      if (types.size >= 3) { // At least 3 data types cached
        warmSymbols.push(symbol);
      }
    }

    return warmSymbols.sort();
  }
}

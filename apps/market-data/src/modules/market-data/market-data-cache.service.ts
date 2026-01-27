import { Injectable, Logger } from '@nestjs/common';
import { prisma } from '@investment-ai/database';
import { PriceSnapshotDto } from './dto/price-cache.dto';

@Injectable()
export class MarketDataCacheService {
  private readonly logger = new Logger(MarketDataCacheService.name);
  private cacheHits = 0;
  private cacheMisses = 0;

  /**
   * Cache a price snapshot to the database
   */
  async cachePriceSnapshot(snapshot: PriceSnapshotDto): Promise<void> {
    try {
      await prisma.priceCache.create({
        data: {
          symbol: snapshot.symbol,
          price: snapshot.price,
          bid: snapshot.bid,
          ask: snapshot.ask,
          change24h: snapshot.change24h,
          changePercent24h: snapshot.changePercent24h,
          volume24h: snapshot.volume24h,
          high24h: snapshot.high24h,
          low24h: snapshot.low24h,
          source: snapshot.source,
          fetchedAt: snapshot.fetchedAt,
        },
      });

      this.logger.debug(`Cached price snapshot for ${snapshot.symbol} from ${snapshot.source}`);
    } catch (error) {
      this.logger.error(`Error caching price for ${snapshot.symbol}:`, error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Batch cache multiple price snapshots
   */
  async cachePriceSnapshots(snapshots: PriceSnapshotDto[]): Promise<void> {
    if (snapshots.length === 0) return;

    try {
      await prisma.priceCache.createMany({
        data: snapshots.map((s) => ({
          symbol: s.symbol,
          price: s.price,
          bid: s.bid,
          ask: s.ask,
          change24h: s.change24h,
          changePercent24h: s.changePercent24h,
          volume24h: s.volume24h,
          high24h: s.high24h,
          low24h: s.low24h,
          source: s.source,
          fetchedAt: s.fetchedAt,
        })),
        skipDuplicates: true,
      });

      this.logger.debug(`Cached ${snapshots.length} price snapshots`);
    } catch (error) {
      this.logger.error('Error caching price snapshots:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Get the latest cached price for a symbol
   */
  async getLatestCachedPrice(symbol: string, maxAgeSeconds = 60): Promise<PriceSnapshotDto | null> {
    try {
      const cutoff = new Date(Date.now() - maxAgeSeconds * 1000);

      const cached = await prisma.priceCache.findFirst({
        where: {
          symbol,
          fetchedAt: {
            gte: cutoff,
          },
        },
        orderBy: {
          fetchedAt: 'desc',
        },
      });

      if (!cached) {
        this.cacheMisses++;
        return null;
      }

      this.cacheHits++;
      return {
        symbol: cached.symbol,
        price: cached.price,
        bid: cached.bid,
        ask: cached.ask,
        change24h: cached.change24h,
        changePercent24h: cached.changePercent24h,
        volume24h: cached.volume24h,
        high24h: cached.high24h,
        low24h: cached.low24h,
        source: cached.source,
        fetchedAt: cached.fetchedAt,
      };
    } catch (error) {
      this.logger.error(`Error getting cached price for ${symbol}:`, error instanceof Error ? error.message : String(error));
      this.cacheMisses++;
      return null;
    }
  }

  /**
   * Get latest cached prices for multiple symbols
   */
  async getLatestCachedPrices(symbols: string[], maxAgeSeconds = 60): Promise<Map<string, PriceSnapshotDto>> {
    const result = new Map<string, PriceSnapshotDto>();

    if (symbols.length === 0) return result;

    try {
      const cutoff = new Date(Date.now() - maxAgeSeconds * 1000);

      const cached = await prisma.priceCache.findMany({
        where: {
          symbol: {
            in: symbols,
          },
          fetchedAt: {
            gte: cutoff,
          },
        },
        orderBy: {
          fetchedAt: 'desc',
        },
      });

      // Get the latest entry for each symbol
      const latestBySymbol = new Map<string, any>();
      for (const item of cached) {
        if (!latestBySymbol.has(item.symbol) || item.fetchedAt > latestBySymbol.get(item.symbol).fetchedAt) {
          latestBySymbol.set(item.symbol, item);
        }
      }

      for (const [symbol, data] of latestBySymbol) {
        result.set(symbol, {
          symbol: data.symbol,
          price: data.price,
          bid: data.bid,
          ask: data.ask,
          change24h: data.change24h,
          changePercent24h: data.changePercent24h,
          volume24h: data.volume24h,
          high24h: data.high24h,
          low24h: data.low24h,
          source: data.source,
          fetchedAt: data.fetchedAt,
        });
        this.cacheHits++;
      }

      // Track misses
      for (const symbol of symbols) {
        if (!result.has(symbol)) {
          this.cacheMisses++;
        }
      }
    } catch (error) {
      this.logger.error('Error getting batch cached prices:', error instanceof Error ? error.message : String(error));
      symbols.forEach(() => this.cacheMisses++);
    }

    return result;
  }

  /**
   * Get price history for a symbol
   */
  async getPriceHistory(symbol: string, startTime: Date, endTime: Date): Promise<PriceSnapshotDto[]> {
    try {
      const prices = await prisma.priceCache.findMany({
        where: {
          symbol,
          fetchedAt: {
            gte: startTime,
            lte: endTime,
          },
        },
        orderBy: {
          fetchedAt: 'asc',
        },
      });

      return prices.map((p) => ({
        symbol: p.symbol,
        price: p.price,
        bid: p.bid,
        ask: p.ask,
        change24h: p.change24h,
        changePercent24h: p.changePercent24h,
        volume24h: p.volume24h,
        high24h: p.high24h,
        low24h: p.low24h,
        source: p.source,
        fetchedAt: p.fetchedAt,
      }));
    } catch (error) {
      this.logger.error(`Error getting price history for ${symbol}:`, error instanceof Error ? error.message : String(error));
      return [];
    }
  }

  /**
   * Prune old cache data
   */
  async pruneOldCache(retentionDays = 30): Promise<number> {
    try {
      const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

      const result = await prisma.priceCache.deleteMany({
        where: {
          fetchedAt: {
            lt: cutoff,
          },
        },
      });

      this.logger.log(`Pruned ${result.count} old cache entries (older than ${retentionDays} days)`);
      return result.count;
    } catch (error) {
      this.logger.error('Error pruning old cache:', error instanceof Error ? error.message : String(error));
      return 0;
    }
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    const total = this.cacheHits + this.cacheMisses;
    const hitRate = total > 0 ? (this.cacheHits / total) * 100 : 0;

    return {
      hits: this.cacheHits,
      misses: this.cacheMisses,
      total,
      hitRate: parseFloat(hitRate.toFixed(2)),
    };
  }

  /**
   * Reset cache statistics
   */
  resetStats() {
    this.cacheHits = 0;
    this.cacheMisses = 0;
  }
}

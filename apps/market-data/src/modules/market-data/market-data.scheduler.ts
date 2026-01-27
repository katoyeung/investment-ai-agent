import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MarketDataService } from './market-data.service';
import { MarketDataCacheService } from './market-data-cache.service';
import { MonitoringListService } from './monitoring-list.service';
import { RateLimitTrackerService } from './rate-limit-tracker.service';

@Injectable()
export class MarketDataUpdateScheduler {
  private readonly logger = new Logger(MarketDataUpdateScheduler.name);

  constructor(
    private readonly marketDataService: MarketDataService,
    private readonly cacheService: MarketDataCacheService,
    private readonly monitoringService: MonitoringListService,
    private readonly rateLimitService: RateLimitTrackerService,
  ) {}

  async onModuleInit() {
    this.logger.log('Market Data Update Scheduler initialized');
    await this.syncMonitoringList();
  }

  /**
   * HIGH priority: Crypto positions - every 5 seconds
   */
  @Cron('*/5 * * * * *', {
    timeZone: 'UTC',
  })
  async updateHighPrioritySymbols() {
    try {
      const { HIGH } = await this.monitoringService.getSymbolsByPriority();

      if (HIGH.length === 0) {
        return;
      }

      this.logger.debug(`Updating ${HIGH.length} HIGH priority symbols (crypto)`);

      for (const symbol of HIGH) {
        const canFetch = await this.rateLimitService.canFetch('binance');
        if (!canFetch) {
          continue;
        }

        try {
          const quote = await this.marketDataService.getQuoteSmart(symbol, 15);
          if (quote) {
            this.logger.debug(`Updated HIGH priority: ${symbol} @ ${quote.price}`);
          }
        } catch (error) {
          this.logger.debug(`Failed to update ${symbol}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      this.logger.error('Error updating HIGH priority symbols:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * MEDIUM priority: Stocks/ETFs - every 15 seconds
   */
  @Cron('*/15 * * * * *', {
    timeZone: 'UTC',
  })
  async updateMediumPrioritySymbols() {
    try {
      const { MEDIUM } = await this.monitoringService.getSymbolsByPriority();

      if (MEDIUM.length === 0) {
        return;
      }

      this.logger.debug(`Updating ${MEDIUM.length} MEDIUM priority symbols (stocks/etfs)`);

      const canFetch = await this.rateLimitService.canFetch('yahoo_finance');
      if (!canFetch) {
        this.logger.debug('Yahoo Finance rate limited, skipping MEDIUM priority update');
        return;
      }

      for (const symbol of MEDIUM) {
        try {
          const quote = await this.marketDataService.getQuoteSmart(symbol, 60);
          if (quote) {
            this.logger.debug(`Updated MEDIUM priority: ${symbol} @ ${quote.price}`);
          }
        } catch (error) {
          this.logger.debug(`Failed to update ${symbol}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      await this.rateLimitService.recordSuccess('yahoo_finance');
    } catch (error) {
      this.logger.error('Error updating MEDIUM priority symbols:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * LOW priority: Forex/less liquid - every 60 seconds
   */
  @Cron('*/60 * * * * *', {
    timeZone: 'UTC',
  })
  async updateLowPrioritySymbols() {
    try {
      const { LOW } = await this.monitoringService.getSymbolsByPriority();

      if (LOW.length === 0) {
        return;
      }

      this.logger.debug(`Updating ${LOW.length} LOW priority symbols (forex)`);

      const canFetch = await this.rateLimitService.canFetch('yahoo_finance');
      if (!canFetch) {
        this.logger.debug('Yahoo Finance rate limited, skipping LOW priority update');
        return;
      }

      for (const symbol of LOW) {
        try {
          const quote = await this.marketDataService.getQuoteSmart(symbol, 120);
          if (quote) {
            this.logger.debug(`Updated LOW priority: ${symbol} @ ${quote.price}`);
          }
        } catch (error) {
          this.logger.debug(`Failed to update ${symbol}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      await this.rateLimitService.recordSuccess('yahoo_finance');
    } catch (error) {
      this.logger.error('Error updating LOW priority symbols:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Sync monitoring list with portfolio positions - every 5 minutes
   */
  @Cron(CronExpression.EVERY_5_MINUTES, {
    timeZone: 'UTC',
  })
  async syncMonitoringList() {
    try {
      this.logger.log('Syncing monitoring list with portfolio positions...');
      const result = await this.monitoringService.syncFromPortfolioPositions();

      if (result.added > 0 || result.updated > 0 || result.removed > 0) {
        this.logger.log(
          `Monitoring list synced: added=${result.added}, updated=${result.updated}, removed=${result.removed}, total=${result.total}`
        );
      }
    } catch (error) {
      this.logger.error('Error syncing monitoring list:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Cache maintenance - every 6 hours
   */
  @Cron(CronExpression.EVERY_6_HOURS, {
    timeZone: 'UTC',
  })
  async maintainCache() {
    try {
      this.logger.log('Running cache maintenance...');
      const deleted = await this.cacheService.pruneOldCache(30);

      this.logger.log(`Cache maintenance complete: pruned ${deleted} old entries`);

      const stats = this.cacheService.getCacheStats();
      this.logger.log(`Cache stats: hits=${stats.hits}, misses=${stats.misses}, hitRate=${stats.hitRate}%`);

      this.cacheService.resetStats();
    } catch (error) {
      this.logger.error('Error maintaining cache:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Reset rate limit counters - every minute
   */
  @Cron(CronExpression.EVERY_MINUTE, {
    timeZone: 'UTC',
  })
  async resetRateLimitCounters() {
    try {
      await this.rateLimitService.resetCounters();
      this.logger.debug('Rate limit counters reset');
    } catch (error) {
      this.logger.error('Error resetting rate limit counters:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Log scheduler status every hour
   */
  @Cron(CronExpression.EVERY_HOUR, {
    timeZone: 'UTC',
  })
  async logStatus() {
    try {
      const [symbols, cacheStats, sources] = await Promise.all([
        this.monitoringService.getSymbolsByPriority(),
        this.cacheService.getCacheStats(),
        this.rateLimitService.getAllStats(),
      ]);

      this.logger.log('=== Market Data Scheduler Status ===');
      this.logger.log(`Monitoring list: HIGH=${symbols.HIGH.length}, MEDIUM=${symbols.MEDIUM.length}, LOW=${symbols.LOW.length}`);
      this.logger.log(`Cache: hitRate=${cacheStats.hitRate}%, hits=${cacheStats.hits}, misses=${cacheStats.misses}`);

      for (const source of sources) {
        this.logger.log(
          `Source ${source.source}: ${source.requestsLastMinute}/${source.requestsPerMinute} req/min, limited=${source.isRateLimited}`
        );
      }
    } catch (error) {
      this.logger.error('Error logging status:', error instanceof Error ? error.message : String(error));
    }
  }
}

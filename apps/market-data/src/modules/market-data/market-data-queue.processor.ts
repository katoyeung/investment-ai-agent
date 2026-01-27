import { Processor, Process } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { DataAggregationService } from './data-aggregation.service';
import { prisma } from '@investment-ai/database';

export interface MarketDataJob {
  symbol: string;
  assetType?: string;
  exchange?: string;
  priority?: number;
  updateInterval?: number;
  userId?: string;
}

@Processor('market-data')
export class MarketDataProcessor {
  private readonly logger = new Logger(MarketDataProcessor.name);

  constructor(
    private readonly dataAggregation: DataAggregationService,
  ) {
    this.logger.log('📦 Market Data Queue Processor initialized');
  }

  /**
   * Process immediate market data fetch for new positions
   * Runs asynchronously in background with retries
   */
  @Process('fetch-quote')
  async handleFetchQuote(job: Job<MarketDataJob>) {
    const { symbol, assetType } = job.data;

    this.logger.log(`📥 Processing fetch-quote job for ${symbol} (attempt ${job.attemptsMade + 1}/${job.opts.attempts})`);

    try {
      // Update job progress
      job.progress(10);

      // Step 1: Ensure symbol is in monitoring list
      await this.ensureMonitoringList(job.data);
      job.progress(50);

      // Step 2: Fetch fresh data from external APIs
      const quote = await this.dataAggregation.getQuote(symbol);
      job.progress(90);

      // Step 3: Verify data was cached
      const cached = await this.dataAggregation['getFromCache'](symbol);
      if (!cached) {
        throw new Error(`Failed to cache quote for ${symbol}`);
      }

      job.progress(100);

      this.logger.log(`✅ Successfully fetched and cached ${symbol} @ ${quote.price}`);

      return {
        success: true,
        symbol,
        price: quote.price,
        timestamp: quote.timestamp,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      this.logger.error(`❌ Failed to fetch ${symbol}: ${errorMsg}`);

      // Don't retry on certain errors
      if (this.isNonRetryableError(error)) {
        this.logger.warn(`⚠️  Non-retryable error for ${symbol}, marking job as failed`);
        throw error; // Bull won't retry
      }

      // Bull will automatically retry based on job opts
      throw error;
    }
  }

  /**
   * Process batch quote updates
   * Used for bulk updates from scheduler
   */
  @Process('fetch-batch-quotes')
  async handleFetchBatchQuotes(job: Job<{ symbols: string[] }>) {
    const { symbols } = job.data;
    const total = symbols.length;
    let success = 0;
    let failed = 0;

    this.logger.log(`📦 Processing batch fetch for ${total} symbols`);

    const results = [];

    for (let i = 0; i < total; i++) {
      const symbol = symbols[i];

      try {
        const quote = await this.dataAggregation.getQuote(symbol);
        success++;
        results.push({ symbol, success: true, price: quote.price });

        // Update progress
        job.progress(Math.round(((i + 1) / total) * 100));
      } catch (error) {
        failed++;
        const errorMsg = error instanceof Error ? error.message : String(error);
        this.logger.error(`Failed to fetch ${symbol}: ${errorMsg}`);
        results.push({ symbol, success: false, error: errorMsg });
      }
    }

    this.logger.log(`✅ Batch complete: ${success} success, ${failed} failed`);

    return {
      total,
      success,
      failed,
      results,
    };
  }

  /**
   * Process monitoring list sync
   */
  @Process('sync-monitoring-list')
  async handleSyncMonitoringList(job: Job) {
    this.logger.log('🔄 Syncing monitoring list with portfolio positions...');

    try {
      const positions: any[] = await prisma.$queryRawUnsafe(`
        SELECT
          symbol,
          asset_type as "assetType",
          COUNT(*) as position_count
        FROM positions
        WHERE current_quantity > 0
        GROUP BY symbol, asset_type
      `);

      let added = 0;
      let updated = 0;

      for (const pos of positions) {
        const priority = this.getPriority(pos.assetType);
        const updateInterval = this.getUpdateInterval(pos.assetType);
        const exchange = this.getDefaultExchange(pos.assetType);

        // Check if exists
        const existing: any[] = await prisma.$queryRawUnsafe(`
          SELECT id FROM market_data_monitoring_list
          WHERE symbol = $1 LIMIT 1
        `, pos.symbol);

        if (existing && existing.length > 0) {
          // Update
          await prisma.$queryRawUnsafe(`
            UPDATE market_data_monitoring_list
            SET priority = $1, "updateInterval" = $2, "isActive" = true
            WHERE symbol = $3
          `, priority, updateInterval, pos.symbol);
          updated++;
        } else {
          // Add
          await prisma.$queryRawUnsafe(`
            INSERT INTO market_data_monitoring_list (symbol, "assetType", exchange, priority, "updateInterval", "isActive", metadata)
            VALUES ($1, $2, $3, $4, $5, true, '{"auto_added": true}'::jsonb)
            ON CONFLICT (symbol, exchange) DO UPDATE SET
              priority = EXCLUDED.priority,
              "updateInterval" = EXCLUDED."updateInterval",
              "isActive" = true
          `, pos.symbol, pos.assetType, exchange, priority, updateInterval);
          added++;
        }
      }

      this.logger.log(`✅ Monitoring list synced: ${added} added, ${updated} updated`);

      return {
        success: true,
        totalPositions: positions.length,
        added,
        updated,
      };
    } catch (error) {
      this.logger.error('Failed to sync monitoring list:', error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  // ============================================================
  // PRIVATE HELPERS
  // ============================================================

  private async ensureMonitoringList(jobData: MarketDataJob): Promise<void> {
    const { symbol, assetType = 'STOCK', exchange, priority, updateInterval } = jobData;

    const finalExchange = exchange || this.getDefaultExchange(assetType);
    const finalPriority = priority || this.getPriority(assetType);
    const finalInterval = updateInterval || this.getUpdateInterval(assetType);

    await prisma.$queryRawUnsafe(`
      INSERT INTO market_data_monitoring_list (symbol, "assetType", exchange, priority, "updateInterval", "isActive", metadata)
      VALUES ($1, $2, $3, $4, $5, true, '{"queue": "immediate"}'::jsonb)
      ON CONFLICT (symbol, exchange) DO UPDATE SET
        priority = EXCLUDED.priority,
        "updateInterval" = EXCLUDED."updateInterval",
        "isActive" = true,
        "lastFetchedAt" = CASE
          WHEN EXCLUDED."lastFetchedAt" IS NULL THEN NULL
          ELSE EXCLUDED."lastFetchedAt"
        END
    `, symbol.toUpperCase(), assetType, finalExchange, finalPriority, finalInterval);
  }

  private getPriority(assetType: string): number {
    const priorities: Record<string, number> = {
      'CRYPTO': 100,
      'FUTURE': 90,
      'MARGIN': 85,
      'STOCK': 50,
      'ETF': 50,
      'OPTION': 50,
      'INDEX': 40,
      'FOREX': 20,
      'MUTUAL_FUND': 10,
    };
    return priorities[assetType] || 50;
  }

  private getUpdateInterval(assetType: string): number {
    const intervals: Record<string, number> = {
      'CRYPTO': 5,
      'FUTURE': 5,
      'MARGIN': 10,
      'STOCK': 15,
      'ETF': 15,
      'OPTION': 15,
      'INDEX': 30,
      'FOREX': 60,
      'MUTUAL_FUND': 300,
    };
    return intervals[assetType] || 15;
  }

  private getDefaultExchange(assetType: string): string {
    const exchanges: Record<string, string> = {
      'CRYPTO': 'binance',
      'STOCK': 'NASDAQ',
      'ETF': 'NASDAQ',
      'FOREX': 'FOREX',
      'FUTURE': 'CME',
      'OPTION': 'NASDAQ',
      'INDEX': 'NASDAQ',
    };
    return exchanges[assetType] || 'NASDAQ';
  }

  private isNonRetryableError(error: any): boolean {
    const errorMsg = error instanceof Error ? error.message : String(error);

    // Don't retry if symbol doesn't exist on any exchange
    if (errorMsg.includes('Symbol not found') || errorMsg.includes('No data available')) {
      return true;
    }

    // Don't retry on authentication errors
    if (errorMsg.includes('Unauthorized') || errorMsg.includes('401') || errorMsg.includes('API key')) {
      return true;
    }

    return false;
  }
}

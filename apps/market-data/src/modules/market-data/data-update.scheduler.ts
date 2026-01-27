import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataAggregationService } from './data-aggregation.service';
import { prisma } from '@investment-ai/database';

@Injectable()
export class DataUpdateScheduler {
  private readonly logger = new Logger(DataUpdateScheduler.name);

  constructor(
    private readonly dataAggregation: DataAggregationService,
  ) {
    this.logger.log('Data Update Scheduler initialized');
  }

  /**
   * HIGH priority: Crypto positions - every 5 seconds
   */
  @Cron('*/5 * * * * *', {
    timeZone: 'UTC',
    name: 'update-high-priority-symbols',
  })
  async updateHighPrioritySymbols() {
    try {
      this.logger.debug('Running HIGH priority update (5s interval)...');
      // Only update symbols with priority >= 80
      await this.updateSymbolsByPriority(80);
    } catch (error) {
      this.logger.error('HIGH priority update failed:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * MEDIUM priority: Stocks/ETFs - every 15 seconds
   */
  @Cron('*/15 * * * * *', {
    timeZone: 'UTC',
    name: 'update-medium-priority-symbols',
  })
  async updateMediumPrioritySymbols() {
    try {
      this.logger.debug('Running MEDIUM priority update (15s interval)...');
      // Update symbols with priority 40-79
      await this.updateSymbolsByPriority(40, 79);
    } catch (error) {
      this.logger.error('MEDIUM priority update failed:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * LOW priority: Forex, others - every 60 seconds
   */
  @Cron('*/60 * * * * *', {
    timeZone: 'UTC',
    name: 'update-low-priority-symbols',
  })
  async updateLowPrioritySymbols() {
    try {
      this.logger.debug('Running LOW priority update (60s interval)...');
      // Update symbols with priority < 40
      await this.updateSymbolsByPriority(0, 39);
    } catch (error) {
      this.logger.error('LOW priority update failed:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Sync monitoring list with portfolio positions - every 5 minutes
   */
  @Cron('0 */5 * * * *', {
    timeZone: 'UTC',
    name: 'sync-monitoring-list',
  })
  async syncMonitoringList() {
    try {
      this.logger.log('Syncing monitoring list with portfolio positions...');

      const result: any[] = await prisma.$queryRawUnsafe(`
        SELECT
          symbol,
          COUNT(*) as position_count,
          MAX(CASE WHEN type IN ('CRYPTO', 'FUTURE', 'MARGIN') THEN 1 ELSE 0 END) as has_crypto
        FROM positions
        WHERE current_quantity > 0
        GROUP BY symbol
      `);

      let added = 0;
      let updated = 0;

      for (const row of result) {
        const symbol = row.symbol;
        const priority = row.has_crypto ? 100 : 50;
        const updateInterval = row.has_crypto ? 5 : 15; // seconds

        // Check if symbol exists in monitoring list
        const existing: any[] = await prisma.$queryRawUnsafe(`
          SELECT id FROM market_data_monitoring_list WHERE symbol = $1 LIMIT 1
        `, symbol.toUpperCase());

        if (existing && existing.length > 0) {
          // Update priority
          await prisma.$queryRawUnsafe(`
            UPDATE market_data_monitoring_list
            SET priority = $1, "updateInterval" = $2, "isActive" = true
            WHERE symbol = $3
          `, priority, updateInterval, symbol.toUpperCase());
          updated++;
        } else {
          // Add new symbol
          await prisma.$queryRawUnsafe(`
            INSERT INTO market_data_monitoring_list (symbol, priority, "updateInterval", "isActive", metadata)
            VALUES ($1, $2, $3, true, '{"auto_added": true}'::jsonb)
            ON CONFLICT (symbol, exchange) DO UPDATE SET
              priority = EXCLUDED.priority,
              "updateInterval" = EXCLUDED."updateInterval",
              "isActive" = true
          `, symbol.toUpperCase(), priority, updateInterval);
          added++;
        }
      }

      this.logger.log(`Monitoring list synced: ${added} added, ${updated} updated`);
    } catch (error) {
      this.logger.error('Monitoring list sync failed:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Cache maintenance - prune old data every 6 hours
   */
  @Cron('0 0 */6 * * *', {
    timeZone: 'UTC',
    name: 'maintain-cache',
  })
  async maintainCache() {
    try {
      this.logger.log('Running cache maintenance...');

      // Delete old quotes (older than 7 days)
      const deletedQuotes = await prisma.$executeRawUnsafe(`
        DELETE FROM quotes
        WHERE time < NOW() - INTERVAL '7 days'
      `);

      // Delete old bars (keep based on timeframe)
      const retentionRules = [
        { table: 'bars_1m', days: 2 },
        { table: 'bars_5m', days: 7 },
        { table: 'bars_15m', days: 14 },
        { table: 'bars_1h', days: 30 },
        { table: 'bars_4h', days: 90 },
        { table: 'bars_1d', days: 365 },
        { table: 'bars_1w', days: 365 * 5 }, // Keep 5 years of weekly data
      ];

      for (const rule of retentionRules) {
        const deleted = await prisma.$executeRawUnsafe(`
          DELETE FROM ${rule.table}
          WHERE time < NOW() - INTERVAL '${rule.days} days'
        `);
      }

      // Delete old data source metrics (older than 30 days)
      const deletedMetrics = await prisma.$executeRawUnsafe(`
        DELETE FROM data_source_metrics
        WHERE time < NOW() - INTERVAL '30 days'
      `);

      this.logger.log(`Cache maintenance complete: quotes deleted, ${retentionRules.length} bar tables pruned, metrics deleted`);
    } catch (error) {
      this.logger.error('Cache maintenance failed:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Update all symbols (fallback)
   */
  @Cron('0 */10 * * * *', {
    timeZone: 'UTC',
    name: 'update-all-symbols-fallback',
  })
  async updateAllSymbolsFallback() {
    try {
      this.logger.log('Running full monitoring list update (fallback)...');
      await this.dataAggregation.updateMonitoringList();
    } catch (error) {
      this.logger.error('Fallback update failed:', error instanceof Error ? error.message : String(error));
    }
  }

  // ============================================================
  // PRIVATE HELPER METHODS
  // ============================================================

  private async updateSymbolsByPriority(minPriority: number, maxPriority?: number): Promise<void> {
    try {
      const maxP = maxPriority !== undefined ? maxPriority : 999;

      const symbols: any[] = await prisma.$queryRawUnsafe(`
        SELECT symbol, "updateInterval"
        FROM market_data_monitoring_list
        WHERE "isActive" = true
          AND priority BETWEEN $1 AND $2
          AND ("lastFetchedAt" IS NULL OR "lastFetchedAt" < NOW() - ("updateInterval" || 's')::interval)
        ORDER BY priority DESC
        LIMIT 50
      `, minPriority, maxP);

      if (symbols.length === 0) {
        return;
      }

      this.logger.debug(`Updating ${symbols.length} ${minPriority >= 80 ? 'HIGH' : minPriority >= 40 ? 'MEDIUM' : 'LOW'} priority symbols`);

      for (const row of symbols) {
        try {
          await this.dataAggregation.getQuote(row.symbol);
        } catch (error) {
          this.logger.debug(`Failed to update ${row.symbol}:`, error instanceof Error ? error.message : String(error));
        }
      }
    } catch (error) {
      this.logger.error(`Priority update failed (${minPriority}-${maxPriority || '∞'}):`, error instanceof Error ? error.message : String(error));
    }
  }
}

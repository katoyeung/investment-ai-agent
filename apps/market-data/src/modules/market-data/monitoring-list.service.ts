import { Injectable, Logger } from '@nestjs/common';
import { prisma } from '@investment-ai/database';
import {
  CreateMonitoringItemDto,
  MonitoringListItem,
  SyncMonitoringListResponseDto,
} from './dto/monitoring-list.dto';

@Injectable()
export class MonitoringListService {
  private readonly logger = new Logger(MonitoringListService.name);

  /**
   * Auto-sync monitoring list from active portfolio positions
   */
  async syncFromPortfolioPositions(): Promise<SyncMonitoringListResponseDto> {
    try {
      this.logger.log('Syncing monitoring list from portfolio positions...');

      // Fetch all active positions
      const positions = await prisma.position.findMany({
        where: {
          quantity: {
            gt: 0,
          },
          source: {
            not: 'CLOSED',
          },
        },
        select: {
          symbol: true,
          assetType: true,
          broker: true,
        },
      });

      this.logger.debug(`Found ${positions.length} active positions`);

      // Get current monitoring list
      const currentList = await prisma.marketDataMonitoringList.findMany({
        where: {
          isActive: true,
        },
        select: {
          symbol: true,
          exchange: true,
          id: true,
        },
      });

      const currentSymbols = new Set(currentList.map((i) => `${i.symbol}|${i.exchange}`));

      let added = 0;
      let updated = 0;

      // Add or update positions in monitoring list
      for (const position of positions) {
        const key = `${position.symbol}|${position.broker || 'binance'}`;
        const exchange = position.broker || 'binance';

        const existing = await prisma.marketDataMonitoringList.findFirst({
          where: {
            symbol: position.symbol,
            exchange,
          },
        });

        if (!existing) {
          // Add new symbol
          await prisma.marketDataMonitoringList.create({
            data: {
              symbol: position.symbol,
              assetType: position.assetType,
              exchange,
              priority: this.calculatePriority(position.assetType),
              updateInterval: this.calculateUpdateInterval(position.assetType),
              source: this.detectBestSource(position.symbol),
              isActive: true,
            },
          });
          added++;
          this.logger.debug(`Added ${position.symbol} to monitoring list`);
        } else if (!existing.isActive) {
          // Reactivate
          await prisma.marketDataMonitoringList.update({
            where: { id: existing.id },
            data: { isActive: true },
          });
          updated++;
          this.logger.debug(`Reactivated ${position.symbol} in monitoring list`);
        }

        currentSymbols.delete(key);
      }

      // Deactivate symbols no longer in positions
      const removed = currentSymbols.size;
      for (const key of currentSymbols) {
        const [symbol, exchange] = key.split('|');
        await prisma.marketDataMonitoringList.updateMany({
          where: { symbol, exchange },
          data: { isActive: false },
        });
        this.logger.debug(`Deactivated ${symbol} from monitoring list`);
      }

      const total = await prisma.marketDataMonitoringList.count({
        where: { isActive: true },
      });

      this.logger.log(
        `Sync complete: added=${added}, updated=${updated}, removed=${removed}, total=${total}`
      );

      return { added, updated, removed, total };
    } catch (error) {
      this.logger.error('Error syncing monitoring list:', error instanceof Error ? error.message : String(error));
      return { added: 0, updated: 0, removed: 0, total: 0 };
    }
  }

  /**
   * Get active monitoring list grouped by priority
   */
  async getSymbolsByPriority(): Promise<{
    HIGH: string[];
    MEDIUM: string[];
    LOW: string[];
  }> {
    const items = await prisma.marketDataMonitoringList.findMany({
      where: {
        isActive: true,
      },
      orderBy: {
        priority: 'desc',
      },
    });

    const result = {
      HIGH: [] as string[],
      MEDIUM: [] as string[],
      LOW: [] as string[],
    };

    for (const item of items) {
      if (item.priority >= 80) {
        result.HIGH.push(item.symbol);
      } else if (item.priority >= 40) {
        result.MEDIUM.push(item.symbol);
      } else {
        result.LOW.push(item.symbol);
      }
    }

    return result;
  }

  /**
   * Get active monitoring list with optional filters
   */
  async getActiveMonitoringList(filters?: {
    assetType?: string;
    isActive?: boolean;
  }): Promise<MonitoringListItem[]> {
    const where: any = {};

    if (filters?.assetType) {
      where.assetType = filters.assetType;
    }

    if (filters?.isActive !== undefined) {
      where.isActive = filters.isActive;
    } else {
      where.isActive = true;
    }

    const items = await prisma.marketDataMonitoringList.findMany({
      where,
      orderBy: [
        { priority: 'desc' },
        { symbol: 'asc' },
      ],
    });

    return items.map((item) => ({
      id: item.id,
      symbol: item.symbol,
      assetType: item.assetType,
      exchange: item.exchange,
      priority: item.priority,
      updateInterval: item.updateInterval,
      source: item.source,
      metadata: item.metadata as Record<string, any>,
      isActive: item.isActive,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      lastFetchedAt: item.lastFetchedAt,
    }));
  }

  /**
   * Add a symbol to the monitoring list manually
   */
  async addSymbol(dto: CreateMonitoringItemDto): Promise<MonitoringListItem> {
    const item = await prisma.marketDataMonitoringList.create({
      data: {
        symbol: dto.symbol,
        assetType: dto.assetType,
        exchange: dto.exchange,
        priority: dto.priority ?? this.calculatePriority(dto.assetType),
        updateInterval: dto.updateInterval ?? this.calculateUpdateInterval(dto.assetType),
        source: dto.source,
        metadata: dto.metadata,
        isActive: true,
      },
    });

    this.logger.log(`Added ${dto.symbol} to monitoring list`);

    return {
      id: item.id,
      symbol: item.symbol,
      assetType: item.assetType,
      exchange: item.exchange,
      priority: item.priority,
      updateInterval: item.updateInterval,
      source: item.source,
      metadata: item.metadata as Record<string, any>,
      isActive: item.isActive,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      lastFetchedAt: item.lastFetchedAt,
    };
  }

  /**
   * Remove a symbol from the monitoring list
   */
  async removeSymbol(symbol: string, exchange: string): Promise<void> {
    await prisma.marketDataMonitoringList.deleteMany({
      where: {
        symbol,
        exchange,
      },
    });

    this.logger.log(`Removed ${symbol} from monitoring list`);
  }

  /**
   * Update a monitoring list item
   */
  async updateSymbol(
    symbol: string,
    exchange: string,
    updates: Partial<CreateMonitoringItemDto & { isActive?: boolean }>
  ): Promise<MonitoringListItem> {
    const item = await prisma.marketDataMonitoringList.updateMany({
      where: {
        AND: [
          { symbol },
          { exchange },
        ],
      },
      data: updates,
    });

    const updated = await prisma.marketDataMonitoringList.findFirst({
      where: { symbol, exchange },
    });

    this.logger.log(`Updated ${symbol} in monitoring list`);

    return {
      id: updated!.id,
      symbol: updated!.symbol,
      assetType: updated!.assetType,
      exchange: updated!.exchange,
      priority: updated!.priority,
      updateInterval: updated!.updateInterval,
      source: updated!.source,
      metadata: updated!.metadata as Record<string, any>,
      isActive: updated!.isActive,
      createdAt: updated!.createdAt,
      updatedAt: updated!.updatedAt,
      lastFetchedAt: updated!.lastFetchedAt,
    };
  }

  /**
   * Normalize symbol (handle Earn products)
   */
  normalizeSymbol(symbol: string, assetType: string): string {
    if (assetType !== 'CRYPTO') return symbol;

    // Handle Binance Earn product prefixes
    const earnPrefixes = ['LD', 'ST', 'WST', 'BLDT'];
    for (const prefix of earnPrefixes) {
      if (symbol.startsWith(prefix)) {
        const underlying = symbol.substring(prefix.length);
        this.logger.debug(`Normalized Earn product: ${symbol} -> ${underlying}`);
        return underlying;
      }
    }

    return symbol;
  }

  /**
   * Check if a symbol is a stablecoin
   */
  isStablecoin(asset: string): boolean {
    const stablecoins = ['USDT', 'USDC', 'BUSD', 'DAI', 'TUSD', 'USDD', 'FDUSD'];
    return stablecoins.includes(asset);
  }

  /**
   * Calculate priority based on asset type
   */
  private calculatePriority(assetType: string): number {
    const priorities: Record<string, number> = {
      CRYPTO: 100,
      FUTURE: 90,
      MARGIN: 80,
      STOCK: 50,
      ETF: 40,
      FOREX: 30,
      OPTION: 20,
    };
    return priorities[assetType] || 10;
  }

  /**
   * Calculate update interval based on asset type
   */
  private calculateUpdateInterval(assetType: string): number {
    const intervals: Record<string, number> = {
      CRYPTO: 5, // seconds
      FUTURE: 5,
      MARGIN: 5,
      STOCK: 15,
      ETF: 15,
      FOREX: 60,
      OPTION: 15,
    };
    return intervals[assetType] || 60;
  }

  /**
   * Detect the best data source for a symbol
   */
  private detectBestSource(symbol: string): string {
    if (symbol.endsWith('USDT') || symbol.endsWith('BUSD') || symbol.endsWith('BNB')) {
      return 'binance';
    }
    return 'yahoo_finance';
  }
}

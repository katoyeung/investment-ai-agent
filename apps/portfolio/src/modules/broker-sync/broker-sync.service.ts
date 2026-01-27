import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from '@investment-ai/database';
import { BinanceAdapter } from './adapters/binance.adapter';
import { IBKRAdapter } from './adapters/ibkr.adapter';
import { BrokerAdapter, SyncResult } from './interfaces/broker-adapter.interface';

@Injectable()
export class BrokerSyncService {
  private readonly logger = new Logger(BrokerSyncService.name);
  private readonly adapters: Map<string, BrokerAdapter> = new Map();

  constructor(
    private readonly prisma: PrismaService,
    private readonly binanceAdapter: BinanceAdapter,
    private readonly ibkrAdapter: IBKRAdapter,
    private readonly httpService: HttpService,
  ) {
    this.adapters.set('binance', binanceAdapter);
    this.adapters.set('ibkr', ibkrAdapter);
  }

  private async fetchCurrentPrices(symbols: string[]): Promise<Map<string, number>> {
    const priceMap = new Map<string, number>();
    const MARKET_DATA_API = process.env.MARKET_DATA_API_URL || 'http://localhost:3008/api';

    try {
      const response = await firstValueFrom(
        this.httpService.get(`${MARKET_DATA_API}/market-data/quotes?symbols=${symbols.join(',')}`)
      );

      if (response.data && Array.isArray(response.data)) {
        response.data.forEach((quote: any) => {
          if (quote.price) {
            priceMap.set(quote.symbol, quote.price);
          }
        });
      }

      this.logger.log(`Fetched ${priceMap.size} current prices from market data`);
    } catch (error) {
      this.logger.warn(`Failed to fetch current prices: ${error instanceof Error ? error.message : String(error)}`);
    }

    return priceMap;
  }

  async syncPortfolio(portfolioId: string, userId: string): Promise<SyncResult> {
    const startTime = Date.now();
    const errors: string[] = [];
    let added = 0;
    let updated = 0;
    let removed = 0;

    // Get portfolio sync configuration
    const syncConfig = await this.prisma.portfolioSync.findUnique({
      where: { portfolioId },
      include: {
        portfolio: true,
      },
    });

    if (!syncConfig) {
      throw new NotFoundException('Portfolio sync configuration not found');
    }

    // Verify user owns the portfolio
    if (syncConfig.portfolio.ownerId !== userId) {
      throw new Error('Only portfolio owner can trigger sync');
    }

    // Get broker credentials
    const credentials = await this.prisma.brokerCredential.findUnique({
      where: { id: syncConfig.brokerCredentialId },
      include: { broker: true },
    });

    if (!credentials) {
      throw new NotFoundException('Broker credentials not found');
    }

    const adapter = this.adapters.get(credentials.broker.name);
    if (!adapter) {
      throw new Error(`No adapter found for broker: ${credentials.broker.name}`);
    }

    this.logger.log(`Starting sync for portfolio ${portfolioId} from ${credentials.broker.name}`);

    try {
      // Fetch positions from broker
      const brokerPositions = await adapter.fetchPositions(credentials);

      // Fetch current prices from market data for avgCost calculation
      const symbols = brokerPositions.map(p => p.symbol);
      const currentPrices = await this.fetchCurrentPrices(symbols);

      // Get existing synced positions
      const existingPositions = await this.prisma.position.findMany({
        where: {
          portfolioId,
          source: 'BROKER_SYNC',
          broker: credentials.broker.name,
        },
      });

      const existingSymbols = new Map<string, typeof existingPositions[0]>(
        existingPositions.map((p) => [p.symbol, p])
      );

      // Track which symbols were found in this sync
      const foundSymbols = new Set<string>();

      // Process each broker position
      for (const brokerPos of brokerPositions) {
        foundSymbols.add(brokerPos.symbol);

        const existing = existingSymbols.get(brokerPos.symbol);
        const currentPrice = currentPrices.get(brokerPos.symbol) || brokerPos.currentPrice;

        if (existing) {
          // Update existing position
          // If avgCost is 0 (first sync or wasn't set), use currentPrice as avgCost
          const effectiveAvgCost = existing.avgCost === 0
            ? (brokerPos.avgCost || currentPrice || 0)
            : existing.avgCost;

          await this.prisma.position.update({
            where: { id: existing.id! },
            data: {
              quantity: brokerPos.quantity,
              avgCost: existing.avgCost === 0 ? effectiveAvgCost : existing.avgCost,
              currentPrice: currentPrice,
              marketValue: brokerPos.quantity * (currentPrice || brokerPos.avgCost),
              unrealizedPnl: currentPrice
                ? (currentPrice - effectiveAvgCost) * brokerPos.quantity
                : 0,
              lastSyncedAt: new Date(),
            },
          });
          updated++;
        } else {
          // Create new position
          // If avgCost is 0, use currentPrice as avgCost so P&L starts at 0
          const effectiveAvgCost = brokerPos.avgCost || currentPrice || 0;

          await this.prisma.position.create({
            data: {
              portfolioId,
              userId,
              credentialId: credentials.id,
              broker: credentials.broker.name,
              assetType: brokerPos.assetType,
              symbol: brokerPos.symbol,
              quantity: brokerPos.quantity,
              avgCost: effectiveAvgCost,
              currentPrice: currentPrice,
              currency: brokerPos.currency,
              marketValue: brokerPos.quantity * (currentPrice || effectiveAvgCost),
              unrealizedPnl: currentPrice
                ? (currentPrice - effectiveAvgCost) * brokerPos.quantity
                : 0,
              source: 'BROKER_SYNC',
              lastSyncedAt: new Date(),
            },
          });
          added++;
        }
      }

      // Handle positions that no longer exist at broker (mark as closed)
      for (const [symbol, position] of existingSymbols.entries()) {
        if (!foundSymbols.has(symbol)) {
          await this.prisma.position.update({
            where: { id: position.id! },
            data: {
              quantity: 0, // Mark as closed
              source: 'MANUAL', // Convert to manual so it won't be touched by future syncs
            },
          });
          removed++;
        }
      }

      // Update last sync time
      await this.prisma.portfolioSync.update({
        where: { portfolioId },
        data: { lastSyncAt: new Date() },
      });

      const duration = Date.now() - startTime;
      this.logger.log(`Sync completed: ${added} added, ${updated} updated, ${removed} removed`);

      return {
        broker: credentials.broker.name,
        status: 'success',
        added,
        updated,
        removed,
        errors,
        duration,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger.error(`Sync failed: ${error}`);
      
      return {
        broker: credentials.broker.name,
        status: 'failed',
        added,
        updated,
        removed,
        errors: [error instanceof Error ? error.message : String(error)],
        duration,
      };
    }
  }

  getAvailableBrokers(): string[] {
    return Array.from(this.adapters.keys());
  }
}

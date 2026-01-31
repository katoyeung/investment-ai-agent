import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from '@investment-ai/database';
import { BinanceAdapter } from './adapters/binance.adapter';
import { IBKRAdapter } from './adapters/ibkr.adapter';
import { FutuAdapter } from './adapters/futu.adapter';
import { BrokerAdapter, SyncResult } from './interfaces/broker-adapter.interface';

@Injectable()
export class BrokerSyncService {
  private readonly logger = new Logger(BrokerSyncService.name);
  private readonly adapters: Map<string, BrokerAdapter> = new Map();

  constructor(
    private readonly prisma: PrismaService,
    private readonly binanceAdapter: BinanceAdapter,
    private readonly ibkrAdapter: IBKRAdapter,
    private readonly futuAdapter: FutuAdapter,
    private readonly httpService: HttpService,
  ) {
    this.adapters.set('binance', binanceAdapter);
    this.adapters.set('ibkr', ibkrAdapter);
    this.adapters.set('futu', futuAdapter);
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

    // Normalize broker name to lowercase for adapter lookup
    const brokerNameLower = credentials.broker.name.toLowerCase();
    const adapter = this.adapters.get(brokerNameLower);
    if (!adapter) {
      throw new Error(`No adapter found for broker: ${credentials.broker.name}`);
    }

    this.logger.log(`Starting sync for portfolio ${portfolioId} from ${credentials.broker.name}`);

    try {
      // Fetch positions from broker
      const brokerPositions = await adapter.fetchPositions(credentials);

      // Deduplicate positions by symbol within the same sync batch
      // Use a Map to keep only the last occurrence of each symbol
      const uniquePositions = new Map<string, typeof brokerPositions[0]>();
      for (const pos of brokerPositions) {
        uniquePositions.set(pos.symbol, pos);
      }
      const deduplicatedPositions = Array.from(uniquePositions.values());

      if (brokerPositions.length !== deduplicatedPositions.length) {
        this.logger.warn(
          `Deduplicated ${brokerPositions.length - deduplicatedPositions.length} duplicate positions from ${credentials.broker.name}`
        );
      }

      // Fetch current prices from market data for avgCost calculation
      const symbols = deduplicatedPositions.map(p => p.symbol);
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
      for (const brokerPos of deduplicatedPositions) {
        foundSymbols.add(brokerPos.symbol);

        const existing = existingSymbols.get(brokerPos.symbol);
        const currentPrice = currentPrices.get(brokerPos.symbol) || brokerPos.currentPrice;

        // DEBUG: Log todayPlVal for FUTU positions
        if (credentials.broker.name === 'FUTU') {
          this.logger.log(
            `🔍 [DEBUG] ${brokerPos.symbol}: todayPlVal=${brokerPos.todayPlVal}, ` +
            `todayBuyQty=${brokerPos.todayBuyQty}, todaySellQty=${brokerPos.todaySellQty}, ` +
            `typeof todayPlVal=${typeof brokerPos.todayPlVal}`
          );
        }

        if (existing) {
          // Update existing position
          // If avgCost is 0 (first sync or wasn't set), use currentPrice as avgCost
          const effectiveAvgCost = existing.avgCost === 0
            ? (brokerPos.avgCost || currentPrice || 0)
            : existing.avgCost;

          // Build update data object
          const updateData: any = {
            name: brokerPos.name,
            quantity: brokerPos.quantity,
            avgCost: existing.avgCost === 0 ? effectiveAvgCost : existing.avgCost,
            currentPrice: currentPrice,
            marketValue: brokerPos.quantity * (currentPrice || brokerPos.avgCost),
            unrealizedPnl: currentPrice
              ? (currentPrice - effectiveAvgCost) * brokerPos.quantity
              : 0,
            lastSyncedAt: new Date(),
          };

          // CRITICAL: Preserve previous day data from snapshot!
          // Only update if explicitly provided by broker (which is rare)
          // The snapshot service sets these fields, and we must NOT overwrite them
          if (existing.previousClosePrice) {
            updateData.previousClosePrice = existing.previousClosePrice;
          }
          if (existing.previousDayUnrealizedPnl !== null) {
            updateData.previousDayUnrealizedPnl = existing.previousDayUnrealizedPnl;
          }
          if (existing.previousDayMarketValue) {
            updateData.previousDayMarketValue = existing.previousDayMarketValue;
          }

          // Today's P&L fields (for brokers that provide them, like FUTU)
          if (brokerPos.todayPlVal !== undefined) {
            updateData.todayPlVal = brokerPos.todayPlVal;
            this.logger.log(`✅ [UPDATE] ${brokerPos.symbol}: Will store todayPlVal=${brokerPos.todayPlVal}`);
          } else {
            this.logger.warn(`⚠️  [UPDATE] ${brokerPos.symbol}: todayPlVal is undefined, NOT storing`);
          }
          if (brokerPos.todayBuyQty !== undefined) updateData.todayBuyQty = brokerPos.todayBuyQty;
          if (brokerPos.todayBuyVal !== undefined) updateData.todayBuyVal = brokerPos.todayBuyVal;
          if (brokerPos.todaySellQty !== undefined) updateData.todaySellQty = brokerPos.todaySellQty;
          if (brokerPos.todaySellVal !== undefined) updateData.todaySellVal = brokerPos.todaySellVal;
          if (brokerPos.todayTrdVal !== undefined) updateData.todayTrdVal = brokerPos.todayTrdVal;

          await this.prisma.position.update({
            where: { id: existing.id! },
            data: updateData,
          });
          updated++;
        } else {
          // Create new position
          // If avgCost is 0, use currentPrice as avgCost so P&L starts at 0
          const effectiveAvgCost = brokerPos.avgCost || currentPrice || 0;

          // Build create data object
          const createData: any = {
            portfolioId,
            userId,
            credentialId: credentials.id,
            broker: credentials.broker.name,
            assetType: brokerPos.assetType,
            symbol: brokerPos.symbol,
            name: brokerPos.name,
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
          };

          // Today's P&L fields (for brokers that provide them, like FUTU)
          if (brokerPos.todayPlVal !== undefined) {
            createData.todayPlVal = brokerPos.todayPlVal;
            this.logger.log(`✅ [CREATE] ${brokerPos.symbol}: Will store todayPlVal=${brokerPos.todayPlVal}`);
          } else {
            this.logger.warn(`⚠️  [CREATE] ${brokerPos.symbol}: todayPlVal is undefined, NOT storing`);
          }
          if (brokerPos.todayBuyQty !== undefined) createData.todayBuyQty = brokerPos.todayBuyQty;
          if (brokerPos.todayBuyVal !== undefined) createData.todayBuyVal = brokerPos.todayBuyVal;
          if (brokerPos.todaySellQty !== undefined) createData.todaySellQty = brokerPos.todaySellQty;
          if (brokerPos.todaySellVal !== undefined) createData.todaySellVal = brokerPos.todaySellVal;
          if (brokerPos.todayTrdVal !== undefined) createData.todayTrdVal = brokerPos.todayTrdVal;
          if (brokerPos.previousClosePrice !== undefined) createData.previousClosePrice = brokerPos.previousClosePrice;

          await this.prisma.position.create({
            data: createData,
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

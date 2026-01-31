import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InstrumentsService } from '../instrument/instrument.service';
import {
  Screener,
  CreateScreenerDto,
  UpdateScreenerDto,
  ScreenerFilter,
  ScreenerPreset,
  SCREENER_PRESETS,
  ScreenerResult,
} from './screener.interface';

@Injectable()
export class ScreenersService {
  private readonly logger = new Logger(ScreenersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly instrumentsService: InstrumentsService,
  ) {}

  async findByUserId(userId: string): Promise<Screener[]> {
    const screeners = await this.prisma.screener.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return screeners.map((s) => ({
      id: s.id,
      userId: s.userId,
      name: s.name,
      preset: s.preset as ScreenerPreset,
      filters: s.filters as ScreenerFilter,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));
  }

  async findOne(id: string, userId: string): Promise<Screener> {
    const screener = await this.prisma.screener.findUnique({
      where: { id },
    });

    if (!screener) {
      throw new NotFoundException(`Screener with ID ${id} not found`);
    }
    if (screener.userId !== userId) {
      throw new NotFoundException(`Screener with ID ${id} not found`);
    }

    return {
      id: screener.id,
      userId: screener.userId,
      name: screener.name,
      preset: screener.preset as ScreenerPreset,
      filters: screener.filters as ScreenerFilter,
      createdAt: screener.createdAt,
      updatedAt: screener.updatedAt,
    };
  }

  async create(userId: string, dto: CreateScreenerDto): Promise<Screener> {
    const screener = await this.prisma.screener.create({
      data: {
        userId,
        name: dto.name,
        preset: dto.preset || ScreenerPreset.CUSTOM,
        filters: dto.filters as any,
      },
    });

    return this.findOne(screener.id, userId);
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateScreenerDto,
  ): Promise<Screener> {
    const screener = await this.prisma.screener.findUnique({
      where: { id },
    });

    if (!screener) {
      throw new NotFoundException(`Screener with ID ${id} not found`);
    }
    if (screener.userId !== userId) {
      throw new NotFoundException(`Screener with ID ${id} not found`);
    }

    const updateData: any = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.preset !== undefined) updateData.preset = dto.preset;
    if (dto.filters !== undefined) updateData.filters = dto.filters as any;

    await this.prisma.screener.update({
      where: { id },
      data: updateData,
    });

    return this.findOne(id, userId);
  }

  async remove(id: string, userId: string): Promise<void> {
    const screener = await this.prisma.screener.findUnique({
      where: { id },
    });

    if (!screener) {
      throw new NotFoundException(`Screener with ID ${id} not found`);
    }
    if (screener.userId !== userId) {
      throw new NotFoundException(`Screener with ID ${id} not found`);
    }

    await this.prisma.screener.delete({
      where: { id },
    });
  }

  async execute(id: string, userId: string): Promise<ScreenerResult> {
    const screener = await this.findOne(id, userId);
    return await this.runFilters(screener.filters);
  }

  async runFilters(filters: ScreenerFilter): Promise<ScreenerResult> {
    const where = this.buildWhereClause(filters);

    const instruments = await this.prisma.instrument.findMany({
      where,
      take: 5000, // Increased limit to show more results
    });

    // Check if prices need to be updated (stale data check)
    const staleThreshold = 15 * 60 * 1000; // 15 minutes in ms
    const now = Date.now();
    const symbolsNeedingUpdate: string[] = [];

    // Map instruments to result format and check for stale prices
    const mappedInstruments = instruments.map(instrument => {
      const metadata = instrument.metadata as any || {};
      const lastUpdate = metadata.lastPriceUpdate ? new Date(metadata.lastPriceUpdate).getTime() : 0;
      const isStale = lastUpdate && (now - lastUpdate) > staleThreshold ? true : undefined;
      const hasNoPrice = !metadata.currentPrice;

      // Update if stale OR has no price data at all
      if ((isStale && metadata.currentPrice) || hasNoPrice) {
        symbolsNeedingUpdate.push(instrument.symbol);
      }

      return {
        id: String(instrument.id),
        symbol: instrument.symbol,
        name: instrument.name,
        type: instrument.type,
        exchange: instrument.exchange,
        marketCap: instrument.marketCap ? Number(instrument.marketCap) : undefined,
        sector: instrument.sector ?? undefined,
        industry: instrument.industry ?? undefined,
        // Price fields from metadata
        currentPrice: metadata.currentPrice,
        priceChangePercent: metadata.priceChangePercent24h,
        priceChange24h: metadata.priceChange24h,
        volume24h: metadata.volume24h,
        bidPrice: metadata.bid,
        askPrice: metadata.ask,
        lastUpdate: metadata.lastPriceUpdate ? new Date(metadata.lastPriceUpdate) : undefined,
        isStale,
      };
    });

    // Trigger background price update if there are stale symbols
    if (symbolsNeedingUpdate.length > 0) {
      this.logger.log(`Found ${symbolsNeedingUpdate.length} instruments needing price update (stale or missing prices). Triggering background update...`);
      this.updatePricesInBackground(symbolsNeedingUpdate).catch(err => {
        this.logger.error('Background price update failed:', err.message);
      });
    }

    return {
      screenerId: 'adhoc',
      instruments: mappedInstruments,
      total: instruments.length,
      timestamp: new Date(),
    };
  }

  /**
   * Background price update for stale instruments
   * Runs asynchronously without blocking the response
   */
  private async updatePricesInBackground(symbols: string[]): Promise<void> {
    const MARKET_DATA_API = process.env.MARKET_DATA_API_URL || 'http://localhost:3002';

    try {
      // Process in batches of 100
      const BATCH_SIZE = 100;
      const batches = [];

      for (let i = 0; i < symbols.length; i += BATCH_SIZE) {
        batches.push(symbols.slice(i, i + BATCH_SIZE));
      }

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        this.logger.debug(`Updating batch ${i + 1}/${batches.length} (${batch.length} symbols)...`);

        const response = await fetch(`${MARKET_DATA_API}/api/market-data/v1/quotes?symbols=${batch.join(',')}`);

        if (!response.ok) {
          this.logger.error(`Failed to fetch batch ${i + 1}: ${response.statusText}`);
          continue;
        }

        const data = await response.json() as { data: any[] };
        const quotes = data.data || [];

        // Update each instrument's metadata with fresh prices
        for (const quote of quotes) {
          try {
            await this.prisma.instrument.updateMany({
              where: { symbol: quote.symbol },
              data: {
                metadata: {
                  currentPrice: quote.price,
                  priceChange24h: quote.change24h,
                  priceChangePercent24h: quote.changePercent24h,
                  volume24h: quote.volume24h,
                  lastPriceUpdate: quote.timestamp,
                  bid: quote.bid,
                  ask: quote.ask,
                },
              },
            });
          } catch (error) {
            this.logger.debug(`Failed to update ${quote.symbol}:`, error instanceof Error ? error.message : String(error));
          }
        }

        this.logger.debug(`Batch ${i + 1} complete: ${quotes.length} updated`);

        // Rate limiting between batches
        if (i < batches.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

      this.logger.log(`Background price update complete: updated ${symbols.length} symbols`);
    } catch (error) {
      this.logger.error('Background price update failed:', error);
    }
  }

  getPresets(): typeof SCREENER_PRESETS {
    return SCREENER_PRESETS;
  }

  private buildWhereClause(filters: ScreenerFilter): any {
    const where: any = {
      isActive: true,
    };

    const AND: any[] = [];

    // Note: currentPrice and priceChangePercent are not stored in the database
    // These filters are disabled until a proper price data system is implemented
    if (filters.price) {
      // Skip price filtering - no currentPrice field in database
    }

    if (filters.marketCap) {
      if (filters.marketCap.gt !== undefined) {
        AND.push({ marketCap: { gt: BigInt(filters.marketCap.gt) } });
      }
      if (filters.marketCap.lt !== undefined) {
        AND.push({ marketCap: { lt: BigInt(filters.marketCap.lt) } });
      }
    }

    // Note: priceChangePercent filtering disabled - no such field in database
    // RSI filter - since we don't store RSI or priceChangePercent, this is disabled
    if (filters.rsi) {
      // RSI filtering disabled - requires separate indicators table
    }

    if (filters.sector && filters.sector.length > 0) {
      AND.push({ sector: { in: filters.sector } });
    }

    if (filters.industry && filters.industry.length > 0) {
      AND.push({ industry: { in: filters.industry } });
    }

    if (filters.exchange && filters.exchange.length > 0) {
      AND.push({ exchange: { in: filters.exchange } });
    }

    if (filters.type && filters.type.length > 0) {
      AND.push({ type: { in: filters.type } });
    }

    if (AND.length > 0) {
      where.AND = AND;
    }

    return where;
  }
}

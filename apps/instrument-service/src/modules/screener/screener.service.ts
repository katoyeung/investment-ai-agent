import { Injectable, NotFoundException } from '@nestjs/common';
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
      take: 500,
    });

    return {
      screenerId: 'adhoc',
      instruments: instruments.map((i) => ({
        id: String(i.id),
        symbol: i.symbol,
        name: i.name,
        type: i.type,
        exchange: i.exchange,
        marketCap: i.marketCap ? Number(i.marketCap) : undefined,
        sector: i.sector ?? undefined,
        industry: i.industry ?? undefined,
      })),
      total: instruments.length,
      timestamp: new Date(),
    };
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

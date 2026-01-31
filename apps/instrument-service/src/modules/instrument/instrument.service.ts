import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  Instrument,
  CreateInstrumentDto,
  UpdateInstrumentDto,
  QueryInstrumentsDto,
  InstrumentType,
} from './instrument.interface';

@Injectable()
export class InstrumentsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryInstrumentsDto): Promise<{
    data: Instrument[];
    total: number;
    page: number;
    limit: number;
  }> {
    const {
      type,
      exchange,
      sector,
      search,
      isActive,
      page = 1,
      limit = 50,
      sortBy = 'symbol',
      sortOrder = 'asc',
    } = query;

    const where: any = {};

    if (type) {
      where.type = type;
    }
    if (exchange) {
      where.exchange = exchange;
    }
    if (sector) {
      where.sector = sector;
    }
    if (isActive !== undefined) {
      where.isActive = isActive;
    }
    if (search) {
      where.OR = [
        { symbol: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ];
    }

    const total = await this.prisma.instrument.count({ where });

    const orderBy: any = {};
    orderBy[sortBy] = sortOrder;

    const data = await this.prisma.instrument.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy,
    });

    return {
      data: data.map(this.mapToInstrument),
      total,
      page,
      limit,
    };
  }

  async findOne(id: number): Promise<Instrument> {
    const instrument = await this.prisma.instrument.findUnique({
      where: { id },
    });

    if (!instrument) {
      throw new NotFoundException(`Instrument with ID ${id} not found`);
    }

    return this.mapToInstrument(instrument);
  }

  async findBySymbolAndExchange(
    symbol: string,
    exchange: string,
  ): Promise<Instrument | null> {
    const instrument = await this.prisma.instrument.findFirst({
      where: {
        symbol: symbol.toUpperCase(),
        exchange: exchange.toUpperCase(),
      },
    });

    return instrument ? this.mapToInstrument(instrument) : null;
  }

  async search(query: string): Promise<Instrument[]> {
    // Use raw query to avoid schema mismatch issues
    const instruments = await this.prisma.$queryRaw<
      Array<{
        id: number;
        symbol: string;
        name: string | null;
        type: string;
        exchange: string;
        sector: string | null;
        industry: string | null;
        marketCap: bigint;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
      }>
    >`
      SELECT id, symbol, name, type, exchange, sector, industry,
             market_cap as "marketCap", is_active as "isActive",
             created_at as "createdAt", updated_at as "updatedAt"
      FROM instruments
      WHERE is_active = true
        AND (symbol ILIKE ${'%' + query + '%'} OR name ILIKE ${'%' + query + '%'})
      LIMIT 20
    `;

    return instruments.map((i) => this.mapToInstrument({
      ...i,
      marketCap: i.marketCap ? Number(i.marketCap) : null,
    }));
  }

  async create(dto: CreateInstrumentDto): Promise<Instrument> {
    const instrument = await this.prisma.instrument.create({
      data: {
        ...dto,
        marketCap: dto.marketCap ? BigInt(dto.marketCap) : null,
      },
    });

    return this.mapToInstrument(instrument);
  }

  async update(id: string, dto: UpdateInstrumentDto): Promise<Instrument> {
    const instrument = await this.prisma.instrument.update({
      where: { id: Number(id) },
      data: {
        ...dto,
        marketCap: dto.marketCap !== undefined ? BigInt(dto.marketCap) : undefined,
      },
    });

    return this.mapToInstrument(instrument);
  }

  async remove(id: number): Promise<void> {
    await this.prisma.instrument.delete({
      where: { id },
    });
  }

  async getSectorStats(): Promise<{ total: number; withSector: number }> {
    const total = await this.prisma.instrument.count({
      where: { type: 'STOCK' }
    });

    const withSector = await this.prisma.instrument.count({
      where: {
        type: 'STOCK',
        sector: { not: null }
      }
    });

    return { total, withSector };
  }

  async fetchSectors(): Promise<{ message: string; started: boolean }> {
    // Check if there are any active providers
    const providers = await this.prisma.dataSourceProvider.findMany({
      where: {
        isActive: true,
        name: { in: ['finnhub', 'fmp', 'polygon'] },
      }
    });

    // Filter providers that have API keys
    const providersWithKeys = providers.filter(p => {
      const authConfig = p.authConfig as any;
      return authConfig?.apiKey;
    });

    if (providersWithKeys.length === 0) {
      throw new Error('No active data providers with API keys found. Please add at least one provider (Finnhub, FMP, or Polygon) in Settings > Data Sources.');
    }

    // This will be executed in the background
    // We'll use the smart seeder that uses ALL providers concurrently
    const { exec } = require('child_process');

    // Start the fetch process in background
    const scriptPath = `${process.cwd()}/../sector-data-seeder.js`;
    exec(`node ${scriptPath}`, {
      cwd: process.cwd().replace('/apps/instrument-service', ''),
      detached: true,
      stdio: 'ignore',
    });

    // Calculate estimated time based on providers
    const hasFinnhub = providersWithKeys.some(p => p.name === 'finnhub');
    const estimatedMinutes = hasFinnhub ? '~5-10' : '~30-60';

    return {
      message: `Sector data fetching started in background using ${providersWithKeys.length} provider(s). Estimated time: ${estimatedMinutes} minutes.`,
      started: true,
    };
  }

  private mapToInstrument(data: any): Instrument {
    return {
      id: data.id,
      symbol: data.symbol,
      name: data.name || '',
      type: data.type as InstrumentType,
      exchange: data.exchange,
      baseCurrency: data.baseCurrency ?? undefined,
      quoteCurrency: data.quoteCurrency ?? undefined,
      sector: data.sector ?? undefined,
      industry: data.industry ?? undefined,
      marketCap: data.marketCap ? Number(data.marketCap) : undefined,
      active: data.isActive,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  }
}

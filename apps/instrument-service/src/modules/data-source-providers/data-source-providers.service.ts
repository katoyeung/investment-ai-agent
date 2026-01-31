import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateDataSourceProviderDto {
  name: string;
  displayName: string;
  type: string;
  apiKey?: string;
  apiSecret?: string;
  endpoint?: string;
  isActive?: boolean;
  rateLimitRpm?: number;
  metadata?: any;
}

export interface UpdateDataSourceProviderDto {
  displayName?: string;
  type?: string;
  apiKey?: string;
  apiSecret?: string;
  endpoint?: string;
  isActive?: boolean;
  rateLimitRpm?: number;
  metadata?: any;
}

@Injectable()
export class DataSourceProvidersService {
  private readonly logger = new Logger(DataSourceProvidersService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const providers = await this.prisma.dataSourceProvider.findMany({
      orderBy: { createdAt: 'asc' },
    });

    // Hide API secrets from response (only show last 4 chars)
    return providers.map((provider) => {
      const authConfig = provider.authConfig as any;
      return {
        ...provider,
        authConfig: {
          ...authConfig,
          apiKey: authConfig.apiKey
            ? `••••${authConfig.apiKey.slice(-4)}`
            : null,
          apiSecret: authConfig.apiSecret
            ? `••••${authConfig.apiSecret.slice(-4)}`
            : null,
        },
      };
    });
  }

  async findOne(id: string) {
    const provider = await this.prisma.dataSourceProvider.findUnique({
      where: { id },
    });

    if (!provider) {
      throw new NotFoundException(`Data source provider with ID ${id} not found`);
    }

    return provider;
  }

  async findByName(name: string) {
    const provider = await this.prisma.dataSourceProvider.findUnique({
      where: { name },
    });

    if (!provider) {
      return null;
    }

    return provider;
  }

  async create(createDto: CreateDataSourceProviderDto) {
    const authConfig: any = {};
    if (createDto.apiKey) authConfig.apiKey = createDto.apiKey;
    if (createDto.apiSecret) authConfig.apiSecret = createDto.apiSecret;
    if (createDto.endpoint) authConfig.endpoint = createDto.endpoint;

    const provider = await this.prisma.dataSourceProvider.create({
      data: {
        name: createDto.name,
        displayName: createDto.displayName,
        type: createDto.type,
        authConfig,
        isActive: createDto.isActive ?? true,
        rateLimitRpm: createDto.rateLimitRpm,
        metadata: createDto.metadata || {},
      },
    });

    this.logger.log(`Created data source provider: ${provider.name}`);

    return provider;
  }

  async update(id: string, updateDto: UpdateDataSourceProviderDto) {
    const existing = await this.findOne(id);

    // Merge auth config
    const authConfig = { ...(existing.authConfig as any) };
    if (updateDto.apiKey !== undefined) authConfig.apiKey = updateDto.apiKey;
    if (updateDto.apiSecret !== undefined) authConfig.apiSecret = updateDto.apiSecret;
    if (updateDto.endpoint !== undefined) authConfig.endpoint = updateDto.endpoint;

    const provider = await this.prisma.dataSourceProvider.update({
      where: { id },
      data: {
        ...(updateDto.displayName !== undefined && { displayName: updateDto.displayName }),
        ...(updateDto.type !== undefined && { type: updateDto.type }),
        authConfig,
        ...(updateDto.isActive !== undefined && { isActive: updateDto.isActive }),
        ...(updateDto.rateLimitRpm !== undefined && { rateLimitRpm: updateDto.rateLimitRpm }),
        ...(updateDto.metadata !== undefined && { metadata: updateDto.metadata }),
      },
    });

    this.logger.log(`Updated data source provider: ${provider.name}`);

    return provider;
  }

  async remove(id: string) {
    const provider = await this.findOne(id);

    await this.prisma.dataSourceProvider.delete({
      where: { id },
    });

    this.logger.log(`Deleted data source provider: ${provider.name}`);

    return { message: 'Provider deleted successfully' };
  }

  /**
   * Get API key for a provider (used by InstrumentSyncService)
   * Returns the raw API key, not masked
   */
  async getProviderConfig(name: string) {
    const provider = await this.findByName(name);

    if (!provider) {
      return null;
    }

    const authConfig = provider.authConfig as any;
    return {
      apiKey: authConfig.apiKey || null,
      apiSecret: authConfig.apiSecret || null,
      endpoint: authConfig.endpoint || null,
      isActive: provider.isActive,
    };
  }

  /**
   * Initialize default providers if they don't exist
   */
  async initializeDefaults() {
    const defaults = [
      {
        name: 'binance',
        displayName: 'Binance',
        type: 'crypto',
        isActive: true,
        metadata: { description: 'Crypto exchange (USDT pairs)' },
      },
      {
        name: 'polygon',
        displayName: 'Polygon.io',
        type: 'stocks',
        isActive: false, // Requires API key
        metadata: { description: 'US Stocks data (requires API key)' },
      },
      {
        name: 'yahoo_finance',
        displayName: 'Yahoo Finance',
        type: 'stocks',
        isActive: true,
        metadata: { description: 'Free stocks and ETFs data' },
      },
      {
        name: 'forex',
        displayName: 'Forex',
        type: 'forex',
        isActive: true,
        metadata: { description: 'Major currency pairs' },
      },
    ];

    for (const defaultProvider of defaults) {
      const existing = await this.findByName(defaultProvider.name);
      if (!existing) {
        await this.prisma.dataSourceProvider.create({
          data: {
            ...defaultProvider,
            authConfig: {},
          },
        });
        this.logger.log(`Initialized default provider: ${defaultProvider.name}`);
      }
    }
  }
}

import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "@investment-ai/database";
import { DataSourceProvider } from "@investment-ai/database";

/**
 * Service for managing data source provider configuration from database
 * Provides centralized configuration for content connectors
 */
@Injectable()
export class DataSourceProviderService implements OnModuleInit {
  private readonly logger = new Logger(DataSourceProviderService.name);
  private configCache: Map<string, DataSourceProvider> = new Map();

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    // Load all active providers into cache on startup
    await this.refreshCache();
    this.logger.log(`Loaded ${this.configCache.size} active data source providers`);
  }

  /**
   * Get provider configuration by name
   */
  async getProvider(name: string): Promise<DataSourceProvider | null> {
    // Check cache first
    if (this.configCache.has(name)) {
      return this.configCache.get(name)!;
    }

    // Fetch from database
    const provider = await this.prisma.dataSourceProvider.findUnique({
      where: { name },
    });

    if (provider) {
      this.configCache.set(name, provider);
    }

    return provider;
  }

  /**
   * Get API key from provider's authConfig
   */
  async getApiKey(name: string): Promise<string | null> {
    const provider = await this.getProvider(name);

    if (!provider) {
      this.logger.warn(`Provider ${name} not found in database`);
      return null;
    }

    if (!provider.isActive) {
      this.logger.warn(`Provider ${name} is not active`);
      return null;
    }

    const authConfig = provider.authConfig as any;
    return authConfig?.apiKey || null;
  }

  /**
   * Get full authConfig for a provider
   */
  async getAuthConfig(name: string): Promise<any | null> {
    const provider = await this.getProvider(name);

    if (!provider || !provider.isActive) {
      return null;
    }

    return provider.authConfig;
  }

  /**
   * Check if provider is active
   */
  async isProviderActive(name: string): Promise<boolean> {
    const provider = await this.getProvider(name);
    return provider?.isActive ?? false;
  }

  /**
   * Get all active providers
   */
  async getActiveProviders(): Promise<DataSourceProvider[]> {
    return Array.from(this.configCache.values()).filter(p => p.isActive);
  }

  /**
   * Get providers by type
   */
  async getProvidersByType(type: string): Promise<DataSourceProvider[]> {
    return Array.from(this.configCache.values()).filter(p => p.type === type && p.isActive);
  }

  /**
   * Refresh cache from database
   */
  async refreshCache(): Promise<void> {
    const providers = await this.prisma.dataSourceProvider.findMany({
      where: { isActive: true },
    });

    this.configCache.clear();
    for (const provider of providers) {
      this.configCache.set(provider.name, provider);
    }

    this.logger.debug(`Refreshed cache with ${providers.length} providers`);
  }

  /**
   * Create or update a provider
   */
  async upsertProvider(data: {
    name: string;
    displayName: string;
    type: string;
    authConfig: any;
    isActive?: boolean;
    rateLimitRpm?: number;
    metadata?: any;
  }): Promise<DataSourceProvider> {
    const provider = await this.prisma.dataSourceProvider.upsert({
      where: { name: data.name },
      update: {
        displayName: data.displayName,
        type: data.type,
        authConfig: data.authConfig,
        isActive: data.isActive ?? true,
        rateLimitRpm: data.rateLimitRpm,
        metadata: data.metadata,
      },
      create: {
        name: data.name,
        displayName: data.displayName,
        type: data.type,
        authConfig: data.authConfig,
        isActive: data.isActive ?? true,
        rateLimitRpm: data.rateLimitRpm,
        metadata: data.metadata,
      },
    });

    // Refresh cache
    await this.refreshCache();

    this.logger.log(`Upserted provider: ${provider.name}`);
    return provider;
  }

  /**
   * Deactivate a provider
   */
  async deactivateProvider(name: string): Promise<void> {
    await this.prisma.dataSourceProvider.update({
      where: { name },
      data: { isActive: false },
    });

    this.configCache.delete(name);
    this.logger.log(`Deactivated provider: ${name}`);
  }

  /**
   * Activate a provider
   */
  async activateProvider(name: string): Promise<DataSourceProvider> {
    const provider = await this.prisma.dataSourceProvider.update({
      where: { name },
      data: { isActive: true },
    });

    await this.refreshCache();
    this.logger.log(`Activated provider: ${name}`);
    return provider;
  }
}

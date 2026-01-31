import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { InstrumentSyncProvider, SyncResult } from './interfaces/sync-provider.interface';
import { BinanceSyncProvider } from './providers/binance-sync.provider';
import { PolygonSyncProvider } from './providers/polygon-sync.provider';
import { ForexSyncProvider } from './providers/forex-sync.provider';
import { DataSourceProvidersService } from '../data-source-providers/data-source-providers.service';

@Injectable()
export class InstrumentSyncService {
  private readonly logger = new Logger(InstrumentSyncService.name);
  private readonly providers: Map<string, InstrumentSyncProvider> = new Map();

  constructor(
    private readonly prisma: PrismaService,
    private readonly binanceProvider: BinanceSyncProvider,
    private readonly polygonProvider: PolygonSyncProvider,
    private readonly forexProvider: ForexSyncProvider,
    private readonly dataSourceProvidersService: DataSourceProvidersService,
  ) {
    // Register all providers
    this.providers.set('binance', binanceProvider);
    this.providers.set('polygon', polygonProvider);
    this.providers.set('forex', forexProvider);
  }

  // @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async scheduledSync(): Promise<void> {
    this.logger.log('Starting scheduled daily sync...');
    await this.runSync({ providers: undefined, mode: 'price' });
  }

  async runSync(options: { providers?: string[]; mode?: 'price' | 'full' }): Promise<SyncResult[]> {
    const { providers: selectedProviders, mode = 'price' } = options;

    // Determine which providers to run
    const providersToRun = selectedProviders
      ? selectedProviders.filter((p) => this.providers.has(p)).map((p) => this.providers.get(p)!)
      : Array.from(this.providers.values());

    this.logger.log(
      `Running sync with ${providersToRun.length} providers, mode: ${mode}`,
    );

    const results: SyncResult[] = [];

    for (const provider of providersToRun) {
      const result = await this.syncProvider(provider, mode);
      results.push(result);
      await this.recordSyncHistory(result);
    }

    // Log summary
    const totalCreated = results.reduce((sum, r) => sum + r.created, 0);
    const totalUpdated = results.reduce((sum, r) => sum + r.updated, 0);
    const totalSkipped = results.reduce((sum, r) => sum + r.skipped, 0);

    this.logger.log(
      `Sync completed: ${totalCreated} created, ${totalUpdated} updated, ${totalSkipped} skipped`,
    );

    return results;
  }

  private async syncProvider(
    provider: InstrumentSyncProvider,
    mode: 'price' | 'full',
  ): Promise<SyncResult> {
    const startTime = Date.now();
    const errors: string[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let status: 'success' | 'partial' | 'failed' = 'success';

    try {
      this.logger.log(`Starting sync for provider: ${provider.name}`);

      // Load API key from database
      const providerConfig = await this.dataSourceProvidersService.getProviderConfig(provider.name);

      if (!providerConfig) {
        throw new Error(`Provider ${provider.name} not found in database. Please add it first.`);
      }

      if (!providerConfig.isActive) {
        this.logger.warn(`Provider ${provider.name} is not active. Skipping.`);
        return {
          provider: provider.name,
          status: 'failed',
          created: 0,
          updated: 0,
          skipped: 0,
          errors: ['Provider is not active'],
          duration: 0,
        };
      }

      // Update provider config with API key from database
      provider.setConfig(providerConfig);

      // Validate provider config
      if (!provider.validateConfig()) {
        throw new Error(`Provider ${provider.name} configuration is invalid (missing API key)`);
      }

      // Fetch instruments from provider
      const rawInstruments = await provider.fetchInstruments();
      this.logger.log(`Provider ${provider.name} returned ${rawInstruments.length} instruments`);

      // Transform and upsert each instrument
      for (const raw of rawInstruments) {
        try {
          const instrument = await provider.transform(raw);

          if (!instrument) {
            skipped++;
            continue;
          }

          const result = await this.upsertInstrument(instrument, mode);

          if (result === 'created') {
            created++;
          } else if (result === 'updated') {
            updated++;
          } else {
            skipped++;
          }
        } catch (error) {
          const message = `Error processing instrument: ${error instanceof Error ? error.message : String(error)}`;
          errors.push(message);
          this.logger.error(message);
        }
      }

      if (errors.length > 0 && created + updated === 0) {
        status = 'failed';
      } else if (errors.length > 0) {
        status = 'partial';
      }
    } catch (error) {
      status = 'failed';
      errors.push(error instanceof Error ? error.message : String(error));
      this.logger.error(`Provider ${provider.name} sync failed: ${error}`);
    }

    const duration = Date.now() - startTime;

    return {
      provider: provider.name,
      status,
      created,
      updated,
      skipped,
      errors,
      duration,
    };
  }

  private async upsertInstrument(
    instrument: any,
    mode: 'price' | 'full',
  ): Promise<'created' | 'updated' | 'skipped'> {
    // Check if instrument exists by symbol and exchange
    const existing = await this.prisma.instrument.findUnique({
      where: {
        symbol_exchange: {
          symbol: instrument.symbol,
          exchange: instrument.exchange,
        },
      },
    });

    if (!existing) {
      // Create new instrument
      await this.prisma.instrument.create({
        data: {
          symbol: instrument.symbol,
          name: instrument.name,
          type: instrument.type,
          exchange: instrument.exchange,
          baseCurrency: instrument.baseCurrency,
          quoteCurrency: instrument.quoteCurrency,
          sector: instrument.sector,
          industry: instrument.industry,
          marketCap: instrument.marketCap ? BigInt(instrument.marketCap) : null,
          isActive: instrument.active ?? true,
        },
      });
      return 'created';
    }

    // Full mode: update all fields
    await this.prisma.instrument.update({
      where: { id: existing.id },
      data: {
        name: instrument.name,
        type: instrument.type,
        sector: instrument.sector,
        industry: instrument.industry,
        marketCap: instrument.marketCap ? BigInt(instrument.marketCap) : null,
      },
    });
    return 'updated';
  }

  private async recordSyncHistory(result: SyncResult): Promise<void> {
    try {
      // We'll create a simple log entry - could add a sync_history table later
      this.logger.log(
        `Sync history: ${result.provider} - ${result.status} - ${result.created} created, ${result.updated} updated, ${result.skipped} skipped, ${result.duration}ms`,
      );
    } catch (error) {
      this.logger.error('Failed to record sync history:', error);
    }
  }

  getAvailableProviders(): string[] {
    return Array.from(this.providers.keys());
  }

  getLastSyncStatus(): { providers: string[]; lastSync: Date | null } {
    return {
      providers: this.getAvailableProviders(),
      lastSync: new Date(), // In production, this would come from the database
    };
  }

  async syncSpecificSymbols(symbols: string[], provider?: string): Promise<{
    added: any[];
    notFound: string[];
    updated: number;
  }> {
    const added: any[] = [];
    const notFound: string[] = [];
    let updated = 0;

    // Auto-detect provider if not specified
    const providerToUse = provider || this.detectProvider(symbols[0]);

    const syncProvider = this.providers.get(providerToUse);
    if (!syncProvider) {
      this.logger.warn(`Provider ${providerToUse} not found`);
      return { added, notFound: symbols, updated };
    }

    for (const symbol of symbols) {
      try {
        // Check if already exists
        const existing = await this.prisma.instrument.findFirst({
          where: { symbol },
        });

        if (existing) {
          added.push(existing);
          continue;
        }

        // Fetch from provider
        const rawInstruments = await syncProvider.fetchInstruments();
        const raw = rawInstruments.find((i: any) => 
          i.symbol?.toUpperCase() === symbol.toUpperCase() ||
          i.symbol?.replace('/', '')?.toUpperCase() === symbol.toUpperCase()
        );

        if (!raw) {
          notFound.push(symbol);
          continue;
        }

        const instrument = await syncProvider.transform(raw);
        if (instrument) {
          const result = await this.upsertInstrument(instrument, 'full');
          if (result === 'created') {
            added.push(instrument);
          } else {
            updated++;
          }
        }
      } catch (error) {
        this.logger.error(`Error syncing symbol ${symbol}:`, error);
        notFound.push(symbol);
      }
    }

    return { added, notFound, updated };
  }

  private detectProvider(symbol: string): string {
    // Auto-detect provider based on symbol pattern
    if (symbol.includes('/') || symbol.endsWith('USDT') || symbol.endsWith('BTC') || symbol.endsWith('ETH')) {
      return 'binance'; // Crypto
    } else if (symbol.length <= 5 && /^[A-Z]+$/.test(symbol)) {
      return 'polygon'; // Likely a stock
    } else if (symbol.includes('-') || symbol.includes('/')) {
      return 'forex'; // Forex pair
    }
    return 'binance'; // Default to binance
  }

}

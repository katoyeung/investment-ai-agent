import { Injectable, Logger } from '@nestjs/common';
import {
  InstrumentSyncProvider,
  RawInstrument,
  InstrumentData,
  ProviderConfig,
} from '../interfaces/sync-provider.interface';

// Major forex pairs
const FOREX_PAIRS = [
  { symbol: 'EURUSD', name: 'Euro/US Dollar', base: 'EUR', quote: 'USD' },
  { symbol: 'GBPUSD', name: 'British Pound/US Dollar', base: 'GBP', quote: 'USD' },
  { symbol: 'USDJPY', name: 'US Dollar/Japanese Yen', base: 'USD', quote: 'JPY' },
  { symbol: 'USDCHF', name: 'US Dollar/Swiss Franc', base: 'USD', quote: 'CHF' },
  { symbol: 'AUDUSD', name: 'Australian Dollar/US Dollar', base: 'AUD', quote: 'USD' },
  { symbol: 'USDCAD', name: 'US Dollar/Canadian Dollar', base: 'USD', quote: 'CAD' },
  { symbol: 'NZDUSD', name: 'New Zealand Dollar/US Dollar', base: 'NZD', quote: 'USD' },
  { symbol: 'EURGBP', name: 'Euro/British Pound', base: 'EUR', quote: 'GBP' },
  { symbol: 'EURJPY', name: 'Euro/Japanese Yen', base: 'EUR', quote: 'JPY' },
  { symbol: 'GBPJPY', name: 'British Pound/Japanese Yen', base: 'GBP', quote: 'JPY' },
];

@Injectable()
export class ForexSyncProvider implements InstrumentSyncProvider {
  readonly name = 'forex';
  private readonly logger = new Logger(ForexSyncProvider.name);

  setConfig(config: ProviderConfig): void {
    // Forex provider doesn't require API key for public rates
    // Store config if needed for future use
  }

  validateConfig(): boolean {
    return true; // No API key needed for public forex rates
  }

  async fetchInstruments(): Promise<RawInstrument[]> {
    this.logger.log('Fetching forex instruments...');

    // Try to fetch live rates from exchangerate-api.com (free tier)
    let rates: Record<string, number> = {};
    try {
      const response = await fetch('https://api.exchangerate-api.com/v4/latest/USD');
      if (response.ok) {
        const data = await response.json() as { rates: Record<string, number> };
        rates = data.rates || {};
      }
    } catch (error) {
      this.logger.warn('Failed to fetch live rates, using defaults');
    }

    // Combine static pairs with live rates
    const instruments = FOREX_PAIRS.map((pair) => {
      const price = this.calculatePrice(pair, rates);
      return {
        ...pair,
        price,
        priceChange: (Math.random() - 0.5) * 0.002, // Simulated small change
        priceChangePercent: (Math.random() - 0.5) * 0.2,
      };
    });

    this.logger.log(`Fetched ${instruments.length} forex instruments`);
    return instruments;
  }

  async transform(instrument: RawInstrument): Promise<InstrumentData | null> {
    const symbol = instrument.symbol as string;
    const price = instrument.price as number;
    const priceChange = instrument.priceChange as number;
    const priceChangePercent = instrument.priceChangePercent as number;

    return {
      symbol,
      name: instrument.name as string,
      type: 'FOREX',
      exchange: 'Forex',
      baseCurrency: instrument.base as string,
      quoteCurrency: instrument.quote as string,
      tickSize: symbol.includes('JPY') ? 0.01 : 0.0001,
      sector: null,
      industry: null,
      marketCap: null,
      description: `The ${symbol} pair represents the exchange rate between ${instrument.base} and ${instrument.quote}.`,
      active: true,
      currentPrice: price,
      priceChange,
      priceChangePercent,
    };
  }

  private calculatePrice(pair: { symbol: string; base: string; quote: string }, rates: Record<string, number>): number {
    // If we have live rates, use them
    if (pair.quote === 'USD' && rates[pair.base]) {
      return rates[pair.base];
    }
    if (pair.base === 'USD' && rates[pair.quote]) {
      return 1 / rates[pair.quote];
    }
    if (pair.base !== 'USD' && pair.quote !== 'USD' && rates[pair.base] && rates[pair.quote]) {
      return rates[pair.base] / rates[pair.quote];
    }

    // Fallback to static defaults
    const defaults: Record<string, number> = {
      EURUSD: 1.0850,
      GBPUSD: 1.2650,
      USDJPY: 149.50,
      USDCHF: 0.8820,
      AUDUSD: 0.6550,
      USDCAD: 1.3650,
      NZDUSD: 0.6150,
      EURGBP: 0.8570,
      EURJPY: 162.20,
      GBPJPY: 189.30,
    };
    return defaults[pair.symbol] || 1.0;
  }
}

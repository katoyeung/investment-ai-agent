import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InstrumentSyncProvider,
  RawInstrument,
  InstrumentData,
  ProviderConfig,
} from '../interfaces/sync-provider.interface';

interface BinanceSymbolInfo {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
}

interface BinanceExchangeInfo {
  symbols: BinanceSymbolInfo[];
}

interface BinancePrice {
  symbol: string;
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
}

@Injectable()
export class BinanceSyncProvider implements InstrumentSyncProvider {
  readonly name = 'binance';
  private readonly logger = new Logger(BinanceSyncProvider.name);
  private readonly baseUrl = 'https://api.binance.com';

  constructor(private readonly configService: ConfigService) {}

  setConfig(config: ProviderConfig): void {
    // Binance public API doesn't require key, but we may need it for future features
    // Store config if needed
  }

  validateConfig(): boolean {
    return true; // Binance public API doesn't require key
  }

  async fetchInstruments(): Promise<RawInstrument[]> {
    this.logger.log('Fetching instruments from Binance...');

    // Fetch exchange info
    const exchangeInfoUrl = `${this.baseUrl}/api/v3/exchangeInfo`;
    const exchangeInfoResponse = await fetch(exchangeInfoUrl);
    if (!exchangeInfoResponse.ok) {
      throw new Error(`Binance API error: ${exchangeInfoResponse.statusText}`);
    }
    const exchangeInfo = await exchangeInfoResponse.json() as BinanceExchangeInfo;

    // Filter for USDT pairs that are trading
    const usdtPairs = exchangeInfo.symbols.filter(
      (s) => s.quoteAsset === 'USDT' && s.status === 'TRADING',
    );

    // Fetch 24hr ticker data for prices
    const tickerUrl = `${this.baseUrl}/api/v3/ticker/24hr`;
    const tickerResponse = await fetch(tickerUrl);
    const tickers = await tickerResponse.json() as BinancePrice[];

    // Create price map
    const priceMap = new Map<string, BinancePrice>();
    for (const ticker of tickers) {
      priceMap.set(ticker.symbol, ticker);
    }

    // Merge exchange info with price data
    const instruments = usdtPairs.map((symbolInfo) => {
      const ticker = priceMap.get(symbolInfo.symbol);
      return {
        symbol: symbolInfo.symbol,
        baseAsset: symbolInfo.baseAsset,
        quoteAsset: symbolInfo.quoteAsset,
        price: ticker?.lastPrice || '0',
        priceChange: ticker?.priceChange || '0',
        priceChangePercent: ticker?.priceChangePercent || '0',
      };
    });

    this.logger.log(`Fetched ${instruments.length} instruments from Binance`);
    return instruments;
  }

  async transform(instrument: RawInstrument): Promise<InstrumentData | null> {
    const symbol = instrument.symbol as string;

    // Skip certain stablecoins and synthetic tokens
    const skipPrefixes = ['UP', 'DOWN', 'BULL', 'BEAR', 'TUSD', 'USDC', 'BUSD'];
    if (skipPrefixes.some((prefix) => symbol.startsWith(prefix))) {
      return null;
    }

    // Skip leveraged tokens
    if (symbol.includes('3L') || symbol.includes('3S') || symbol.includes('3L')) {
      return null;
    }

    const price = parseFloat(instrument.price as string) || 0;
    const priceChange = parseFloat(instrument.priceChange as string) || 0;
    const priceChangePercent = parseFloat(instrument.priceChangePercent as string) || 0;

    // Estimate market cap (rough approximation based on price)
    // In production, this would come from a real market cap API
    let estimatedMarketCap: number | null = null;
    if (price > 0) {
      // Very rough estimate - not accurate
      const baseAsset = instrument.baseAsset as string;
      const supplyEstimates: Record<string, number> = {
        BTC: 19_500_000,
        ETH: 120_000_000,
        BNB: 150_000_000,
        SOL: 400_000_000,
        XRP: 54_000_000,
        ADA: 35_000_000_000,
        AVAX: 400_000_000,
        DOT: 1_100_000_000,
        MATIC: 9_000_000_000,
        LINK: 580_000_000,
        UNI: 1_000_000_000,
        ATOM: 400_000_000,
        LTC: 84_000_000,
        BCH: 19_500_000,
        XLM: 29_000_000_000,
        ALGO: 10_000_000_000,
        VET: 72_000_000_000,
        FTM: 2_800_000_000,
      };
      const supply = supplyEstimates[baseAsset];
      if (supply) {
        estimatedMarketCap = Math.round(supply * price);
      }
    }

    return {
      symbol,
      name: instrument.baseAsset as string, // Will be enriched later if needed
      type: 'CRYPTO',
      exchange: 'Binance',
      baseCurrency: instrument.baseAsset as string,
      quoteCurrency: 'USDT',
      tickSize: 0.01,
      sector: null,
      industry: null,
      marketCap: estimatedMarketCap,
      description: `${instrument.baseAsset} is a cryptocurrency trading on Binance.`,
      active: true,
      currentPrice: price,
      priceChange,
      priceChangePercent,
    };
  }
}

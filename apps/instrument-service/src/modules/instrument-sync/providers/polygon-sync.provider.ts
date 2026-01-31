import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InstrumentSyncProvider,
  RawInstrument,
  InstrumentData,
  ProviderConfig,
} from '../interfaces/sync-provider.interface';

interface PolygonTicker {
  ticker: string;
  name: string;
  market: string | null;
  locale: string;
  type: string;
  currency_name: string;
  cik: string | null;
  composite_figi: string | null;
  share_class_figi: string | null;
  market_cap: number | null;
  phone_number: string | null;
  address: {
    address1: string | null;
    city: string | null;
    state: string | null;
    postal_code: string | null;
  };
  description: string | null;
  sic_code: string | null;
  sic_description: string | null;
  ticker_root: string | null;
  homepage_url: string | null;
  total_employees: number | null;
  list_date: string | null;
  branding: {
    logo_url: string | null;
    icon_url: string | null;
  } | null;
  share_class_shares_outstanding: number | null;
  weighted_shares_outstanding: number | null;
  round_lot: number | null;
}

interface PolygonResponse {
  status: string;
  request_id: string;
  count: number;
  next_url: string | null;
  results: PolygonTicker[];
}

interface PolygonQuote {
  c: number; // current price
  d: number; // change
  dp: number; // change percent
}

@Injectable()
export class PolygonSyncProvider implements InstrumentSyncProvider {
  readonly name = 'polygon';
  private readonly logger = new Logger(PolygonSyncProvider.name);
  private readonly baseUrl = 'https://api.polygon.io';
  private apiKey: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('POLYGON_API_KEY', '');
  }

  setConfig(config: ProviderConfig): void {
    if (config.apiKey) {
      this.apiKey = config.apiKey;
    }
  }

  validateConfig(): boolean {
    if (!this.apiKey) {
      this.logger.warn('POLYGON_API_KEY not configured');
      return false;
    }
    return true;
  }

  async fetchInstruments(): Promise<RawInstrument[]> {
    if (!this.validateConfig()) {
      throw new Error('Polygon API key not configured');
    }

    this.logger.log('Fetching instruments from Polygon.io...');

    const allInstruments: RawInstrument[] = [];
    let nextUrl: string | null = `/v3/reference/tickers?market=stocks&active=true&limit=1000&apiKey=${this.apiKey}`;

    // Free tier is 5 requests/minute, so we need to be careful
    let pageCount = 0;
    const maxPages = 1; // Limit to 1 page for now (1000 instruments) to avoid fetch issues

    while (nextUrl && pageCount < maxPages) {
      try {
        const response = await fetch(`${this.baseUrl}${nextUrl}`);
        if (!response.ok) {
          throw new Error(`Polygon API error: ${response.statusText}`);
        }

        const data = await response.json() as PolygonResponse;
        allInstruments.push(...data.results);

        this.logger.log(`Fetched page ${pageCount + 1}: ${data.results.length} instruments`);

        nextUrl = data.next_url ? `${data.next_url}&apiKey=${this.apiKey}` : null;
        pageCount++;

        // Rate limit delay - Polygon free tier is 5 req/min
        if (nextUrl && pageCount < maxPages) {
          this.logger.log(`Waiting 12 seconds before fetching page ${pageCount + 1}...`);
          await this.delay(12000); // 12 seconds between requests
        }
      } catch (error) {
        this.logger.error(`Failed to fetch page ${pageCount + 1}: ${(error as Error).message}`);
        throw error;
      }
    }

    this.logger.log(`Fetched total of ${allInstruments.length} instruments from Polygon`);
    return allInstruments;
  }

  async transform(instrument: RawInstrument): Promise<InstrumentData | null> {
    const ticker = instrument as PolygonTicker;

    // Skip invalid tickers
    if (!ticker.ticker || !ticker.name) {
      return null;
    }

    // Polygon API's market field is the market type (stocks, crypto, fx), NOT the exchange
    // For stocks, we'll use a generic US_STOCKS exchange since Polygon free tier
    // doesn't provide specific exchange (NASDAQ, NYSE, AMEX) information
    const exchange = ticker.market?.toLowerCase() === 'stocks' ? 'US_STOCKS' : (ticker.market || 'UNKNOWN').toUpperCase();

    // Determine type
    let type: 'STOCK' | 'ETF' | 'INDEX' = 'STOCK';
    const tickerUpper = ticker.ticker.toUpperCase();

    // Common ETF patterns
    if (
      tickerUpper.includes('ETF') ||
      tickerUpper.endsWith('X') ||
      tickerUpper.startsWith('IYW') ||
      tickerUpper.startsWith('IYD') ||
      tickerUpper.startsWith('IYE') ||
      tickerUpper.startsWith('IYF') ||
      tickerUpper.startsWith('IYH') ||
      tickerUpper.startsWith('IYJ') ||
      tickerUpper.startsWith('IYK') ||
      tickerUpper.startsWith('IYM') ||
      tickerUpper.startsWith('IYR') ||
      tickerUpper.startsWith('IYT') ||
      tickerUpper.startsWith('IYZ') ||
      tickerUpper.startsWith('IYR') ||
      tickerUpper === 'SPY' ||
      tickerUpper === 'QQQ' ||
      tickerUpper === 'IWM' ||
      tickerUpper === 'GLD' ||
      tickerUpper === 'SLV' ||
      tickerUpper === 'TLT' ||
      tickerUpper === 'VXX' ||
      tickerUpper === 'VIXY' ||
      ['XLE', 'XLF', 'XLI', 'XLK', 'XLP', 'XLRE', 'XLU', 'XLV', 'XLY', 'XLB', 'XLV'].includes(tickerUpper)
    ) {
      type = 'ETF';
    }

    // Map SIC description to sector
    const sectorMap: Record<string, string> = {
      'Technology': 'Technology',
      'Software': 'Technology',
      'Semiconductors': 'Technology',
      'Internet': 'Technology',
      'Finance': 'Financial Services',
      'Banking': 'Financial Services',
      'Insurance': 'Financial Services',
      'Health Care': 'Healthcare',
      'Medical': 'Healthcare',
      'Pharmaceuticals': 'Healthcare',
      'Consumer Goods': 'Consumer Cyclical',
      'Retail': 'Consumer Cyclical',
      'Automotive': 'Consumer Cyclical',
      'Energy': 'Energy',
      'Oil & Gas': 'Energy',
      'Utilities': 'Utilities',
      'Real Estate': 'Real Estate',
      'Telecommunications': 'Communication Services',
    };

    const sector = ticker.sic_description
      ? sectorMap[ticker.sic_description] || ticker.sic_description
      : null;

    return {
      symbol: tickerUpper,
      name: ticker.name,
      type,
      exchange,
      baseCurrency: 'USD',
      quoteCurrency: 'USD',
      tickSize: 0.01,
      lotSize: 1,
      sector,
      industry: ticker.sic_description || null,
      marketCap: ticker.market_cap || null,
      description: ticker.description || `${ticker.name} is ${type === 'ETF' ? 'an exchange-traded fund' : 'a stock'} trading on ${exchange}.`,
      active: true,
      // Prices will be fetched separately via quotes endpoint
      currentPrice: undefined,
      priceChange: undefined,
      priceChangePercent: undefined,
    };
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

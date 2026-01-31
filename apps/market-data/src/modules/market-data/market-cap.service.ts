import { Injectable, Logger } from '@nestjs/common';
import { prisma } from '@investment-ai/database';

interface MarketCapSource {
  source: string;
  marketCap: bigint | null;
  latencyMs: number;
}

@Injectable()
export class MarketCapService {
  private readonly logger = new Logger(MarketCapService.name);

  /**
   * Fetch market cap from Polygon.io
   */
  private async fetchMarketCapFromPolygon(symbol: string, apiKey: string): Promise<MarketCapSource> {
    const startTime = Date.now();
    try {
      const response = await fetch(
        `https://api.polygon.io/v3/reference/tickers/${symbol}?apikey=${apiKey}`
      );

      if (!response.ok) {
        this.logger.debug(`Polygon returned ${response.status} for ${symbol}`);
        return { source: 'polygon', marketCap: null, latencyMs: Date.now() - startTime };
      }

      const data: any = await response.json();
      const marketCap = data.results?.market_cap;

      if (marketCap) {
        return { source: 'polygon', marketCap: BigInt(marketCap), latencyMs: Date.now() - startTime };
      }

      return { source: 'polygon', marketCap: null, latencyMs: Date.now() - startTime };
    } catch (error) {
      this.logger.debug(`Polygon failed for ${symbol}:`, error instanceof Error ? error.message : String(error));
      return { source: 'polygon', marketCap: null, latencyMs: Date.now() - startTime };
    }
  }

  /**
   * Fetch market cap from Finnhub
   */
  private async fetchMarketCapFromFinnhub(symbol: string, apiKey: string): Promise<MarketCapSource> {
    const startTime = Date.now();
    try {
      const response = await fetch(
        `https://finnhub.io/api/v1/stock/metric?symbol=${symbol}&token=${apiKey}`
      );

      if (!response.ok) {
        this.logger.debug(`Finnhub returned ${response.status} for ${symbol}`);
        return { source: 'finnhub', marketCap: null, latencyMs: Date.now() - startTime };
      }

      const data: any = await response.json();
      const marketCap = data.metric?.marketCapitalization;

      if (marketCap && typeof marketCap === 'number') {
        return { source: 'finnhub', marketCap: BigInt(Math.round(marketCap * 1_000_000)), latencyMs: Date.now() - startTime };
      }

      return { source: 'finnhub', marketCap: null, latencyMs: Date.now() - startTime };
    } catch (error) {
      this.logger.debug(`Finnhub failed for ${symbol}:`, error instanceof Error ? error.message : String(error));
      return { source: 'finnhub', marketCap: null, latencyMs: Date.now() - startTime };
    }
  }

  /**
   * Fetch market cap from Yahoo Finance (fallback)
   */
  private async fetchMarketCapFromYahoo(symbol: string): Promise<MarketCapSource> {
    const startTime = Date.now();
    try {
      const response = await fetch(
        `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${symbol}?modules=summaryDetail`,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        }
      );

      if (!response.ok) {
        this.logger.debug(`Yahoo Finance returned ${response.status} for ${symbol}`);
        return { source: 'yahoo_finance', marketCap: null, latencyMs: Date.now() - startTime };
      }

      const data: any = await response.json();
      const marketCap = data.quoteSummary?.result?.[0]?.summaryDetail?.marketCap;

      if (marketCap) {
        return { source: 'yahoo_finance', marketCap: BigInt(marketCap), latencyMs: Date.now() - startTime };
      }

      return { source: 'yahoo_finance', marketCap: null, latencyMs: Date.now() - startTime };
    } catch (error) {
      this.logger.debug(`Yahoo Finance failed for ${symbol}:`, error instanceof Error ? error.message : String(error));
      return { source: 'yahoo_finance', marketCap: null, latencyMs: Date.now() - startTime };
    }
  }

  /**
   * Fetch market cap from all available sources and return the best result
   * Priority: Polygon > Finnhub > Yahoo Finance
   */
  private async fetchMarketCapAggregated(symbol: string): Promise<bigint | null> {
    // Get active data providers from database
    const providers = await prisma.dataSourceProvider.findMany({
      where: {
        isActive: true,
        name: { in: ['polygon', 'finnhub', 'yahoo_finance'] },
      },
    });

    const apiKeyByProvider: Record<string, string> = {};
    for (const provider of providers) {
      const authConfig = provider.authConfig as any;
      if (authConfig?.apiKey) {
        apiKeyByProvider[provider.name] = authConfig.apiKey;
      }
    }

    this.logger.debug(`Available providers for ${symbol}:`, Object.keys(apiKeyByProvider));

    const results: MarketCapSource[] = [];

    // Fetch from Polygon (if API key available)
    if (apiKeyByProvider.polygon) {
      const polygonResult = await this.fetchMarketCapFromPolygon(symbol, apiKeyByProvider.polygon);
      results.push(polygonResult);
    }

    // Fetch from Finnhub (if API key available)
    if (apiKeyByProvider.finnhub) {
      const finnhubResult = await this.fetchMarketCapFromFinnhub(symbol, apiKeyByProvider.finnhub);
      results.push(finnhubResult);
    }

    // Always try Yahoo Finance as fallback (no API key needed)
    const yahooResult = await this.fetchMarketCapFromYahoo(symbol);
    results.push(yahooResult);

    // Select best result with priority: Polygon > Finnhub > Yahoo Finance
    const priority = ['polygon', 'finnhub', 'yahoo_finance'];

    for (const source of priority) {
      const result = results.find(r => r.source === source);
      if (result?.marketCap) {
        this.logger.debug(`Market cap for ${symbol} from ${source}: $${(Number(result.marketCap) / 1e9).toFixed(0)}B (${result.latencyMs}ms)`);
        return result.marketCap;
      }
    }

    this.logger.debug(`No market cap data available for ${symbol}`);
    return null;
  }

  /**
   * Update market cap for a single symbol
   */
  async updateMarketCap(symbol: string): Promise<{ success: boolean; marketCap?: bigint; source?: string }> {
    const marketCap = await this.fetchMarketCapAggregated(symbol);

    if (marketCap) {
      await prisma.instrument.updateMany({
        where: { symbol },
        data: { marketCap },
      });

      this.logger.log(`Updated market cap for ${symbol}: $${(Number(marketCap) / 1e12).toFixed(2)}T`);
      return { success: true, marketCap };
    }

    return { success: false };
  }

  /**
   * Update market caps for all active STOCK instruments
   * Fetches in batches to avoid rate limiting
   */
  async updateAllMarketCaps(): Promise<{
    updated: number;
    failed: number;
    total: number;
    details: Array<{ symbol: string; success: boolean; marketCap?: string }>;
  }> {
    this.logger.log('Starting market cap update for all STOCK instruments...');

    // Get all active STOCK instruments
    const instruments = await prisma.instrument.findMany({
      where: {
        type: 'STOCK',
        isActive: true,
      },
      select: {
        symbol: true,
      },
      take: 100, // Limit to 100 at a time to avoid overwhelming
    });

    this.logger.log(`Found ${instruments.length} STOCK instruments to update`);

    const results = {
      updated: 0,
      failed: 0,
      total: instruments.length,
      details: [] as Array<{ symbol: string; success: boolean; marketCap?: string }>,
    };

    // Process in batches of 10 to avoid rate limiting
    const batchSize = 10;
    for (let i = 0; i < instruments.length; i += batchSize) {
      const batch = instruments.slice(i, i + batchSize);
      this.logger.debug(`Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(instruments.length / batchSize)}`);

      for (const instrument of batch) {
        const result = await this.updateMarketCap(instrument.symbol);

        if (result.success) {
          results.updated++;
          results.details.push({
            symbol: instrument.symbol,
            success: true,
            marketCap: `$${(Number(result.marketCap!) / 1e9).toFixed(0)}B`,
          });
        } else {
          results.failed++;
          results.details.push({
            symbol: instrument.symbol,
            success: false,
          });
        }

        // Small delay between requests
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      // Longer delay between batches
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    this.logger.log(`Market cap update complete: ${results.updated} updated, ${results.failed} failed`);

    return results;
  }

  /**
   * Update market caps for specific symbols
   */
  async updateSpecificMarketCaps(symbols: string[]): Promise<{
    updated: number;
    failed: number;
    total: number;
    details: Array<{ symbol: string; success: boolean; marketCap?: string }>;
  }> {
    this.logger.log(`Starting market cap update for ${symbols.length} symbols...`);

    const results = {
      updated: 0,
      failed: 0,
      total: symbols.length,
      details: [] as Array<{ symbol: string; success: boolean; marketCap?: string }>,
    };

    for (const symbol of symbols) {
      const result = await this.updateMarketCap(symbol);

      if (result.success) {
        results.updated++;
        results.details.push({
          symbol,
          success: true,
          marketCap: `$${(Number(result.marketCap!) / 1e9).toFixed(0)}B`,
        });
      } else {
        results.failed++;
        results.details.push({
          symbol,
          success: false,
        });
      }

      // Delay to avoid rate limiting
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    this.logger.log(`Market cap update complete: ${results.updated} updated, ${results.failed} failed`);

    return results;
  }
}

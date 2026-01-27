import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { prisma } from '@investment-ai/database';
import axios from 'axios';

export interface Quote {
  symbol: string;
  price: number;
  bid?: number;
  ask?: number;
  change24h?: number;
  changePercent24h?: number;
  volume24h?: number;
  timestamp: Date;
}

interface QuoteWithSource extends Quote {
  source: string;
  qualityScore: number;
  latencyMs: number;
}

interface BinanceTickerResponse {
  symbol: string;
  price: string;
  priceChange: string;
  priceChangePercent: string;
  weightedAvgPrice: string;
  prevClosePrice: string;
  lastPrice: string;
  lastQty: string;
  bidPrice: string;
  bidQty: string;
  askPrice: string;
  askQty: string;
  openPrice: string;
  highPrice: string;
  lowPrice: string;
  volume: string;
}

@Injectable()
export class DataAggregationService implements OnModuleInit {
  private readonly logger = new Logger(DataAggregationService.name);
  private readonly binanceApiUrl = 'https://api.binance.com';

  async onModuleInit() {
    this.logger.log('Data Aggregation Service initialized');
  }

  /**
   * Smart quote fetch - check cache first, then external APIs
   */
  async getQuote(symbol: string): Promise<Quote> {
    const startTime = Date.now();

    // Step 1: Check cache first (quotes table)
    const cached = await this.getFromCache(symbol);
    if (cached && this.isFresh(cached.timestamp, 60)) {
      this.logger.debug(`Cache HIT for ${symbol}`);
      return cached;
    }

    this.logger.debug(`Cache MISS for ${symbol}, fetching from external APIs`);

    // Step 2: Not in cache or stale - fetch from external APIs
    const quotes = await this.fetchFromAllSources(symbol);

    if (quotes.length === 0) {
      throw new Error(`No data available for ${symbol}`);
    }

    // Step 3: Select best quote (quality-weighted)
    const bestQuote = this.selectBestQuote(quotes);

    // Step 4: Store in cache
    await this.saveToCache(bestQuote);

    this.logger.debug(`Fetched ${symbol} from ${bestQuote.source} in ${Date.now() - startTime}ms`);

    return {
      symbol: bestQuote.symbol,
      price: bestQuote.price,
      bid: bestQuote.bid,
      ask: bestQuote.ask,
      change24h: bestQuote.change24h,
      changePercent24h: bestQuote.changePercent24h,
      volume24h: bestQuote.volume24h,
      timestamp: bestQuote.timestamp,
    };
  }

  /**
   * Batch fetch multiple quotes
   */
  async getQuotes(symbols: string[]): Promise<Quote[]> {
    const results: Quote[] = [];
    const toFetch: string[] = [];

    // Check cache for all symbols
    for (const symbol of symbols) {
      const cached = await this.getFromCache(symbol);
      if (cached && this.isFresh(cached.timestamp, 60)) {
        results.push(cached);
      } else {
        toFetch.push(symbol);
      }
    }

    this.logger.debug(`Cache: ${results.length} HIT, ${toFetch.length} MISS`);

    // Fetch missing symbols from external APIs
    for (const symbol of toFetch) {
      try {
        const quote = await this.getQuote(symbol);
        results.push(quote);
      } catch (error) {
        this.logger.error(`Failed to fetch ${symbol}:`, error instanceof Error ? error.message : String(error));
      }
    }

    return results;
  }

  /**
   * Fetch OHLCV bars - check cache first, then external
   */
  async getBars(symbol: string, timeframe: string, limit: number = 100): Promise<any[]> {
    // First check if we have cached bars
    const instrumentId = await this.getInstrumentId(symbol);
    if (!instrumentId) {
      throw new Error(`Instrument ${symbol} not found`);
    }

    const tableName = this.getBarTableName(timeframe);

    // Check cache
    const cachedBars: any = await prisma.$queryRawUnsafe(`
      SELECT * FROM ${tableName}
      WHERE instrument_id = $1
      ORDER BY time DESC
      LIMIT $2
    `, instrumentId, limit);

    if (cachedBars.length >= limit || (cachedBars.length > 0 && this.areBarsFresh(cachedBars[0].time, timeframe))) {
      this.logger.debug(`Cache HIT for ${symbol} ${timeframe} bars`);
      return cachedBars;
    }

    // Cache miss - fetch from external API
    this.logger.debug(`Cache MISS for ${symbol} ${timeframe} bars, fetching...`);

    const bars = await this.fetchBarsFromSource(symbol, timeframe, limit);

    // Store in cache
    for (const bar of bars) {
      await prisma.$queryRawUnsafe(`
        INSERT INTO ${tableName} (time, instrument_id, open, high, low, close, volume, source)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (time, instrument_id, source) DO NOTHING
      `, bar.time, instrumentId, bar.open, bar.high, bar.low, bar.close, bar.volume, bar.source);
    }

    return bars;
  }

  /**
   * Background update job - called by scheduler
   */
  async updateMonitoringList(): Promise<void> {
    this.logger.log('Starting monitoring list update...');

    // Get active instruments from monitoring list
    const monitoredSymbols: any[] = await prisma.$queryRawUnsafe(`
      SELECT symbol, "updateInterval"
      FROM market_data_monitoring_list
      WHERE "isActive" = true
      ORDER BY priority DESC
    `);

    this.logger.debug(`Updating ${monitoredSymbols.length} monitored symbols`);

    let success = 0;
    let failed = 0;

    for (const row of monitoredSymbols) {
      try {
        const quote = await this.getQuote(row.symbol);
        await this.updateLastFetched(row.symbol);
        success++;
      } catch (error) {
        failed++;
        this.logger.error(`Failed to update ${row.symbol}:`, error instanceof Error ? error.message : String(error));
      }
    }

    this.logger.log(`Monitoring list update complete: ${success} success, ${failed} failed`);
  }

  // ============================================================
  // PRIVATE HELPER METHODS
  // ============================================================

  private async getFromCache(symbol: string): Promise<Quote | null> {
    try {
      const result: any = await prisma.$queryRawUnsafe(`
        SELECT
          i.symbol,
          q.price,
          q.bid_price as bid,
          q.ask_price as ask,
          q.change_24h as "change24h",
          q.change_pct_24h as "changePercent24h",
          q.volume_24h as "volume24h",
          q.time as timestamp
        FROM quotes q
        JOIN instruments i ON i.id = q.instrument_id
        WHERE i.symbol = $1
        ORDER BY q.time DESC
        LIMIT 1
      `, symbol.toUpperCase());

      if (result && result.length > 0) {
        return result[0] as Quote;
      }
      return null;
    } catch (error) {
      this.logger.debug(`Cache check error for ${symbol}:`, error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  private async fetchFromAllSources(symbol: string): Promise<QuoteWithSource[]> {
    const quotes: QuoteWithSource[] = [];
    const sources = ['binance', 'yahoo_finance', 'polygon'];

    for (const source of sources) {
      try {
        const quote = await this.fetchFromSource(symbol, source);
        quotes.push(quote);
      } catch (error) {
        this.logger.debug(`Failed to fetch ${symbol} from ${source}:`, error instanceof Error ? error.message : String(error));
      }
    }

    return quotes;
  }

  private async fetchFromSource(symbol: string, source: string): Promise<QuoteWithSource> {
    const startTime = Date.now();

    if (source === 'binance') {
      // Fetch ticker from Binance API
      const url = `${this.binanceApiUrl}/api/v3/ticker/24hr?symbol=${symbol.toUpperCase()}`;
      const response = await axios.get<BinanceTickerResponse>(url, { timeout: 5000 });

      const ticker = response.data;
      return {
        symbol,
        price: parseFloat(ticker.lastPrice),
        bid: parseFloat(ticker.bidPrice),
        ask: parseFloat(ticker.askPrice),
        change24h: parseFloat(ticker.priceChange),
        changePercent24h: parseFloat(ticker.priceChangePercent),
        volume24h: parseFloat(ticker.volume),
        timestamp: new Date(),
        source: 'binance',
        qualityScore: 95, // High quality for direct exchange data
        latencyMs: Date.now() - startTime,
      };
    }

    if (source === 'yahoo_finance') {
      // Fetch from Yahoo Finance using chart endpoint (more reliable)
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol.toUpperCase()}?interval=1d&range=1d`;
      const response = await axios.get<any>(url, {
        timeout: 5000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });

      const meta = response.data?.chart?.result?.[0]?.meta;
      if (!meta) {
        throw new Error(`No data for ${symbol} from Yahoo Finance`);
      }

      const previousClose = meta.chartPreviousClose || 0;
      const currentPrice = meta.regularMarketPrice || 0;

      return {
        symbol,
        price: currentPrice,
        bid: currentPrice - 0.01, // Approximate bid/ask
        ask: currentPrice + 0.01,
        change24h: previousClose ? (currentPrice - previousClose) : 0,
        changePercent24h: previousClose ? ((currentPrice - previousClose) / previousClose * 100) : 0,
        volume24h: meta.regularMarketVolume || 0,
        timestamp: new Date(),
        source: 'yahoo_finance',
        qualityScore: 85,
        latencyMs: Date.now() - startTime,
      };
    }

    if (source === 'polygon') {
      // Fetch from Polygon.io (requires API key)
      // For now, throw error to indicate API key needed
      throw new Error('Polygon.io requires API key - not configured');
    }

    throw new Error(`Source ${source} not implemented yet`);
  }

  private selectBestQuote(quotes: QuoteWithSource[]): QuoteWithSource {
    // Quality-weighted selection
    // Prioritize: quality score > latency > freshness

    // Sort by quality score (descending), then latency (ascending)
    quotes.sort((a, b) => {
      if (a.qualityScore !== b.qualityScore) {
        return b.qualityScore - a.qualityScore;
      }
      return a.latencyMs - b.latencyMs;
    });

    return quotes[0];
  }

  private async saveToCache(quote: QuoteWithSource): Promise<void> {
    try {
      const instrumentId = await this.getInstrumentId(quote.symbol);
      if (!instrumentId) {
        this.logger.warn(`Cannot save to cache: instrument ${quote.symbol} not found`);
        return;
      }

      await prisma.$queryRawUnsafe(`
        INSERT INTO quotes (
          time, instrument_id, source, price,
          bid_price, ask_price, volume_24h,
          change_24h, change_pct_24h,
          quality_score, latency_ms, metadata
        )
        VALUES (
          NOW(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, '{}'::jsonb
        )
        ON CONFLICT (time, instrument_id, source) DO UPDATE SET
          price = EXCLUDED.price,
          bid_price = EXCLUDED.bid_price,
          ask_price = EXCLUDED.ask_price,
          volume_24h = EXCLUDED.volume_24h,
          change_24h = EXCLUDED.change_24h,
          change_pct_24h = EXCLUDED.change_pct_24h,
          quality_score = EXCLUDED.quality_score,
          latency_ms = EXCLUDED.latency_ms
      `, instrumentId, quote.source, quote.price, quote.bid, quote.ask,
         quote.volume24h, quote.change24h, quote.changePercent24h,
         quote.qualityScore, quote.latencyMs);

      // Update data source metrics
      await this.updateSourceMetrics(quote);
    } catch (error) {
      this.logger.error(`Failed to save ${quote.symbol} to cache:`, error instanceof Error ? error.message : String(error));
    }
  }

  private async updateSourceMetrics(quote: QuoteWithSource): Promise<void> {
    try {
      const instrumentId = await this.getInstrumentId(quote.symbol);
      if (!instrumentId) return;

      await prisma.$queryRawUnsafe(`
        INSERT INTO data_source_metrics (time, source, instrument_id, avg_latency_ms, success_rate)
        VALUES (NOW(), $1, $2, $3, 100.0)
        ON CONFLICT (time, source, instrument_id) DO UPDATE SET
          avg_latency_ms = EXCLUDED.avg_latency_ms,
          success_rate = EXCLUDED.success_rate
      `, quote.source, instrumentId, quote.latencyMs);
    } catch (error) {
      this.logger.debug('Failed to update source metrics:', error instanceof Error ? error.message : String(error));
    }
  }

  private async getInstrumentId(symbol: string): Promise<number | null> {
    try {
      const result: any = await prisma.$queryRawUnsafe(`
        SELECT id FROM instruments WHERE symbol = $1 LIMIT 1
      `, symbol.toUpperCase());

      if (result && result.length > 0) {
        return result[0].id;
      }
      return null;
    } catch {
      return null;
    }
  }

  private async updateLastFetched(symbol: string): Promise<void> {
    try {
      await prisma.$queryRawUnsafe(`
        UPDATE market_data_monitoring_list
        SET last_fetched_at = NOW()
        WHERE symbol = $1
      `, symbol.toUpperCase());
    } catch (error) {
      this.logger.debug(`Failed to update last_fetched for ${symbol}:`, error instanceof Error ? error.message : String(error));
    }
  }

  private async fetchBarsFromSource(symbol: string, timeframe: string, limit: number): Promise<any[]> {
    // TODO: Implement bar fetching from external APIs
    // For now, return empty array
    return [];
  }

  private isFresh(timestamp: Date, maxAgeSeconds: number): boolean {
    const age = (Date.now() - timestamp.getTime()) / 1000;
    return age < maxAgeSeconds;
  }

  private areBarsFresh(timestamp: Date, timeframe: string): boolean {
    // Different freshness rules per timeframe
    const freshnessRules: Record<string, number> = {
      '1m': 300,  // 5 minutes
      '5m': 900,  // 15 minutes
      '15m': 1800, // 30 minutes
      '1h': 3600,  // 1 hour
      '4h': 7200,  // 2 hours
      '1d': 86400, // 1 day
      '1w': 604800, // 1 week
    };

    const maxAge = freshnessRules[timeframe] || 3600;
    return this.isFresh(timestamp, maxAge);
  }

  private getBarTableName(timeframe: string): string {
    const tableMap: Record<string, string> = {
      '1m': 'bars_1m',
      '5m': 'bars_5m',
      '15m': 'bars_15m',
      '1h': 'bars_1h',
      '4h': 'bars_4h',
      '1d': 'bars_1d',
      '1w': 'bars_1w',
    };

    return tableMap[timeframe] || 'bars_1h';
  }
}

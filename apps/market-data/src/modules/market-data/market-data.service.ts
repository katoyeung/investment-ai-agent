import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { prisma } from '@investment-ai/database';
import { Quote } from '@investment-ai/shared';
import { MarketDataGateway } from './market-data.gateway';
import { MarketDataCacheService } from './market-data-cache.service';
import { RateLimitTrackerService } from './rate-limit-tracker.service';
import { MonitoringListService } from './monitoring-list.service';
import { PriceSnapshotDto } from './dto/price-cache.dto';
import axios from 'axios';

const CRYPTO_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'ADAUSDT', 'DOGEUSDT', 'XRPUSDT'];
const US_STOCK_SYMBOLS = ['AAPL', 'TSLA', 'NVDA', 'INTC', 'MSFT', 'GOOGL', 'AMZN', 'META', 'QQQ', 'SPY'];
const CN_STOCK_SYMBOLS = ['9988.HK', '0700.HK'];

@Injectable()
export class MarketDataService {
  private readonly logger = new Logger(MarketDataService.name);
  private priceCache: Map<string, { data: Quote; expires: number }> = new Map();
  private subscriptions: Set<string> = new Set();
  private wsClients: Set<any> = new Set();
  private currentPrices: Map<string, number> = new Map();
  private priceInterval?: NodeJS.Timeout;
  private stockPriceInterval?: NodeJS.Timeout;
  private readonly BINANCE_API = 'https://api.binance.com';

  constructor(
    @InjectQueue('market-data') private marketDataQueue: Queue,
    @Inject(forwardRef(() => MarketDataGateway)) private readonly gateway: MarketDataGateway,
    private readonly cacheService: MarketDataCacheService,
    private readonly rateLimitService: RateLimitTrackerService,
    private readonly monitoringService: MonitoringListService,
  ) {}

  async onModuleInit() {
    this.logger.log('Market Data Service initialized with caching layer');
    await this.startPriceProcessor();
    this.startRealPriceUpdater();
  }

  private async startPriceProcessor() {
    this.marketDataQueue.process('fetch-prices', async (job) => {
      this.logger.debug(`Processing fetch-prices job: ${job.id}`);
      return { success: true };
    });
  }

  private startRealPriceUpdater() {
    this.fetchAllPrices();

    this.priceInterval = setInterval(() => {
      this.fetchCryptoPrices();
    }, 5000);

    this.stockPriceInterval = setInterval(() => {
      this.fetchStockPrices();
    }, 60000);

    this.logger.log('Real price updater started (Binance for crypto every 5s, yfinance for stocks every 60s)');
  }

  private async fetchAllPrices() {
    await this.fetchCryptoPrices();
    await this.fetchStockPrices();
  }

  private async fetchCryptoPrices() {
    for (const symbol of CRYPTO_SYMBOLS) {
      try {
        const canFetch = await this.rateLimitService.canFetch('binance');
        if (!canFetch) {
          this.logger.debug(`Rate limited: skipping ${symbol}`);
          continue;
        }

        const response = await axios.get(`${this.BINANCE_API}/api/v3/ticker/24hr?symbol=${symbol}`, {
          timeout: 5000,
        });
        const ticker = response.data;
        const price = parseFloat(ticker.lastPrice);
        this.currentPrices.set(symbol, price);

        const quote: Quote = {
          symbol,
          price,
          change24h: parseFloat(ticker.priceChange),
          changePercent24h: parseFloat(ticker.priceChangePercent),
          timestamp: new Date(),
        };

        this.setPrice(quote);
        this.gateway.broadcastPrice(symbol, quote);

        await this.cachePriceSnapshot({
          symbol,
          price,
          change24h: parseFloat(ticker.priceChange),
          changePercent24h: parseFloat(ticker.priceChangePercent),
          volume24h: parseFloat(ticker.volume),
          high24h: parseFloat(ticker.highPrice),
          low24h: parseFloat(ticker.lowPrice),
          source: 'binance',
          fetchedAt: new Date(),
        });

        await this.rateLimitService.recordSuccess('binance');
      } catch (error) {
        this.logger.debug(`Failed to fetch ${symbol} from Binance: ${error instanceof Error ? error.message : String(error)}`);
        await this.rateLimitService.recordFailure('binance', error instanceof Error ? error.message : String(error));
      }
    }
  }

  private async fetchStockPrices() {
    await this.fetchUSStockPrices();
    await this.fetchCNStockPrices();
  }

  private async fetchUSStockPrices() {
    const canFetch = await this.rateLimitService.canFetch('yahoo_finance');
    if (!canFetch) {
      this.logger.debug('Yahoo Finance rate limited');
      return;
    }

    try {
      for (const symbol of US_STOCK_SYMBOLS) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);

          const response = await fetch(
            `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=1d`,
            { signal: controller.signal }
          );
          clearTimeout(timeoutId);

          if (!response.ok) {
            this.logger.debug(`Failed to fetch ${symbol}: HTTP ${response.status}`);
            continue;
          }

          const data: any = await response.json();
          const result = data.chart?.result?.[0];
          const meta = result?.meta;
          const quotes = result?.indicators?.quote?.[0];

          if (!meta || !quotes) {
            this.logger.debug(`No data for ${symbol}`);
            continue;
          }

          const currentPrice = meta?.regularMarketPrice || quotes?.close?.[quotes.close.length - 1];
          const prevClose = meta?.previousClose;

          if (currentPrice && prevClose) {
            const change24h = currentPrice - prevClose;
            const changePercent24h = ((currentPrice - prevClose) / prevClose) * 100;

            this.currentPrices.set(symbol, currentPrice);

            const quoteData: Quote = {
              symbol,
              price: currentPrice,
              change24h,
              changePercent24h,
              timestamp: new Date(),
            };

            this.setPrice(quoteData);
            this.gateway.broadcastPrice(symbol, quoteData);

            await this.cachePriceSnapshot({
              symbol,
              price: currentPrice,
              change24h,
              changePercent24h,
              source: 'yahoo_finance',
              fetchedAt: new Date(),
            });
          }
        } catch (error) {
          this.logger.debug(`Failed to fetch ${symbol}: ${error}`);
        }
      }

      await this.rateLimitService.recordSuccess('yahoo_finance');
    } catch (error) {
      this.logger.error(`Failed to fetch US stocks: ${error instanceof Error ? error.message : String(error)}`);
      await this.rateLimitService.recordFailure('yahoo_finance', error instanceof Error ? error.message : String(error));
    }
  }

  private async fetchCNStockPrices() {
    const canFetch = await this.rateLimitService.canFetch('yahoo_finance');
    if (!canFetch) {
      return;
    }

    try {
      for (const symbol of CN_STOCK_SYMBOLS) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);

          const response = await fetch(
            `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=1d`,
            { signal: controller.signal }
          );
          clearTimeout(timeoutId);

          if (!response.ok) {
            this.logger.debug(`Failed to fetch ${symbol}: HTTP ${response.status}`);
            continue;
          }

          const data: any = await response.json();
          const result = data.chart?.result?.[0];
          const meta = result?.meta;
          const quotes = result?.indicators?.quote?.[0];

          if (!meta || !quotes) {
            this.logger.debug(`No data for ${symbol}`);
            continue;
          }

          const currentPrice = meta?.regularMarketPrice || quotes?.close?.[quotes.close.length - 1];
          const prevClose = meta?.previousClose;

          if (currentPrice && prevClose) {
            const change24h = currentPrice - prevClose;
            const changePercent24h = ((currentPrice - prevClose) / prevClose) * 100;

            this.currentPrices.set(symbol, currentPrice);

            const quoteData: Quote = {
              symbol,
              price: currentPrice,
              change24h,
              changePercent24h,
              timestamp: new Date(),
            };

            this.setPrice(quoteData);
            this.gateway.broadcastPrice(symbol, quoteData);

            await this.cachePriceSnapshot({
              symbol,
              price: currentPrice,
              change24h,
              changePercent24h,
              source: 'yahoo_finance',
              fetchedAt: new Date(),
            });
          }
        } catch (error) {
          this.logger.debug(`Failed to fetch ${symbol}: ${error}`);
        }
      }

      await this.rateLimitService.recordSuccess('yahoo_finance');
    } catch (error) {
      this.logger.error(`Failed to fetch CN stocks: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  onModuleDestroy() {
    if (this.priceInterval) {
      clearInterval(this.priceInterval);
    }
    if (this.stockPriceInterval) {
      clearInterval(this.stockPriceInterval);
    }
  }

  subscribe(symbol: string) {
    this.subscriptions.add(symbol);
    this.logger.debug(`Subscription added: ${symbol}`);

    const cached = this.getPrice(symbol);
    if (cached) {
      this.gateway.broadcastPrice(symbol, cached);
    }
  }

  unsubscribe(symbol: string) {
    this.subscriptions.delete(symbol);
    this.logger.debug(`Subscription removed: ${symbol}`);
  }

  getSubscriptions(): string[] {
    return Array.from(this.subscriptions);
  }

  addWsClient(client: any) {
    this.wsClients.add(client);
  }

  removeWsClient(client: any) {
    this.wsClients.delete(client);
  }

  broadcastToClients(event: string, data: any) {
    this.wsClients.forEach((client) => {
      try {
        client.emit(event, data);
      } catch (error) {
        this.logger.error(`Error broadcasting to client:`, error);
      }
    });
  }

  setPrice(quote: Quote, ttlMs: number = 120000) {
    this.priceCache.set(quote.symbol, {
      data: quote,
      expires: Date.now() + ttlMs,
    });

    this.broadcastToClients('price', quote);
  }

  getPrice(symbol: string): Quote | null {
    const cached = this.priceCache.get(symbol);
    if (!cached) return null;

    if (Date.now() > cached.expires) {
      this.priceCache.delete(symbol);
      return null;
    }

    return cached.data;
  }

  async getHistoricalData(symbol: string, timeframe: string, start: Date, end: Date) {
    return prisma.marketData.findMany({
      where: {
        symbol,
        time: { gte: start, lte: end },
      },
      orderBy: { time: 'asc' },
    });
  }

  async getLatestQuote(symbols: string[]): Promise<Quote[]> {
    const quotes: Quote[] = [];
    const symbolsToFetch: string[] = [];

    for (const symbol of symbols) {
      const quote = this.getPrice(symbol);
      if (quote) {
        quotes.push(quote);
      } else {
        symbolsToFetch.push(symbol);
      }
    }

    if (symbolsToFetch.length > 0) {
      try {
        const fetchedQuotes = await this.fetchSymbolsOnDemand(symbolsToFetch);
        for (const quote of fetchedQuotes) {
          quotes.push(quote);
          this.setPrice(quote);
        }
      } catch (error) {
        this.logger.error(`Failed to fetch on-demand quotes: ${error}`);
      }
    }

    return quotes;
  }

  private async fetchSymbolsOnDemand(symbols: string[]): Promise<Quote[]> {
    const quotes: Quote[] = [];

    for (const symbol of symbols) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        const response = await fetch(
          `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=1d`,
          { signal: controller.signal }
        );
        clearTimeout(timeoutId);

        if (!response.ok) {
          this.logger.debug(`Failed to fetch ${symbol}: HTTP ${response.status}`);
          continue;
        }

        const data: any = await response.json();
        const result = data.chart?.result?.[0];
        const meta = result?.meta;
        const quotesData = result?.indicators?.quote?.[0];

        if (!meta || !quotesData) {
          this.logger.debug(`No data for ${symbol}`);
          continue;
        }

        const currentPrice = meta?.regularMarketPrice || quotesData?.close?.[quotesData.close.length - 1];
        const prevClose = meta?.previousClose;

        if (currentPrice) {
          const prevClosePrice = prevClose || currentPrice;
          const change24h = currentPrice - prevClosePrice;
          const changePercent24h = ((currentPrice - prevClosePrice) / prevClosePrice) * 100;

          quotes.push({
            symbol,
            price: currentPrice,
            change24h,
            changePercent24h,
            timestamp: new Date(),
          });
        }
      } catch (error) {
        this.logger.debug(`Failed to fetch ${symbol}: ${error}`);
      }
    }

    return quotes;
  }

  async saveMarketData(data: {
    time: Date;
    symbol: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    source: string;
  }) {
    return prisma.marketData.create({
      data,
    });
  }

  async cachePriceSnapshot(snapshot: PriceSnapshotDto): Promise<void> {
    return this.cacheService.cachePriceSnapshot(snapshot);
  }

  async getQuoteSmart(symbol: string, maxAgeSeconds = 60): Promise<Quote | null> {
    const cached = await this.cacheService.getLatestCachedPrice(symbol, maxAgeSeconds);
    if (cached) {
      return {
        symbol: cached.symbol,
        price: cached.price,
        change24h: cached.change24h ?? undefined,
        changePercent24h: cached.changePercent24h ?? undefined,
        timestamp: cached.fetchedAt,
      };
    }

    const memCached = this.getPrice(symbol);
    if (memCached) {
      return memCached;
    }

    return null;
  }

  async getQuotesSmart(symbols: string[], maxAgeSeconds = 60): Promise<Quote[]> {
    const result: Quote[] = [];

    const dbCached = await this.cacheService.getLatestCachedPrices(symbols, maxAgeSeconds);
    const cachedSymbols = Array.from(dbCached.keys());

    for (const [symbol, cached] of dbCached) {
      result.push({
        symbol: cached.symbol,
        price: cached.price,
        change24h: cached.change24h ?? undefined,
        changePercent24h: cached.changePercent24h ?? undefined,
        timestamp: cached.fetchedAt,
      });
    }

    const missingSymbols = symbols.filter((s) => !cachedSymbols.includes(s));
    if (missingSymbols.length > 0) {
      const freshQuotes = await this.getLatestQuote(missingSymbols);
      result.push(...freshQuotes);
    }

    return result;
  }
}

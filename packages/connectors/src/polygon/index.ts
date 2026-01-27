import { BaseBrokerConnector, RateLimit } from "../base";
import {
  BrokerConnector,
  BrokerType,
  Balance,
  Position,
  Order,
  OrderRequest,
  OrderResult,
  AssetType,
  Currency,
  Quote,
  OHLCV,
} from "@investment-ai/shared";
import axios from "axios";

interface PolygonAggregatesResponse {
  ticker: string;
  queryCount: number;
  resultsCount: number;
  adjusted: boolean;
  results: Array<{
    v: number;     // volume
    vw: number;    // vwap
    o: number;     // open
    c: number;     // close
    h: number;     // high
    l: number;     // low
    t: number;     // timestamp
    n: number;     // number of trades
  }>;
  status: string;
  request_id: string;
}

interface PolygonQuoteResponse {
  ask: number;
  bid: number;
  last: {
    price: number;
    timestamp: number;
  };
}

interface PolygonTicker {
  ticker: string;
  name: string;
  market: string;
  locale: string;
  currency_name: string;
}

interface PolygonPreviousClose {
  ticker: string;
  close: number;
  high: number;
  low: number;
  open: number;
  timestamp: number;
}

/**
 * Polygon.io connector for US stock market data
 * Free tier: 5 API calls/minute
 */
export class PolygonConnector extends BaseBrokerConnector implements BrokerConnector {
  private readonly baseUrl = "https://api.polygon.io";
  private apiKey: string;
  private priceCache: Map<string, { price: number; change24h: number; timestamp: number }> = new Map();
  private readonly CACHE_TTL = 60000; // 1 minute cache

  constructor(apiKey: string) {
    super(BrokerType.POLYGON);
    this.apiKey = apiKey;
  }

  async connect(credentials?: Record<string, string>): Promise<void> {
    // Test connection by fetching a valid ticker
    try {
      await this.getPreviousClose("AAPL");
      this.connected = true;
      console.log("Polygon.io connector connected");
    } catch (error) {
      this.connected = false;
      throw new Error(`Failed to connect to Polygon.io: ${error}`);
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.priceCache.clear();
    console.log("Polygon.io connector disconnected");
  }

  // Not implemented for Polygon (market data only)
  async getAccountBalance(): Promise<Balance[]> {
    throw new Error("Polygon.io is market-data only, cannot fetch account balances");
  }

  async getOpenPositions(): Promise<Position[]> {
    throw new Error("Polygon.io is market-data only, cannot fetch positions");
  }

  async getOrderHistory(): Promise<Order[]> {
    throw new Error("Polygon.io is market-data only, cannot fetch orders");
  }

  async placeOrder(): Promise<OrderResult> {
    throw new Error("Polygon.io is market-data only, cannot place orders");
  }

  async cancelOrder(): Promise<boolean> {
    throw new Error("Polygon.io is market-data only, cannot cancel orders");
  }

  async modifyOrder(): Promise<OrderResult> {
    throw new Error("Polygon.io is market-data only, cannot modify orders");
  }

  subscribeToPrices(symbols: string[], callback: (quote: Quote) => void): void {
    // Polygon free tier doesn't support WebSocket, using polling
    this.addSubscriptions(symbols);
    symbols.forEach((symbol) => this.addPriceCallback(symbol, callback));

    // Poll every 30 seconds for free tier compliance
    if (this.getSubscriptions().length === symbols.length) {
      this.startPolling();
    }
  }

  unsubscribeFromPrices(symbols: string[]): void {
    this.removeSubscriptions(symbols);
    symbols.forEach((symbol) => this.removePriceCallback(symbol, () => {}));
  }

  @RateLimit({ maxRequests: 5, perMilliseconds: 60000 })
  async getCurrentPrice(symbol: string): Promise<number> {
    const cached = this.priceCache.get(symbol);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
      return cached.price;
    }

    const data = await this.getPreviousClose(symbol);
    return data.close;
  }

  async getHistoricalData(
    symbol: string,
    timeframe: string,
    start: Date,
    end: Date
  ): Promise<OHLCV[]> {
    const timeframeMap: Record<string, string> = {
      "1m": "1/minute",
      "5m": "5/minute",
      "15m": "15/minute",
      "1h": "1/hour",
      "4h": "4/hour",
      "1d": "1/day",
    };

    const multiplier = timeframeMap[timeframe] || "1/hour";
    const startTime = start.getTime();
    const endTime = end.getTime();

    const response = await this.request<PolygonAggregatesResponse>(
      `/v2/aggs/ticker/${symbol}/range/${multiplier}/${startTime}/${endTime}`
    );

    if (!response.results) {
      return [];
    }

    return response.results.map((bar) => ({
      time: new Date(bar.t),
      open: bar.o,
      high: bar.h,
      low: bar.l,
      close: bar.c,
      volume: bar.v,
    }));
  }

  /**
   * Get current quote with 24h change
   * Uses previous close as baseline
   */
  async getQuote(symbol: string): Promise<Quote | null> {
    try {
      const cached = this.priceCache.get(symbol);
      const now = Date.now();

      if (cached && now - cached.timestamp < this.CACHE_TTL) {
        return {
          symbol,
          price: cached.price,
          change24h: cached.change24h,
          changePercent24h: (cached.change24h / (cached.price - cached.change24h)) * 100,
          timestamp: new Date(cached.timestamp),
        };
      }

      // Get previous day close for 24h change calculation
      const prevCloseData = await this.getPreviousClose(symbol);

      // For current price, previous close is the baseline for free tier
      // In production, you'd use real-time snapshot
      const currentPrice = prevCloseData.close;
      const change24h = currentPrice - prevCloseData.open;
      const changePercent24h = ((currentPrice - prevCloseData.open) / prevCloseData.open) * 100;

      this.priceCache.set(symbol, {
        price: currentPrice,
        change24h,
        timestamp: now,
      });

      return {
        symbol,
        price: currentPrice,
        change24h,
        changePercent24h,
        timestamp: new Date(),
      };
    } catch (error) {
      console.error(`Error fetching quote for ${symbol}:`, error);
      return null;
    }
  }

  /**
   * Get multiple quotes at once
   */
  async getQuotes(symbols: string[]): Promise<Quote[]> {
    const quotes: Quote[] = [];

    for (const symbol of symbols) {
      const quote = await this.getQuote(symbol);
      if (quote) {
        quotes.push(quote);
      }
      // Small delay to respect rate limits
      await this.delay(200);
    }

    return quotes;
  }

  // =====================================================
  // Private Methods
  // =====================================================

  private async getPreviousClose(symbol: string): Promise<PolygonPreviousClose> {
    return this.request<PolygonPreviousClose>(
      `/v2/aggs/ticker/${symbol}/prev`
    );
  }

  private async request<T>(endpoint: string): Promise<T> {
    const url = `${this.baseUrl}${endpoint}?apiKey=${this.apiKey}`;
    const response = await axios.get(url, { timeout: 10000 });

    if (response.data.status === "ERROR" || !response.data) {
      throw new Error(`Polygon.io API error: ${JSON.stringify(response.data)}`);
    }

    return response.data;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private pollingInterval?: NodeJS.Timeout;

  private startPolling() {
    if (this.pollingInterval) return;

    // Poll every 30 seconds (within free tier limits)
    this.pollingInterval = setInterval(async () => {
      const symbols = this.getSubscriptions();
      for (const symbol of symbols) {
        try {
          const quote = await this.getQuote(symbol);
          if (quote) {
            this.emitPriceUpdate(quote);
          }
        } catch (error) {
          console.error(`Error polling ${symbol}:`, error);
        }
      }
    }, 30000);
  }

  private stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = undefined;
    }
  }
}

export * from "@investment-ai/shared";

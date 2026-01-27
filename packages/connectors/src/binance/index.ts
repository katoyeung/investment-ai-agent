import { BaseBrokerConnector, RateLimit } from "../base";
import {
  BrokerConnector,
  BrokerType,
  Balance,
  Position,
  Order,
  OrderRequest,
  OrderResult,
  OrderSide,
  OrderType,
  OrderStatus,
  AssetType,
  Currency,
  Quote,
  OHLCV,
} from "@investment-ai/shared";
import crypto from "crypto";
import WebSocket from "ws";
import axios from "axios";

interface BinanceCredentials {
  apiKey: string;
  apiSecret: string;
}

interface BinanceAccountInfo {
  balances: Array<{ asset: string; free: string; locked: string }>;
}

interface BinanceOrderResponse {
  symbol: string;
  orderId: number;
  clientOrderId: string;
  transactTime: number;
  price: string;
  origQty: string;
  executedQty: string;
  status: string;
  side: string;
  type: string;
}

interface BinanceTicker {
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

interface BinanceKline {
  openTime: number;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
  closeTime: number;
}

interface BinanceFuturesPosition {
  symbol: string;
  positionAmt: string;
  entryPrice: string;
  markPrice: string;
  unRealizedProfit: string;
  liquidationPrice: string;
  leverage: string;
  maxNotionalValue: string;
  marginType: string;
  isolated: boolean;
  positionSide: string;
  notional: string;
  isolatedWallet: string;
  updateTime: number;
}

/**
 * Binance connector implementation
 * Supports both spot and futures trading
 */
export class BinanceConnector extends BaseBrokerConnector implements BrokerConnector {
  private baseUrl: string;
  private readonly futuresBaseUrl: string;
  private readonly wsUrl = "https://stream.binance.com:9443";
  private credentials?: BinanceCredentials;
  private ws: WebSocket | null = null;
  private wsPingInterval: NodeJS.Timeout | null = null;

  constructor(testnet = false) {
    super(BrokerType.BINANCE);
    this.baseUrl = testnet ? "https://testnet.binance.vision" : "https://api.binance.com";
    this.futuresBaseUrl = testnet ? "https://testnet.binancefuture.com" : "https://fapi.binance.com";
  }

  async connect(credentials: Record<string, string>): Promise<void> {
    this.credentials = {
      apiKey: credentials.apiKey,
      apiSecret: credentials.apiSecret,
    };

    // Test connection
    try {
      await this.getAccountBalance();
      this.connected = true;
      console.log("Binance connector connected");
    } catch (error) {
      this.connected = false;
      throw new Error(`Failed to connect to Binance: ${error}`);
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (this.wsPingInterval) {
      clearInterval(this.wsPingInterval);
      this.wsPingInterval = null;
    }
    console.log("Binance connector disconnected");
  }

  @RateLimit({ maxRequests: 1200, perMilliseconds: 60000 })
  async getAccountBalance(): Promise<Balance[]> {
    if (!this.credentials) throw new Error("Not connected");

    const response = await this.signedRequest<BinanceAccountInfo>("/api/v3/account");
    const balances: Balance[] = [];

    for (const b of response.balances) {
      const total = parseFloat(b.free) + parseFloat(b.locked);
      if (total > 0) {
        balances.push({
          currency: this.mapCurrency(b.asset),
          available: parseFloat(b.free),
          locked: parseFloat(b.locked),
          total,
        });
      }
    }

    return balances;
  }

  /**
   * Get wallet balance overview across all wallet types
   * Uses /sapi/v1/asset/wallet/balance endpoint
   * Returns total balance (in quote asset) for each wallet type
   */
  async getWalletBalanceOverview(quoteAsset: string = "USDT"): Promise<Array<{ walletName: string; balance: number; activate: boolean }>> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      const params: Record<string, string> = {};
      if (quoteAsset) {
        params.quoteAsset = quoteAsset;
      }

      const response = await this.signedRequest<
        Array<{ walletName: string; balance: string; activate: boolean }>
      >("/sapi/v1/asset/wallet/balance", params);

      return response.map((wallet) => ({
        walletName: wallet.walletName,
        balance: parseFloat(wallet.balance) || 0,
        activate: wallet.activate,
      }));
    } catch (error) {
      console.warn("Failed to fetch wallet balance overview:", error);
      return [];
    }
  }

  async getOpenPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    // Fetch positions from all wallet types
    const [spotPositions, futuresPositions, coinFuturesPositions, marginPositions, isolatedMarginPositions] = await Promise.allSettled([
      this.getSpotPositions(),
      this.getFuturesPositions(),
      this.getCoinFuturesPositions(),
      this.getCrossMarginPositions(),
      this.getIsolatedMarginPositions(),
    ]);

    const allPositions: Position[] = [];

    // Add spot positions (these have priority - no deduplication needed)
    if (spotPositions.status === 'fulfilled') {
      allPositions.push(...spotPositions.value.filter(p => p.quantity > 0));
    }

    // Add USDⓈ-M futures positions (unique symbols)
    if (futuresPositions.status === 'fulfilled') {
      const spotSymbols = new Set(allPositions.map(p => p.symbol));
      futuresPositions.value
        .filter(p => p.quantity > 0 && !spotSymbols.has(p.symbol))
        .forEach(p => allPositions.push(p));
    }

    // Add COIN-M futures positions (unique symbols)
    if (coinFuturesPositions.status === 'fulfilled') {
      const existingSymbols = new Set(allPositions.map(p => p.symbol));
      coinFuturesPositions.value
        .filter(p => p.quantity > 0 && !existingSymbols.has(p.symbol))
        .forEach(p => allPositions.push(p));
    }

    // Add cross margin positions (only if not already in spot)
    if (marginPositions.status === 'fulfilled') {
      const existingSymbols = new Set(allPositions.map(p => p.symbol));
      marginPositions.value
        .filter(p => p.quantity > 0 && !existingSymbols.has(p.symbol))
        .forEach(p => allPositions.push(p));
    }

    // Add isolated margin positions (unique symbols)
    if (isolatedMarginPositions.status === 'fulfilled') {
      const existingSymbols = new Set(allPositions.map(p => p.symbol));
      isolatedMarginPositions.value
        .filter(p => p.quantity > 0 && !existingSymbols.has(p.symbol))
        .forEach(p => allPositions.push(p));
    }

    return allPositions;
  }

  async getOrderHistory(options?: {
    limit?: number;
    symbol?: string;
  }): Promise<Order[]> {
    if (!this.credentials) throw new Error("Not connected");

    const params: Record<string, string> = {};
    if (options?.symbol) params.symbol = options.symbol;
    if (options?.limit) params.limit = String(options.limit);

    const response = await this.signedRequest<BinanceOrderResponse[]>("/api/v3/allOrders", params);

    return response.map((o) => this.mapOrder(o));
  }

  @RateLimit({ maxRequests: 100, perMilliseconds: 60000 })
  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    if (!this.credentials) throw new Error("Not connected");

    const params: Record<string, string> = {
      symbol: order.symbol,
      side: order.side,
      type: order.type,
      quantity: String(order.quantity),
    };

    if (order.price) params.price = String(order.price);
    if (order.stopPrice) {
      params.stopPrice = String(order.stopPrice);
    }

    const response = await this.signedRequest<BinanceOrderResponse>("/api/v3/order", params, "POST");

    return {
      orderId: String(response.orderId),
      status: this.mapOrderStatus(response.status),
      filledQuantity: parseFloat(response.executedQty),
      avgFillPrice: parseFloat(response.price || "0"),
    };
  }

  async cancelOrder(orderId: string): Promise<boolean> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      await this.signedRequest(`/api/v3/order`, { orderId }, "DELETE");
      return true;
    } catch (error) {
      console.error("Failed to cancel order:", error);
      return false;
    }
  }

  async modifyOrder(orderId: string, changes: Partial<OrderRequest>): Promise<OrderResult> {
    // Binance doesn't support modify, cancel and re-create
    await this.cancelOrder(orderId);
    if (changes.symbol && changes.side && changes.type && changes.quantity) {
      const order: OrderRequest = {
        symbol: changes.symbol,
        side: changes.side,
        type: changes.type,
        quantity: changes.quantity,
        broker: this.broker,
        price: changes.price,
        stopPrice: changes.stopPrice,
        timeInForce: changes.timeInForce,
      };
      return this.placeOrder(order);
    }
    throw new Error("Invalid order changes");
  }

  subscribeToPrices(symbols: string[], callback: (quote: Quote) => void): void {
    this.addSubscriptions(symbols);
    symbols.forEach((symbol) => this.addPriceCallback(symbol, callback));

    if (!this.ws) {
      this.connectWebSocket();
    }
  }

  unsubscribeFromPrices(symbols: string[]): void {
    this.removeSubscriptions(symbols);
    symbols.forEach((symbol) => {
      this.removePriceCallback(symbol, () => {});
    });
  }

  async getCurrentPrice(symbol: string): Promise<number> {
    const response = await this.publicRequest<BinanceTicker>(`/api/v3/ticker/price?symbol=${symbol}`);
    return parseFloat(response.price);
  }

  /**
   * Binance Earn product prefixes and their mappings
   * These prefixes indicate the asset is locked/staked in an Earn product
   * The price should come from the underlying asset
   */
  private readonly EARN_PRODUCT_PREFIXES: Record<string, string> = {
    // Launchpool - stake assets to earn new tokens
    LD: 'Launchpool',
    // Staking - stake PoS assets to earn staking rewards
    ST: 'Staking',
    // Wrapped Staking - wrapped staked tokens
    WST: 'Wrapped Staking',
    // Launchpad - token sale platform
    BLDT: 'Launchpad',
  };

  /**
   * Stablecoins that are pegged to $1 USD
   * These don't need price lookups - their value is always 1
   */
  private readonly STABLECOINS = new Set([
    'USDT', 'USDC', 'BUSD', 'DAI', 'TUSD', 'USDD', 'FDUSD', 'USD'
  ]);

  /**
   * Get the Earn product type for an asset
   * @param asset - The asset name (e.g., "LDSOL", "STETH")
   * @returns The product type or undefined if not an Earn product
   */
  private getEarnProductType(asset: string): string | undefined {
    for (const [prefix, type] of Object.entries(this.EARN_PRODUCT_PREFIXES)) {
      if (asset.startsWith(prefix)) {
        return type;
      }
    }
    return undefined;
  }

  /**
   * Normalize an asset name by removing Earn product prefixes
   * Maps staked/locked assets to their underlying tradeable asset
   * @param asset - The asset name (e.g., "LDSOL", "STETH", "BNB")
   * @returns The normalized underlying asset name
   */
  private normalizeAsset(asset: string): string {
    for (const [prefix] of Object.entries(this.EARN_PRODUCT_PREFIXES)) {
      if (asset.startsWith(prefix)) {
        const underlying = asset.substring(prefix.length);
        console.log(`Normalized Earn product: ${asset} (${prefix}) -> ${underlying}`);
        return underlying;
      }
    }
    return asset;
  }

  /**
   * Fetch current average prices for multiple symbols
   * Uses /api/v3/avgPrice endpoint which returns the average price over the last 5 minutes
   * Handles Earn product assets by mapping to the underlying asset for price lookup
   */
  async getCurrentPrices(symbols: string[]): Promise<Map<string, number>> {
    const prices = new Map<string, number>();

    // Fetch prices in parallel (max 5 concurrent requests to avoid rate limits)
    const batchSize = 5;
    for (let i = 0; i < symbols.length; i += batchSize) {
      const batch = symbols.slice(i, i + batchSize);
      const promises = batch.map(async (originalSymbol) => {
        try {
          const response = await this.publicRequest<{ price: string }>(
            `/api/v3/avgPrice?symbol=${originalSymbol}`
          );
          return { symbol: originalSymbol, price: parseFloat(response.price), error: null };
        } catch (error: any) {
          const errorMsg = error?.response?.data?.msg || error?.message || String(error);

          // If direct fetch fails, try to normalize the symbol
          // This handles Earn products (Launchpool, Staking, etc.)
          // e.g., LDSOLUSDT -> SOLUSDT, STETHUSDT -> ETHUSDT
          if (originalSymbol.endsWith('USDT') || originalSymbol.endsWith('BUSD') || originalSymbol.endsWith('BNB')) {
            // Extract the asset part (before USDT/BUSD/BNB)
            let quoteAsset: string;
            let assetPart: string;

            if (originalSymbol.endsWith('USDT')) {
              quoteAsset = 'USDT';
              assetPart = originalSymbol.substring(0, originalSymbol.length - 4);
            } else if (originalSymbol.endsWith('BUSD')) {
              quoteAsset = 'BUSD';
              assetPart = originalSymbol.substring(0, originalSymbol.length - 4);
            } else {
              quoteAsset = 'BNB';
              assetPart = originalSymbol.substring(0, originalSymbol.length - 3);
            }

            // Normalize the asset (remove Earn product prefixes)
            const normalizedAsset = this.normalizeAsset(assetPart);

            // Special case: if the normalized asset is a stablecoin, it's pegged to $1
            // e.g., LDUSDT -> USDT (value is 1), LDBUSD -> BUSD (value is 1)
            if (this.STABLECOINS.has(normalizedAsset)) {
              console.log(`Stablecoin detected: ${originalSymbol} -> ${normalizedAsset} = $1.00`);
              return { symbol: originalSymbol, price: 1.0, error: null };
            }

            const normalizedSymbol = `${normalizedAsset}${quoteAsset}`;

            // Only try if normalized symbol is different
            if (normalizedSymbol !== originalSymbol) {
              try {
                const fallbackResponse = await this.publicRequest<{ price: string }>(
                  `/api/v3/avgPrice?symbol=${normalizedSymbol}`
                );
                console.log(`Using underlying asset price: ${originalSymbol} -> ${normalizedSymbol} = ${fallbackResponse.price}`);
                return { symbol: originalSymbol, price: parseFloat(fallbackResponse.price), error: null };
              } catch (fallbackError: any) {
                console.warn(`Fallback price fetch failed for ${originalSymbol} (tried ${normalizedSymbol}): ${fallbackError?.response?.data?.msg || fallbackError?.message}`);
              }
            }
          }

          console.warn(`Failed to fetch price for ${originalSymbol}: ${errorMsg}`);
          return { symbol: originalSymbol, price: null, error: errorMsg };
        }
      });

      const results = await Promise.all(promises);
      for (const result of results) {
        if (result.price !== null) {
          prices.set(result.symbol, result.price);
        }
      }
    }

    return prices;
  }

  async getHistoricalData(
    symbol: string,
    timeframe: string,
    start: Date,
    end: Date
  ): Promise<OHLCV[]> {
    const intervalMap: Record<string, string> = {
      "1m": "1m",
      "5m": "5m",
      "15m": "15m",
      "1h": "1h",
      "4h": "4h",
      "1d": "1d",
    };

    const interval = intervalMap[timeframe] || "1h";
    const startTime = start.getTime();
    const endTime = end.getTime();

    const response = await this.publicRequest<BinanceKline[]>(
      `/api/v3/klines?symbol=${symbol}&interval=${interval}&startTime=${startTime}&endTime=${endTime}&limit=1000`
    );

    return response.map((k) => ({
      time: new Date(k.openTime),
      open: parseFloat(k.open),
      high: parseFloat(k.high),
      low: parseFloat(k.low),
      close: parseFloat(k.close),
      volume: parseFloat(k.volume),
    }));
  }

  // =====================================================
  // Private Methods
  // =====================================================

  private connectWebSocket() {
    const streams = this.getSubscriptions().map((s) => s.toLowerCase() + "@ticker");
    if (streams.length === 0) return;

    const url = `${this.wsUrl}/stream?streams=${streams.join("/")}`;
    this.ws = new WebSocket(url);

    this.ws.on("open", () => {
      console.log("Binance WebSocket connected");
    });

    this.ws.on("message", (data: Buffer) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.data && msg.data.e === "24hrTicker") {
          const ticker = msg.data;
          const quote: Quote = {
            symbol: ticker.s,
            price: parseFloat(ticker.c),
            bid: parseFloat(ticker.b),
            ask: parseFloat(ticker.a),
            volume: parseFloat(ticker.v),
            change24h: parseFloat(ticker.p),
            changePercent24h: parseFloat(ticker.P),
            timestamp: new Date(msg.data.E),
          };
          this.emitPriceUpdate(quote);
        }
      } catch (error) {
        console.error("Error parsing WebSocket message:", error);
      }
    });

    this.ws.on("close", () => {
      console.log("Binance WebSocket closed, reconnecting...");
      setTimeout(() => this.connectWebSocket(), 5000);
    });

    this.ws.on("error", (error) => {
      console.error("Binance WebSocket error:", error);
    });

    // Keep alive ping
    this.wsPingInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.ping();
      }
    }, 30000);
  }

  private async signedRequest<T>(
    endpoint: string,
    params: Record<string, string> = {},
    method: "GET" | "POST" | "DELETE" = "GET"
  ): Promise<T> {
    if (!this.credentials) throw new Error("Not connected");

    const queryString = new URLSearchParams(params).toString();
    const timestamp = Date.now();
    const signature = crypto
      .createHmac("sha256", this.credentials.apiSecret)
      .update(queryString + "&timestamp=" + timestamp)
      .digest("hex");

    const url = `${this.baseUrl}${endpoint}?${queryString}&timestamp=${timestamp}&signature=${signature}`;

    const response = await axios({
      method,
      url,
      headers: { "X-MBX-APIKEY": this.credentials.apiKey },
    });

    return response.data;
  }

  private async publicRequest<T>(endpoint: string): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const response = await axios.get(url);
    return response.data;
  }

  private mapOrder(response: BinanceOrderResponse): Order {
    return {
      id: String(response.orderId),
      broker: this.broker,
      symbol: response.symbol,
      side: response.side === "BUY" ? OrderSide.BUY : OrderSide.SELL,
      type: this.mapOrderType(response.type),
      quantity: parseFloat(response.origQty),
      price: parseFloat(response.price || "0"),
      stopPrice: undefined,
      status: this.mapOrderStatus(response.status),
      filledQuantity: parseFloat(response.executedQty),
      avgFillPrice: parseFloat(response.price || "0"),
      createdAt: new Date(response.transactTime),
      updatedAt: new Date(response.transactTime),
    };
  }

  private mapOrderType(type: string): OrderType {
    const map: Record<string, OrderType> = {
      MARKET: OrderType.MARKET,
      LIMIT: OrderType.LIMIT,
      STOP_LOSS_LIMIT: OrderType.STOP_LIMIT,
      TAKE_PROFIT_LIMIT: OrderType.TAKE_PROFIT,
    };
    return map[type] || OrderType.LIMIT;
  }

  private mapOrderStatus(status: string): OrderStatus {
    const map: Record<string, OrderStatus> = {
      NEW: OrderStatus.PENDING,
      PARTIALLY_FILLED: OrderStatus.PARTIALLY_FILLED,
      FILLED: OrderStatus.FILLED,
      CANCELED: OrderStatus.CANCELLED,
      REJECTED: OrderStatus.REJECTED,
      EXPIRED: OrderStatus.EXPIRED,
    };
    return map[status] || OrderStatus.PENDING;
  }

  private mapCurrency(asset: string): Currency {
    const map: Record<string, Currency> = {
      USDT: Currency.USDT,
      USD: Currency.USD,
      BUSD: Currency.USDT,
    };
    return map[asset] || (asset as any);
  }

  /**
   * Fetch spot positions from account balances
   * Converts non-zero balances to Position format
   */
  /**
   * Fetch Spot positions using /sapi/v1/asset/getUserAsset
   * This is a unified endpoint that returns user assets for a specific wallet type
   */
  private async getSpotPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      const response = await this.signedRequest<
        Array<{ asset: string; free: string; locked: string; freeze: string; withdrawing: string; btcValuation: string }>
      >("/sapi/v1/asset/getUserAsset", { type: "SPOT" });

      const positions: Position[] = [];

      // Filter for non-zero balances
      for (const balance of response) {
        const total = parseFloat(balance.free) + parseFloat(balance.locked);
        if (total > 0) {
          // Normalize the asset to get the underlying tradeable symbol
          // e.g., LDSOL -> SOL, STETH -> ETH
          const normalizedAsset = this.normalizeAsset(balance.asset);
          const isEarnProduct = normalizedAsset !== balance.asset;
          const earnProductType = this.getEarnProductType(balance.asset);

          // Skip plain stablecoins (not Earn products) - these are just cash balances
          // But DO include Earn products that wrap stablecoins (e.g., LDUSDT, LDBUSD)
          if (this.STABLECOINS.has(balance.asset) && !isEarnProduct) {
            continue;
          }

          // Build metadata object, only including defined values
          const metadata: Record<string, string | number | boolean> = {
            walletType: "SPOT",
            originalAsset: balance.asset,
            underlyingAsset: normalizedAsset,
            isEarnProduct,
          };
          if (earnProductType) {
            metadata.earnProductType = earnProductType;
          }
          if (this.STABLECOINS.has(normalizedAsset)) {
            metadata.isStablecoin = true;
          }

          positions.push({
            id: `spot_${balance.asset}`,
            broker: this.broker,
            assetType: AssetType.CRYPTO,
            symbol: `${balance.asset}USDT`,
            quantity: total,
            avgCost: undefined,
            currency: Currency.USDT,
            createdAt: new Date(),
            updatedAt: new Date(),
            metadata,
          });
        }
      }

      return positions;
    } catch (error) {
      console.warn("Failed to fetch spot positions:", error);
      return [];
    }
  }

  /**
   * Fetch futures positions from /fapi/v2/positionRisk endpoint
   * Filters for positions with non-zero amounts
   */
  private async getFuturesPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      const response = await this.signedFuturesRequest<BinanceFuturesPosition[]>("/fapi/v2/positionRisk");

      // Filter for positions with non-zero amounts
      const nonZeroPositions = response.filter((pos) => parseFloat(pos.positionAmt) !== 0);

      return nonZeroPositions.map((pos) => ({
        id: `futures_${pos.symbol}_${pos.positionSide}`,
        broker: this.broker,
        assetType: AssetType.FUTURE,
        symbol: pos.symbol,
        quantity: parseFloat(pos.positionAmt),
        avgCost: parseFloat(pos.entryPrice),
        currency: Currency.USDT,
        createdAt: new Date(pos.updateTime),
        updatedAt: new Date(pos.updateTime),
        metadata: {
          positionSide: pos.positionSide,
          leverage: pos.leverage,
          unrealizedProfit: pos.unRealizedProfit,
          liquidationPrice: pos.liquidationPrice,
          markPrice: pos.markPrice,
          notional: pos.notional,
          isolated: pos.isolated,
          marginType: pos.marginType,
        },
      }));
    } catch (error) {
      // If futures API fails, log and return empty array
      console.warn("Failed to fetch futures positions:", error);
      return [];
    }
  }

  /**
   * Fetch COIN-M Futures positions (coin-margined delivery futures)
   * Uses dapi (delivery) endpoint for coin-margined futures
   */
  private async getCoinFuturesPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      const response = await this.signedDeliveryRequest<BinanceFuturesPosition[]>("/dapi/v1/positionRisk");

      // Filter for positions with non-zero amounts
      const nonZeroPositions = response.filter((pos) => parseFloat(pos.positionAmt) !== 0);

      return nonZeroPositions.map((pos) => ({
        id: `delivery_${pos.symbol}_${pos.positionSide}`,
        broker: this.broker,
        assetType: AssetType.FUTURE,
        symbol: pos.symbol,
        quantity: parseFloat(pos.positionAmt),
        avgCost: parseFloat(pos.entryPrice),
        currency: Currency.USDT, // COIN-M futures use coin as margin
        createdAt: new Date(pos.updateTime),
        updatedAt: new Date(pos.updateTime),
        metadata: {
          positionSide: pos.positionSide,
          leverage: pos.leverage,
          unrealizedProfit: pos.unRealizedProfit,
          liquidationPrice: pos.liquidationPrice,
          markPrice: pos.markPrice,
          notional: pos.notional,
          isolated: pos.isolated,
          marginType: pos.marginType,
          walletType: "COIN-M",
        },
      }));
    } catch (error) {
      console.warn("Failed to fetch COIN-M futures positions:", error);
      return [];
    }
  }

  /**
   * Fetch Cross Margin positions using /sapi/v1/asset/getUserAsset
   * This is a unified endpoint that returns user assets for a specific wallet type
   */
  private async getCrossMarginPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      const response = await this.signedRequest<
        Array<{ asset: string; free: string; locked: string; freeze: string; withdrawing: string; btcValuation: string }>
      >("/sapi/v1/asset/getUserAsset", { type: "MARGIN" });

      const positions: Position[] = [];

      for (const asset of response) {
        const total = parseFloat(asset.free) + parseFloat(asset.locked);
        if (total > 0) {
          // Normalize the asset to get the underlying tradeable symbol
          const normalizedAsset = this.normalizeAsset(asset.asset);
          const isEarnProduct = normalizedAsset !== asset.asset;
          const earnProductType = this.getEarnProductType(asset.asset);

          // Skip plain stablecoins (not Earn products) - these are just margin collateral
          // But DO include Earn products that wrap stablecoins (e.g., LDUSDT, LDBUSD)
          if (this.STABLECOINS.has(asset.asset) && !isEarnProduct) {
            continue;
          }

          // Build metadata object, only including defined values
          const metadata: Record<string, string | number | boolean> = {
            walletType: "CROSS_MARGIN",
            originalAsset: asset.asset,
            underlyingAsset: normalizedAsset,
            isEarnProduct,
          };
          if (earnProductType) {
            metadata.earnProductType = earnProductType;
          }
          if (this.STABLECOINS.has(normalizedAsset)) {
            metadata.isStablecoin = true;
          }

          positions.push({
            id: `cross_margin_${asset.asset}`,
            broker: this.broker,
            assetType: AssetType.MARGIN,
            symbol: `${asset.asset}USDT`,
            quantity: total,
            avgCost: undefined,
            currency: Currency.USDT,
            createdAt: new Date(),
            updatedAt: new Date(),
            metadata,
          });
        }
      }

      return positions;
    } catch (error) {
      console.warn("Failed to fetch cross margin positions:", error);
      return [];
    }
  }

  /**
   * Fetch Isolated Margin positions
   */
  private async getIsolatedMarginPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      const response = await this.signedRequest<{
        assets: Array<{
          symbol: string;
          baseAsset: { asset: string; borrowed: string; free: string; locked: string; };
          quoteAsset: { asset: string; borrowed: string; free: string; locked: string; };
        }>
      }>("/sapi/v1/margin/isolated/account");

      const positions: Position[] = [];
      for (const pair of response.assets) {
        const baseQty = parseFloat(pair.baseAsset.free) + parseFloat(pair.baseAsset.borrowed);
        if (baseQty !== 0) {
          positions.push({
            id: `isolated_margin_${pair.symbol}_BASE`,
            broker: this.broker,
            assetType: AssetType.MARGIN,
            symbol: pair.symbol,
            quantity: baseQty,
            avgCost: undefined,
            currency: Currency.USDT,
            createdAt: new Date(),
            updatedAt: new Date(),
            metadata: {
              walletType: "ISOLATED_MARGIN",
              assetSide: "BASE",
              borrowed: pair.baseAsset.borrowed,
              free: pair.baseAsset.free,
              locked: pair.baseAsset.locked,
            },
          });
        }
      }

      return positions;
    } catch (error) {
      console.warn("Failed to fetch isolated margin positions:", error);
      return [];
    }
  }

  /**
   * Make signed requests to Binance Delivery API (COIN-M Futures)
   */
  private async signedDeliveryRequest<T>(
    endpoint: string,
    params: Record<string, string> = {},
    method: "GET" | "POST" | "DELETE" = "GET"
  ): Promise<T> {
    if (!this.credentials) throw new Error("Not connected");

    const queryString = new URLSearchParams(params).toString();
    const timestamp = Date.now();
    const signature = crypto
      .createHmac("sha256", this.credentials.apiSecret)
      .update(queryString + "&timestamp=" + timestamp)
      .digest("hex");

    const url = `https://dapi.binance.com${endpoint}?${queryString}&timestamp=${timestamp}&signature=${signature}`;

    const response = await axios({
      method,
      url,
      headers: { "X-MBX-APIKEY": this.credentials.apiKey },
    });

    return response.data;
  }

  /**
   * Make signed requests to Binance Futures API
   * Uses HMAC SHA256 signature for authentication
   */
  private async signedFuturesRequest<T>(
    endpoint: string,
    params: Record<string, string> = {},
    method: "GET" | "POST" | "DELETE" = "GET"
  ): Promise<T> {
    if (!this.credentials) throw new Error("Not connected");

    const queryString = new URLSearchParams(params).toString();
    const timestamp = Date.now();
    const signature = crypto
      .createHmac("sha256", this.credentials.apiSecret)
      .update(queryString + "&timestamp=" + timestamp)
      .digest("hex");

    const url = `${this.futuresBaseUrl}${endpoint}?${queryString}&timestamp=${timestamp}&signature=${signature}`;

    const response = await axios({
      method,
      url,
      headers: { "X-MBX-APIKEY": this.credentials.apiKey },
    });

    return response.data;
  }
}

export * from "@investment-ai/shared";

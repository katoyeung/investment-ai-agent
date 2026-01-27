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

interface BitgetCredentials {
  apiKey: string;
  apiSecret: string;
  passphrase: string;
}

interface BitgetBalance {
  coin: string;
  available: string;
  frozen: string;
  usdValue: string;
}

interface BitgetPosition {
  symbol: string;
  holdVol: string;
  openPriceAvg: string;
  unrealizedPL: string;
}

interface BitgetOrder {
  orderId: string;
  symbol: string;
  side: string;
  orderType: string;
  filledQty: string;
  priceAvg: string;
  state: string;
}

interface BitgetTicker {
  symbol: string;
  lastPr: string;
  bidPr: string;
  askPr: string;
  vol24h: string;
  open24h: string;
}

interface BitgetCandle {
  ts: string;
  o: string;
  h: string;
  l: string;
  c: string;
  vol: string;
}

/**
 * Bitget connector implementation
 * Supports spot, futures, and copy trading
 */
export class BitgetConnector extends BaseBrokerConnector implements BrokerConnector {
  private readonly baseUrl = "https://api.bitget.com";
  private readonly wsUrl = "wss://ws.bitget.com/spot/v1/stream";
  private credentials?: BitgetCredentials;
  private ws: WebSocket | null = null;

  constructor(testnet = false) {
    super(BrokerType.BITGET);
    if (testnet) {
      // Use testnet
    }
  }

  async connect(credentials: Record<string, string>): Promise<void> {
    this.credentials = {
      apiKey: credentials.apiKey,
      apiSecret: credentials.apiSecret,
      passphrase: credentials.passphrase,
    };

    try {
      await this.getAccountBalance();
      this.connected = true;
      console.log("Bitget connector connected");
    } catch (error) {
      this.connected = false;
      throw new Error(`Failed to connect to Bitget: ${error}`);
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    console.log("Bitget connector disconnected");
  }

  @RateLimit({ maxRequests: 600, perMilliseconds: 60000 })
  async getAccountBalance(): Promise<Balance[]> {
    if (!this.credentials) throw new Error("Not connected");

    const response = await this.signRequest("/api/spot/v1/account/assets");
    const balances: Balance[] = [];

    for (const b of (response.data?.usdtList || []) as BitgetBalance[]) {
      const total = parseFloat(b.available) + parseFloat(b.frozen);
      if (total > 0) {
        balances.push({
          currency: this.mapCurrency(b.coin),
          available: parseFloat(b.available),
          locked: parseFloat(b.frozen),
          total,
        });
      }
    }

    return balances;
  }

  async getOpenPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    const response = await this.signRequest("/api/mix/v1/position/holdPosition");
    const positions: Position[] = [];

    for (const pos of (response.data || []) as BitgetPosition[]) {
      const qty = Math.abs(parseFloat(pos.holdVol));
      if (qty > 0) {
        positions.push({
          id: pos.symbol,
          broker: this.broker,
          assetType: AssetType.CRYPTO,
          symbol: pos.symbol,
          quantity: qty,
          avgCost: parseFloat(pos.openPriceAvg),
          currency: Currency.USDT,
          marketValue: 0,
          unrealizedPnL: parseFloat(pos.unrealizedPL),
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
    }

    return positions;
  }

  async getOrderHistory(options?: {
    limit?: number;
    symbol?: string;
  }): Promise<Order[]> {
    if (!this.credentials) throw new Error("Not connected");

    const params: Record<string, string> = {};
    if (options?.limit) params.limit = String(options.limit);

    const response = await this.signRequest("/api/spot/v1/order/history", params);

    const orders: Order[] = [];

    for (const o of (response.data?.orderList || []) as BitgetOrder[]) {
      orders.push({
        id: o.orderId,
        broker: this.broker,
        symbol: o.symbol,
        side: o.side === "buy" ? OrderSide.BUY : OrderSide.SELL,
        type: this.mapOrderType(o.orderType),
        quantity: 0,
        price: 0,
        status: this.mapOrderStatus(o.state),
        filledQuantity: parseFloat(o.filledQty || "0"),
        avgFillPrice: parseFloat(o.priceAvg || "0"),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    return orders;
  }

  @RateLimit({ maxRequests: 100, perMilliseconds: 60000 })
  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    if (!this.credentials) throw new Error("Not connected");

    const body: {
      symbol: string;
      side: OrderSide;
      type: string;
      quantity: string;
      force: string;
      price?: string;
    } = {
      symbol: order.symbol,
      side: order.side,
      type: order.type === OrderType.MARKET ? "market" : "limit",
      quantity: String(order.quantity),
      force: "normal",
    };

    if (order.price && order.type !== OrderType.MARKET) {
      body.price = String(order.price);
    }

    const response = await this.signRequest("/api/spot/v1/order/place", {}, body, "POST");

    if (response.code !== "00000") {
      throw new Error(`Bitget order failed: ${response.msg}`);
    }

    return {
      orderId: response.data.orderId,
      status: OrderStatus.PENDING,
      filledQuantity: 0,
      avgFillPrice: 0,
    };
  }

  async cancelOrder(orderId: string): Promise<boolean> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      await this.signRequest("/api/spot/v1/order/cancel", {}, { orderId }, "POST");
      return true;
    } catch (error) {
      console.error("Failed to cancel Bitget order:", error);
      return false;
    }
  }

  async modifyOrder(orderId: string, changes: Partial<OrderRequest>): Promise<OrderResult> {
    // Bitget doesn't support modify, cancel and re-create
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
  }

  async getCurrentPrice(symbol: string): Promise<number> {
    const response = await this.publicRequest("/api/spot/v1/market/ticker?symbol=" + symbol);
    if (response.data?.ticker) {
      return parseFloat(response.data.ticker.lastPr);
    }
    return 0;
  }

  async getHistoricalData(
    symbol: string,
    timeframe: string,
    start: Date,
    end: Date
  ): Promise<OHLCV[]> {
    const periodMap: Record<string, string> = {
      "1m": "1m",
      "5m": "5m",
      "15m": "15m",
      "1h": "1H",
      "4h": "4H",
      "1d": "1D",
    };

    const period = periodMap[timeframe] || "1H";
    const params = new URLSearchParams({
      symbol,
      period,
      after: String(start.getTime()),
      before: String(end.getTime()),
      limit: "300",
    });

    const response = await this.publicRequest(`/api/spot/v1/market/candles?${params}`);

    return (response.data || []).map((c: BitgetCandle) => ({
      time: new Date(parseInt(c.ts)),
      open: parseFloat(c.o),
      high: parseFloat(c.h),
      low: parseFloat(c.l),
      close: parseFloat(c.c),
      volume: parseFloat(c.vol),
    }));
  }

  // =====================================================
  // Private Methods
  // =====================================================

  private connectWebSocket() {
    const symbols = this.getSubscriptions();
    if (symbols.length === 0) return;

    this.ws = new WebSocket(this.wsUrl);

    this.ws.on("open", () => {
      // Subscribe to tickers
      symbols.forEach((symbol) => {
        this.ws?.send(
          JSON.stringify({
            op: "subscribe",
            args: [`spot/ticker:${symbol}`],
          })
        );
      });
      console.log("Bitget WebSocket connected");
    });

    this.ws.on("message", (data: Buffer) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.data) {
          const ticker = msg.data;
          const quote: Quote = {
            symbol: ticker.symbol,
            price: parseFloat(ticker.lastPr),
            bid: parseFloat(ticker.bidPr),
            ask: parseFloat(ticker.askPr),
            volume: parseFloat(ticker.vol24h),
            change24h: parseFloat(ticker.lastPr) - parseFloat(ticker.open24h),
            timestamp: new Date(),
          };
          this.emitPriceUpdate(quote);
        }
      } catch (error) {
        // Ignore errors
      }
    });

    this.ws.on("close", () => {
      setTimeout(() => this.connectWebSocket(), 5000);
    });
  }

  private async signRequest(
    endpoint: string,
    params: Record<string, string> = {},
    body: any = null,
    method: string = "GET"
  ) {
    if (!this.credentials) throw new Error("Not connected");

    const timestamp = Date.now().toString();
    const queryString = new URLSearchParams(params).toString();
    const requestPath = endpoint + (queryString ? "?" + queryString : "");

    const signStr = timestamp + this.credentials.apiKey + "0000000" + timestamp;
    const sign = crypto
      .createHmac("sha256", this.credentials.apiSecret)
      .update(signStr)
      .digest("base64");

    const headers = {
      "ACCESS-KEY": this.credentials.apiKey,
      "ACCESS-SIGN": sign,
      "ACCESS-TIMESTAMP": timestamp,
      "ACCESS-PASSPHRASE": this.credentials.passphrase,
      "Content-Type": "application/json",
    };

    const url = `${this.baseUrl}${requestPath}`;
    const config = { method, url, headers, data: body };

    const response = await axios(config);
    return response.data;
  }

  private async publicRequest(endpoint: string) {
    const url = `${this.baseUrl}${endpoint}`;
    const response = await axios.get(url);
    return response.data;
  }

  private mapOrderType(type: string): OrderType {
    const map: Record<string, OrderType> = {
      market: OrderType.MARKET,
      limit: OrderType.LIMIT,
    };
    return map[type] || OrderType.LIMIT;
  }

  private mapOrderStatus(state: string): OrderStatus {
    const map: Record<string, OrderStatus> = {
      filled: OrderStatus.FILLED,
      partial_fill: OrderStatus.PARTIALLY_FILLED,
      cancelled: OrderStatus.CANCELLED,
    };
    return map[state] || OrderStatus.PENDING;
  }

  private mapCurrency(coin: string): Currency {
    const map: Record<string, Currency> = {
      USDT: Currency.USDT,
      USD: Currency.USD,
      USDC: Currency.USDT,
    };
    return map[coin] || (coin as any);
  }
}

export * from "@investment-ai/shared";

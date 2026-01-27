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

interface OKXCredentials {
  apiKey: string;
  apiSecret: string;
  passphrase: string;
}

interface OKXBalance {
  availBal: string;
  bal: string;
  ccy: string;
}

interface OKXPosition {
  instId: string;
  pos: string;
  avgPx: string;
  upl: string;
  uplRatio: string;
}

interface OKXOrder {
  instId: string;
  ordId: string;
  side: string;
  tdMode: string;
  fillSz: string;
  avgPx: string;
  state: string;
}

interface OKXTicker {
  instId: string;
  last: string;
  bidPx: string;
  askPx: string;
  vol24h: string;
  open24h: string;
}

interface OKXCandle {
  ts: string;
  o: string;
  h: string;
  l: string;
  c: string;
  vol: string;
}

/**
 * OKX connector implementation
 * Supports spot, futures, and options trading
 */
export class OKXConnector extends BaseBrokerConnector implements BrokerConnector {
  private readonly baseUrl = "https://www.okx.com";
  private readonly wsUrl = "wss://ws.okx.com:8443/ws/v5/public";
  private wsPrivateUrl = "wss://ws.okx.com:8443/ws/v5/private";
  private credentials?: OKXCredentials;
  private ws: WebSocket | null = null;
  private privateWs: WebSocket | null = null;

  constructor(testnet = false) {
    super(BrokerType.OKX);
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
      console.log("OKX connector connected");
    } catch (error) {
      this.connected = false;
      throw new Error(`Failed to connect to OKX: ${error}`);
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (this.privateWs) {
      this.privateWs.close();
      this.privateWs = null;
    }
    console.log("OKX connector disconnected");
  }

  @RateLimit({ maxRequests: 600, perMilliseconds: 60000 })
  async getAccountBalance(): Promise<Balance[]> {
    if (!this.credentials) throw new Error("Not connected");

    const response = await this.signRequest("/api/v5/account/balance");
    const balances: Balance[] = [];

    if (response.data && response.data[0] && response.data[0].details) {
      for (const b of response.data[0].details) {
        const total = parseFloat(b.bal);
        if (total > 0) {
          balances.push({
            currency: this.mapCurrency(b.ccy),
            available: parseFloat(b.availBal),
            locked: total - parseFloat(b.availBal),
            total,
          });
        }
      }
    }

    return balances;
  }

  async getOpenPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    const response = await this.signRequest("/api/v5/account/positions");
    const positions: Position[] = [];

    for (const pos of (response.data || []) as OKXPosition[]) {
      const qty = Math.abs(parseFloat(pos.pos));
      if (qty > 0) {
        positions.push({
          id: pos.instId,
          broker: this.broker,
          assetType: AssetType.CRYPTO,
          symbol: pos.instId,
          quantity: qty,
          avgCost: parseFloat(pos.avgPx),
          currency: Currency.USDT,
          marketValue: 0,
          unrealizedPnL: parseFloat(pos.upl),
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
    if (options?.symbol) params.instId = options.symbol;
    if (options?.limit) params.limit = String(options.limit);

    const response = await this.signRequest("/api/v5/trade/orders-history", params);

    const orders: Order[] = [];

    for (const o of (response.data || []) as OKXOrder[]) {
      orders.push({
        id: o.ordId,
        broker: this.broker,
        symbol: o.instId,
        side: o.side === "buy" ? OrderSide.BUY : OrderSide.SELL,
        type: OrderType.LIMIT,
        quantity: parseFloat(o.fillSz || "0"),
        price: 0,
        status: this.mapOrderStatus(o.state),
        filledQuantity: parseFloat(o.fillSz || "0"),
        avgFillPrice: parseFloat(o.avgPx || "0"),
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
      instId: string;
      tdMode: string;
      side: OrderSide;
      ordType: string;
      sz: string;
      px?: string;
    } = {
      instId: order.symbol,
      tdMode: "cash",
      side: order.side,
      ordType: order.type === OrderType.MARKET ? "market" : "limit",
      sz: String(order.quantity),
    };

    if (order.price && order.type !== OrderType.MARKET) {
      body.px = String(order.price);
    }

    const response = await this.signRequest("/api/v5/trade/order", {}, body, "POST");

    if (response.code !== "0") {
      throw new Error(`OKX order failed: ${response.msg}`);
    }

    return {
      orderId: response.data[0].ordId,
      status: OrderStatus.PENDING,
      filledQuantity: 0,
      avgFillPrice: 0,
    };
  }

  async cancelOrder(orderId: string): Promise<boolean> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      await this.signRequest("/api/v5/trade/cancel-order", {}, { ordId: orderId }, "POST");
      return true;
    } catch (error) {
      console.error("Failed to cancel OKX order:", error);
      return false;
    }
  }

  async modifyOrder(orderId: string, changes: Partial<OrderRequest>): Promise<OrderResult> {
    // OKX uses amend-order
    if (!this.credentials) throw new Error("Not connected");

    const body: any = { ordId: orderId };
    if (changes.quantity) body.newSz = String(changes.quantity);
    if (changes.price) body.newPx = String(changes.price);

    const response = await this.signRequest("/api/v5/trade/amend-order", {}, body, "POST");

    return {
      orderId,
      status: OrderStatus.PENDING,
      filledQuantity: 0,
      avgFillPrice: 0,
    };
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
    const response = await this.publicRequest("/api/v5/market/ticker?instId=" + symbol);
    if (response.data && response.data[0]) {
      return parseFloat(response.data[0].last);
    }
    return 0;
  }

  async getHistoricalData(
    symbol: string,
    timeframe: string,
    start: Date,
    end: Date
  ): Promise<OHLCV[]> {
    const barMap: Record<string, string> = {
      "1m": "1m",
      "5m": "5m",
      "15m": "15m",
      "1h": "1H",
      "4h": "4H",
      "1d": "1D",
    };

    const bar = barMap[timeframe] || "1H";
    const after = Math.floor(start.getTime());
    const before = Math.floor(end.getTime());

    const response = await this.publicRequest(
      `/api/v5/market/candles?instId=${symbol}&bar=${bar}&after=${after}&before=${before}&limit=300`
    );

    return (response.data || []).map((c: OKXCandle) => ({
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

    const channels = symbols.map((s) => `tickers:${s}`);

    this.ws = new WebSocket(`${this.wsUrl}?${channels.join("&")}`);

    this.ws.on("open", () => {
      console.log("OKX WebSocket connected");
    });

    this.ws.on("message", (data: Buffer) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.data && msg.data[0]) {
          const ticker = msg.data[0];
          const quote: Quote = {
            symbol: ticker.instId,
            price: parseFloat(ticker.last),
            bid: parseFloat(ticker.bidPx),
            ask: parseFloat(ticker.askPx),
            volume: parseFloat(ticker.vol24h),
            change24h: parseFloat(ticker.last) - parseFloat(ticker.open24h),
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
    const requestPath = endpoint + (Object.keys(params).length > 0 ? "?" + new URLSearchParams(params) : "");

    let prehash = timestamp + method + "/api/v5" + requestPath;
    if (body) {
      prehash += JSON.stringify(body);
    }

    const sign = crypto
      .createHmac("sha256", this.credentials.apiSecret)
      .update(prehash)
      .digest("base64");

    const headers = {
      "OK-ACCESS-KEY": this.credentials.apiKey,
      "OK-ACCESS-SIGN": sign,
      "OK-ACCESS-TIMESTAMP": timestamp,
      "OK-ACCESS-PASSPHRASE": this.credentials.passphrase,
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

  private mapOrderStatus(state: string): OrderStatus {
    const map: Record<string, OrderStatus> = {
      live: OrderStatus.OPEN,
      partially_filled: OrderStatus.PARTIALLY_FILLED,
      filled: OrderStatus.FILLED,
      canceled: OrderStatus.CANCELLED,
    };
    return map[state] || OrderStatus.PENDING;
  }

  private mapCurrency(ccy: string): Currency {
    const map: Record<string, Currency> = {
      USDT: Currency.USDT,
      USD: Currency.USD,
      USDC: Currency.USDT,
    };
    return map[ccy] || (ccy as any);
  }
}

export * from "@investment-ai/shared";

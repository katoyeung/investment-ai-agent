import { BaseBrokerConnector } from "../base";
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
import axios from "axios";

interface FutuCredentials {
  apiId: string;
  apiSecret: string;
  region?: "HK" | "US" | "CN" | "SG";
}

interface FutuBalance {
  currency: string;
  totalCash: number;
  availableFunds: number;
  frozenCash: number;
}

interface FutuPosition {
  symbol: string;
  quantity: number;
   costPrice: number;
  marketPrice: number;
  marketValue: number;
  unrealizedPL: number;
}

interface FutuOrder {
  orderEnvironId: string;
  symbol: string;
  side: string;
  orderType: string;
  filledQuantity: number;
  avgFillPrice: number;
  orderStatus: number;
}

interface FutuCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/**
 * Futu (FutuNiu) connector implementation
 * Supports HK, US, and China A-share markets
 */
export class FutuConnector extends BaseBrokerConnector implements BrokerConnector {
  private readonly baseUrl = "https://openapi.futunn.com";
  private credentials?: FutuCredentials;
  private tradingToken?: string;

  constructor(region: "HK" | "US" | "CN" | "SG" = "HK") {
    super(BrokerType.FUTU);
  }

  async connect(credentials: Record<string, string>): Promise<void> {
    this.credentials = {
      apiId: credentials.apiId,
      apiSecret: credentials.apiSecret,
      region: credentials.region as any || "HK",
    };

    try {
      await this.authenticate();
      this.connected = true;
      console.log("Futu connector connected");
    } catch (error) {
      this.connected = false;
      throw new Error(`Failed to connect to Futu: ${error}`);
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.tradingToken = undefined;
    console.log("Futu connector disconnected");
  }

  async getAccountBalance(): Promise<Balance[]> {
    if (!this.credentials) throw new Error("Not connected");

    const response = await this.makeRequest("/api/trading/v2/account/getbalance");
    const balances: Balance[] = [];

    if (response.data?.accounts) {
      for (const acc of response.data.accounts) {
        for (const b of (acc.cashList || []) as FutuBalance[]) {
          balances.push({
            currency: this.mapCurrency(b.currency),
            available: b.availableFunds,
            locked: b.frozenCash,
            total: b.totalCash,
          });
        }
      }
    }

    return balances;
  }

  async getOpenPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    const response = await this.makeRequest("/api/trading/v2/position/getpositionlist");
    const positions: Position[] = [];

    for (const pos of (response.data?.positionList || []) as FutuPosition[]) {
      const qty = Math.abs(pos.quantity);
      if (qty > 0) {
        positions.push({
          id: `${pos.symbol}_${this.credentials?.apiId}`,
          broker: this.broker,
          assetType: AssetType.STOCK,
          symbol: pos.symbol,
          quantity: qty,
          avgCost: pos.costPrice,
          currentPrice: pos.marketPrice,
          currency: this.getCurrencyForRegion(),
          marketValue: pos.marketValue,
          unrealizedPnL: pos.unrealizedPL,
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

    const response = await this.makeRequest("/api/trading/v2/order/getorderlist");
    const orders: Order[] = [];

    for (const o of (response.data?.orderList || []) as FutuOrder[]) {
      orders.push({
        id: o.orderEnvironId,
        broker: this.broker,
        symbol: o.symbol,
        side: (o.side === "buy") ? OrderSide.BUY : OrderSide.SELL,
        type: this.mapOrderType(o.orderType),
        quantity: 0,
        price: 0,
        status: this.mapOrderStatus(o.orderStatus),
        filledQuantity: o.filledQuantity,
        avgFillPrice: o.avgFillPrice,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    return orders;
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    if (!this.credentials) throw new Error("Not connected");

    const body = {
      symbol: order.symbol,
      side: order.side === OrderSide.BUY ? 1 : 2,
      orderType: order.type === OrderType.MARKET ? "MARKET" : "LIMIT",
      quantity: order.quantity,
      price: order.price,
      timeInForce: "DAY",
    };

    const response = await this.makeRequest("/api/trading/v2/order/placeorder", {}, body, "POST");

    return {
      orderId: response.data?.orderEnvironId || "unknown",
      status: OrderStatus.PENDING,
      filledQuantity: 0,
      avgFillPrice: 0,
    };
  }

  async cancelOrder(orderId: string): Promise<boolean> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      await this.makeRequest("/api/trading/v2/order/cancelorder", {}, { orderEnvironId: orderId }, "POST");
      return true;
    } catch (error) {
      console.error("Failed to cancel Futu order:", error);
      return false;
    }
  }

  async modifyOrder(orderId: string, changes: Partial<OrderRequest>): Promise<OrderResult> {
    // Futu supports order modification
    if (!this.credentials) throw new Error("Not connected");

    const body: any = { orderEnvironId: orderId };
    if (changes.quantity) body.quantity = changes.quantity;
    if (changes.price) body.price = changes.price;

    const response = await this.makeRequest("/api/trading/v2/order/modifyorder", {}, body, "POST");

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
    // Futu uses a different WebSocket protocol (OpenD)
  }

  unsubscribeFromPrices(symbols: string[]): void {
    this.removeSubscriptions(symbols);
  }

  async getCurrentPrice(symbol: string): Promise<number> {
    const response = await this.makeRequest(`/api/quote/v2/quote?symbols=${symbol}`);
    if (response.data?.quoteList && response.data.quoteList[0]) {
      return parseFloat(response.data.quoteList[0].curPrice || 0);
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
      "1m": "1",
      "5m": "5",
      "15m": "15",
      "1h": "60",
      "1d": "1440",
    };

    const period = periodMap[timeframe] || "60";
    const startTime = Math.floor(start.getTime() / 1000);
    const endTime = Math.floor(end.getTime() / 1000);

    const response = await this.makeRequest(
      `/api/quote/v2/candle?symbol=${symbol}&period=${period}&start_time=${startTime}&end_time=${endTime}`
    );

    return (response.data?.candleList || []).map((c: FutuCandle) => ({
      time: new Date(c.time * 1000),
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    }));
  }

  // =====================================================
  // Private Methods
  // =====================================================

  private async authenticate() {
    if (!this.credentials) throw new Error("Not connected");

    const timestamp = Date.now().toString();
    const signStr = this.credentials.apiId + timestamp + this.credentials.apiSecret;

    // In production, use proper HMAC signing
    const body = {
      apiId: this.credentials.apiId,
      timestamp,
      sign: signStr,
    };

    const response = await this.makeRequest("/api/trading/v2/common/gettradingday", {}, body, "POST");
    this.tradingToken = response.data?.tradingDay;
  }

  private async makeRequest(
    endpoint: string,
    params: Record<string, string> = {},
    body: any = null,
    method: string = "GET"
  ) {
    const queryString = new URLSearchParams(params).toString();
    const url = `${this.baseUrl}${endpoint}${queryString ? "?" + queryString : ""}`;

    const config = {
      method,
      url,
      headers: { "Content-Type": "application/json" },
      data: body,
    };

    const response = await axios(config);
    return response.data;
  }

  private mapOrderType(type: string): OrderType {
    const map: Record<string, OrderType> = {
      MARKET: OrderType.MARKET,
      LIMIT: OrderType.LIMIT,
      STOP: OrderType.STOP_LOSS,
      STOP_LIMIT: OrderType.STOP_LIMIT,
    };
    return map[type] || OrderType.LIMIT;
  }

  private mapOrderStatus(status: number): OrderStatus {
    if (status >= 50 && status < 60) return OrderStatus.FILLED;
    if (status >= 40 && status < 50) return OrderStatus.PARTIALLY_FILLED;
    if (status >= 70) return OrderStatus.CANCELLED;
    return OrderStatus.PENDING;
  }

  private mapCurrency(currency: string): Currency {
    const map: Record<string, Currency> = {
      HKD: Currency.HKD,
      USD: Currency.USD,
      CNY: Currency.HKD,
      SGD: Currency.SGD,
    };
    return map[currency] || (currency as any);
  }

  private getCurrencyForRegion(): Currency {
    switch (this.credentials?.region) {
      case "US":
        return Currency.USD;
      case "HK":
      case "CN":
        return Currency.HKD;
      case "SG":
        return Currency.SGD;
      default:
        return Currency.USD;
    }
  }
}

export * from "@investment-ai/shared";

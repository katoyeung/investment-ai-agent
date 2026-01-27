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
import axios from "axios";

interface IBKRCredentials {
  accountId: string;
  token: string;
}

interface IBKRPosition {
  contractId: number;
  symbol: string;
  position: number;
  avgCost: number;
  marketPrice: number;
  marketValue: number;
  currency: string;
}

interface IBKROrderResponse {
  orderId: string;
  status: string;
  filledQuantity: number;
  avgFillPrice: number;
}

/**
 * Interactive Brokers connector implementation
 * Supports stocks, options, and futures trading
 */
export class IBKRConnector extends BaseBrokerConnector implements BrokerConnector {
  private readonly baseUrl = "https://api.interactivebrokers.com";
  private readonly paperUrl = "https://api.interactivebrokers.com/v1/api";
  private credentials?: IBKRCredentials;
  private isPaperTrading: boolean = false;

  constructor(paperTrading = true) {
    super(BrokerType.IBKR);
    this.isPaperTrading = paperTrading;
  }

  async connect(credentials: Record<string, string>): Promise<void> {
    this.credentials = {
      accountId: credentials.accountId,
      token: credentials.token,
    };

    try {
      await this.getAccountBalance();
      this.connected = true;
      console.log("IBKR connector connected");
    } catch (error) {
      this.connected = false;
      throw new Error(`Failed to connect to IBKR: ${error}`);
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    console.log("IBKR connector disconnected");
  }

  @RateLimit({ maxRequests: 60, perMilliseconds: 60000 })
  async getAccountBalance(): Promise<Balance[]> {
    if (!this.credentials) throw new Error("Not connected");

    const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;
    const response = await this.makeRequest(
      `${base}/portfolio/${this.credentials.accountId}/ledger`
    );

    const balances: Balance[] = [];

    // Process ledger data
    if (response.cashBalances) {
      for (const [currency, data] of Object.entries(response.cashBalances as any)) {
        const balance = data as any;
        balances.push({
          currency: this.mapCurrency(currency),
          available: balance.availableFunds || 0,
          locked: (balance.accruedCash || 0) - (balance.availableFunds || 0),
          total: balance.accruedCash || 0,
        });
      }
    }

    return balances;
  }

  async getOpenPositions(): Promise<Position[]> {
    if (!this.credentials) throw new Error("Not connected");

    const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;
    const response = await this.makeRequest(
      `${base}/portfolio/${this.credentials.accountId}/positions`
    );

    const positions: Position[] = [];

    for (const pos of (response as any[]) || []) {
      if (parseFloat(pos.position) !== 0) {
        positions.push({
          id: `${pos.contractId}_${pos.accountId}`,
          broker: this.broker,
          assetType: this.mapAssetType(pos.assetClass),
          symbol: pos.symbol || pos.contractId,
          quantity: Math.abs(parseFloat(pos.position)),
          avgCost: parseFloat(pos.avgCost || "0"),
          currentPrice: parseFloat(pos.marketPrice || "0"),
          currency: this.mapCurrency(pos.currency),
          marketValue: parseFloat(pos.marketValue || "0"),
          unrealizedPnL: parseFloat(pos.unrealizedPnl || "0"),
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

    const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;
    const response = await this.makeRequest(
      `${base}/iserver/account/${this.credentials.accountId}/orders`
    );

    const orders: Order[] = [];

    for (const order of (response.orders || []) as any[]) {
      orders.push({
        id: order.orderId,
        broker: this.broker,
        symbol: order.symbol || order.contractId,
        side: order.side === "BUY" ? OrderSide.BUY : OrderSide.SELL,
        type: this.mapOrderType(order.orderType),
        quantity: parseFloat(order.quantity),
        price: parseFloat(order.limitPrice || "0"),
        status: this.mapOrderStatus(order.status),
        filledQuantity: parseFloat(order.filledQuantity || "0"),
        avgFillPrice: parseFloat(order.avgFillPrice || "0"),
        createdAt: new Date(order.createdTime),
        updatedAt: new Date(order.updatedTime),
      });
    }

    return orders;
  }

  @RateLimit({ maxRequests: 50, perMilliseconds: 60000 })
  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    if (!this.credentials) throw new Error("Not connected");

    const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;

    const requestBody = {
      accountId: this.credentials.accountId,
      orders: [
        {
          contract: {
            secType: this.getSecType(order.symbol),
            symbol: order.symbol,
            currency: "USD",
            exchange: "SMART",
          },
          order: {
            orderType: order.type,
            totalQuantity: order.quantity,
            action: order.side,
            limitPrice: order.price,
            stopPrice: order.stopPrice,
          },
        },
      ],
    };

    const response = await this.makeRequest(
      `${base}/iserver/account/${this.credentials.accountId}/order`,
      "POST",
      requestBody
    );

    return {
      orderId: response.order_id || response.orderId,
      status: OrderStatus.PENDING,
      filledQuantity: 0,
      avgFillPrice: 0,
    };
  }

  async cancelOrder(orderId: string): Promise<boolean> {
    if (!this.credentials) throw new Error("Not connected");

    try {
      const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;
      await this.makeRequest(
        `${base}/iserver/account/${this.credentials.accountId}/order/${orderId}`,
        "DELETE"
      );
      return true;
    } catch (error) {
      console.error("Failed to cancel IBKR order:", error);
      return false;
    }
  }

  async modifyOrder(orderId: string, changes: Partial<OrderRequest>): Promise<OrderResult> {
    // IBKR supports order modification
    if (!this.credentials) throw new Error("Not connected");

    const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;

    const requestBody = {
      orderId,
      order: {
        totalQuantity: changes.quantity,
        limitPrice: changes.price,
        stopPrice: changes.stopPrice,
      },
    };

    const response = await this.makeRequest(
      `${base}/iserver/account/${this.credentials.accountId}/order/${orderId}`,
      "POST",
      requestBody
    );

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
    // IBKR uses a different WebSocket implementation
  }

  unsubscribeFromPrices(symbols: string[]): void {
    this.removeSubscriptions(symbols);
  }

  async getCurrentPrice(symbol: string): Promise<number> {
    const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;
    const response = await this.makeRequest(
      `${base}/iserver/marketdata/snapshot?conids=${symbol}&fields=84,86`
    );

    if (response.snapshot && response.snapshot[0]) {
      const snapshot = response.snapshot[0];
      const lastPrice = snapshot["84"] || snapshot["86"];
      return parseFloat(lastPrice);
    }

    return 0;
  }

  async getHistoricalData(
    symbol: string,
    timeframe: string,
    start: Date,
    end: Date
  ): Promise<OHLCV[]> {
    const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;

    const periodMap: Record<string, string> = {
      "1m": "1min",
      "5m": "5min",
      "15m": "15min",
      "1h": "1hour",
      "1d": "1day",
    };

    const period = periodMap[timeframe] || "1hour";
    const conid = await this.getConId(symbol);

    const response = await this.makeRequest(
      `${base}/iserver/marketdata/history?conid=${conid}&period=${period}&start=${start.getTime()}&end=${end.getTime()}&bar=1d`
    );

    if (!response.data) return [];

    return response.data.map((bar: any) => ({
      time: new Date(bar.t),
      open: bar.o,
      high: bar.h,
      low: bar.l,
      close: bar.c,
      volume: bar.v,
    }));
  }

  // =====================================================
  // Private Methods
  // =====================================================

  private async makeRequest(url: string, method: string = "GET", body?: any) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (this.credentials?.token) {
      headers["Authorization"] = `Bearer ${this.credentials.token}`;
    }

    const config = {
      method,
      url,
      headers,
      data: body,
    };

    const response = await axios(config);
    return response.data;
  }

  private async getConId(symbol: string): Promise<number> {
    // Look up contract ID for symbol
    const base = this.isPaperTrading ? this.paperUrl : this.baseUrl;
    const response = await this.makeRequest(
      `${base}/iserver/secdef/search?symbol=${symbol}`
    );

    if (response && response[0]) {
      return response[0].conid;
    }

    // Fallback: use symbol as conid
    return parseInt(symbol);
  }

  private getSecType(symbol: string): string {
    // Determine security type from symbol format
    if (symbol.includes("_")) return "OPT"; // Option
    if (symbol.includes("FUT")) return "FUT";
    return "STK";
  }

  private mapAssetType(assetClass: string): AssetType {
    const map: Record<string, AssetType> = {
      STK: AssetType.STOCK,
      OPT: AssetType.OPTION,
      FUT: AssetType.FUTURE,
      CASH: AssetType.CASH,
    };
    return map[assetClass] || AssetType.STOCK;
  }

  private mapOrderType(type: string): OrderType {
    const map: Record<string, OrderType> = {
      MKT: OrderType.MARKET,
      LMT: OrderType.LIMIT,
      STP: OrderType.STOP_LOSS,
      STP_LMT: OrderType.STOP_LIMIT,
    };
    return map[type] || OrderType.LIMIT;
  }

  private mapOrderStatus(status: string): OrderStatus {
    const map: Record<string, OrderStatus> = {
      PreSubmitted: OrderStatus.PENDING,
      PendingSubmit: OrderStatus.PENDING,
      Submitted: OrderStatus.OPEN,
      ApiPending: OrderStatus.PENDING,
      Filled: OrderStatus.FILLED,
      PartiallyFilled: OrderStatus.PARTIALLY_FILLED,
      Cancelled: OrderStatus.CANCELLED,
      Inactive: OrderStatus.CANCELLED,
    };
    return map[status] || OrderStatus.PENDING;
  }

  private mapCurrency(currency: string): Currency {
    const map: Record<string, Currency> = {
      USD: Currency.USD,
      HKD: Currency.HKD,
      EUR: Currency.EUR,
      JPY: Currency.JPY,
      SGD: Currency.SGD,
    };
    return map[currency] || (currency as any);
  }
}

export * from "@investment-ai/shared";

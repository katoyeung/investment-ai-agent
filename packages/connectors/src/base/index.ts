import {
  BrokerConnector,
  BrokerType,
  Balance,
  Position,
  Order,
  OrderRequest,
  OrderResult,
  Quote,
  OHLCV,
} from "@investment-ai/shared";

// =====================================================
// Base Broker Connector
// =====================================================

/**
 * Abstract base class for all broker/exchange connectors.
 * Implements common functionality and defines the interface.
 */
export abstract class BaseBrokerConnector implements BrokerConnector {
  protected connected: boolean = false;
  protected priceCallbacks: Map<string, Set<(quote: Quote) => void>> = new Map();
  protected subscriptions: Set<string> = new Set();

  constructor(public readonly broker: BrokerType) {}

  // =====================================================
  // Authentication (must be implemented by subclasses)
  // =====================================================

  abstract connect(credentials: Record<string, string>): Promise<void>;
  abstract disconnect(): Promise<void>;

  isConnected(): boolean {
    return this.connected;
  }

  // =====================================================
  // Account Data (must be implemented by subclasses)
  // =====================================================

  abstract getAccountBalance(): Promise<Balance[]>;
  abstract getOpenPositions(): Promise<Position[]>;
  abstract getOrderHistory(options?: {
    limit?: number;
    symbol?: string;
  }): Promise<Order[]>;

  // =====================================================
  // Trading (must be implemented by subclasses)
  // =====================================================

  abstract placeOrder(order: OrderRequest): Promise<OrderResult>;
  abstract cancelOrder(orderId: string): Promise<boolean>;
  abstract modifyOrder(orderId: string, changes: Partial<OrderRequest>): Promise<OrderResult>;

  // =====================================================
  // Market Data (must be implemented by subclasses)
  // =====================================================

  abstract subscribeToPrices(symbols: string[], callback: (quote: Quote) => void): void;
  abstract unsubscribeFromPrices(symbols: string[]): void;
  abstract getCurrentPrice(symbol: string): Promise<number>;

  // =====================================================
  // Historical Data (must be implemented by subclasses)
  // =====================================================

  abstract getHistoricalData(
    symbol: string,
    timeframe: string,
    start: Date,
    end: Date
  ): Promise<OHLCV[]>;

  // =====================================================
  // Common Utility Methods
  // =====================================================

  /**
   * Emit price update to all subscribers for a symbol
   */
  protected emitPriceUpdate(quote: Quote): void {
    const callbacks = this.priceCallbacks.get(quote.symbol);
    if (callbacks) {
      callbacks.forEach((cb) => {
        try {
          cb(quote);
        } catch (error) {
          console.error(`Error in price callback for ${quote.symbol}:`, error);
        }
      });
    }
  }

  /**
   * Add a price callback for a symbol
   */
  protected addPriceCallback(symbol: string, callback: (quote: Quote) => void): void {
    if (!this.priceCallbacks.has(symbol)) {
      this.priceCallbacks.set(symbol, new Set());
    }
    this.priceCallbacks.get(symbol)!.add(callback);
  }

  /**
   * Remove a price callback for a symbol
   */
  protected removePriceCallback(symbol: string, callback: (quote: Quote) => void): void {
    const callbacks = this.priceCallbacks.get(symbol);
    if (callbacks) {
      callbacks.delete(callback);
      if (callbacks.size === 0) {
        this.priceCallbacks.delete(symbol);
      }
    }
  }

  /**
   * Add symbols to subscription set
   */
  protected addSubscriptions(symbols: string[]): void {
    symbols.forEach((s) => this.subscriptions.add(s));
  }

  /**
   * Remove symbols from subscription set
   */
  protected removeSubscriptions(symbols: string[]): void {
    symbols.forEach((s) => this.subscriptions.delete(s));
  }

  /**
   * Get all subscribed symbols
   */
  getSubscriptions(): string[] {
    return Array.from(this.subscriptions);
  }
}

// =====================================================
// Rate Limiter Decorator Factory
// =====================================================

interface RateLimiterConfig {
  maxRequests: number;
  perMilliseconds: number;
}

class RateLimiter {
  private requests: number[] = [];

  constructor(private config: RateLimiterConfig) {}

  async acquire(): Promise<void> {
    const now = Date.now();
    // Remove old requests outside the time window
    this.requests = this.requests.filter(
      (t) => now - t < this.config.perMilliseconds
    );

    if (this.requests.length >= this.config.maxRequests) {
      const oldestRequest = this.requests[0];
      const waitTime = this.config.perMilliseconds - (now - oldestRequest);
      if (waitTime > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitTime));
      }
    }

    this.requests.push(Date.now());
  }
}

// Store rate limiters per broker
const rateLimiters = new Map<string, RateLimiter>();

/**
 * Decorator to rate limit method calls
 */
export function RateLimit(config: RateLimiterConfig) {
  return function (
    target: unknown,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;
    const key = `${(target as any).constructor.name}_${propertyKey}`;

    if (!rateLimiters.has(key)) {
      rateLimiters.set(key, new RateLimiter(config));
    }

    descriptor.value = async function (...args: unknown[]) {
      const limiter = rateLimiters.get(key)!;
      await limiter.acquire();
      return originalMethod.apply(this, args);
    };

    return descriptor;
  };
}

// =====================================================
// Re-exports
// =====================================================

export * from "@investment-ai/shared";

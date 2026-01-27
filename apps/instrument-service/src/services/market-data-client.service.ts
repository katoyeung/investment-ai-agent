import { Injectable, OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { io, Socket } from 'socket.io-client';

export interface PriceUpdate {
  symbol: string;
  price: number;
  change?: number;
  changePercent?: number;
  timestamp: number;
}

export interface MarketDataClientOptions {
  url: string;
  path: string;
  autoConnect?: boolean;
}

@Injectable()
export class MarketDataClientService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarketDataClientService.name);
  private client: Socket | null = null;
  private priceUpdateCallbacks: Set<(update: PriceUpdate) => void> = new Set();
  private subscribedSymbols: Set<string> = new Set();

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    this.connect();
  }

  async onModuleDestroy() {
    this.disconnect();
  }

  private connect() {
    const marketDataUrl = this.configService.get<string>(
      'MARKET_DATA_URL',
      'http://localhost:3006',
    );
    const path = '/ws/market';

    this.logger.log(`Connecting to market-data service at ${marketDataUrl}${path}`);

    this.client = io(marketDataUrl, {
      path,
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
    });

    this.client.on('connect', () => {
      this.logger.log(`Connected to market-data service: ${this.client?.id}`);
      // Resubscribe to all symbols after reconnection
      if (this.subscribedSymbols.size > 0) {
        this.subscribe(Array.from(this.subscribedSymbols));
      }
    });

    this.client.on('disconnect', (reason) => {
      this.logger.warn(`Disconnected from market-data service: ${reason}`);
    });

    this.client.on('connect_error', (error) => {
      // Market-data service may not be available in all environments
      this.logger.warn(`Market-data service not available at ${marketDataUrl}${path} - price updates will be disabled`);
    });

    this.client.on('reconnect', (attemptNumber) => {
      this.logger.log(`Reconnected to market-data service after ${attemptNumber} attempts`);
    });

    // Listen for price updates from market-data service
    this.client.on('price:update', (data: PriceUpdate | PriceUpdate[]) => {
      const updates = Array.isArray(data) ? data : [data];
      for (const update of updates) {
        this.notifyPriceUpdate(update);
      }
    });

    // Also listen for 'prices' event (commonly used in market-data services)
    this.client.on('prices', (data: PriceUpdate | PriceUpdate[]) => {
      const updates = Array.isArray(data) ? data : [data];
      for (const update of updates) {
        this.notifyPriceUpdate(update);
      }
    });
  }

  private disconnect() {
    if (this.client) {
      this.client.disconnect();
      this.client = null;
      this.logger.log('Disconnected from market-data service');
    }
  }

  subscribe(symbols: string[]) {
    if (!this.client || !this.client.connected) {
      this.logger.warn('Cannot subscribe: not connected to market-data service');
      // Queue symbols for subscription when connected
      for (const symbol of symbols) {
        this.subscribedSymbols.add(symbol);
      }
      return;
    }

    this.client.emit('subscribe', symbols);
    for (const symbol of symbols) {
      this.subscribedSymbols.add(symbol);
    }
    this.logger.debug(`Subscribed to symbols: ${symbols.join(', ')}`);
  }

  unsubscribe(symbols: string[]) {
    if (!this.client || !this.client.connected) {
      return;
    }

    this.client.emit('unsubscribe', symbols);
    for (const symbol of symbols) {
      this.subscribedSymbols.delete(symbol);
    }
    this.logger.debug(`Unsubscribed from symbols: ${symbols.join(', ')}`);
  }

  onPriceUpdate(callback: (update: PriceUpdate) => void) {
    this.priceUpdateCallbacks.add(callback);
    return () => {
      this.priceUpdateCallbacks.delete(callback);
    };
  }

  private notifyPriceUpdate(update: PriceUpdate) {
    for (const callback of this.priceUpdateCallbacks) {
      try {
        callback(update);
      } catch (error) {
        this.logger.error(`Error in price update callback: ${error}`);
      }
    }
  }

  isConnected(): boolean {
    return this.client?.connected ?? false;
  }

  getSubscribedSymbols(): string[] {
    return Array.from(this.subscribedSymbols);
  }
}

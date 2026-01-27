import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { InstrumentsService } from '../modules/instrument/instrument.service';
import { WatchlistsService } from '../modules/watchlist/watchlist.service';
import { MarketDataClientService, PriceUpdate } from '../services/market-data-client.service';

interface InstrumentPriceUpdate {
  instrumentId: string;
  symbol: string;
  price: number;
  change?: number;
  changePercent?: number;
  timestamp: number;
}

@WebSocketGateway({
  cors: {
    origin: ['http://localhost:3000'],
    credentials: true,
  },
  namespace: '/ws',
})
export class PricesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  // Track subscriptions: socketId -> Set of instrument IDs
  private subscriptions = new Map<string, Set<string>>();
  // Track watchlist subscriptions: socketId -> Set of watchlist IDs
  private watchlistSubscriptions = new Map<string, Set<string>>();
  // Symbol to instrument ID mapping
  private symbolToInstrumentId = new Map<string, string>();
  // Instrument ID to symbol mapping
  private instrumentIdToSymbol = new Map<string, string>();

  constructor(
    private readonly instrumentsService: InstrumentsService,
    private readonly watchlistsService: WatchlistsService,
    private readonly marketDataClient: MarketDataClientService,
  ) {
    // Subscribe to market data price updates
    this.marketDataClient.onPriceUpdate((update) => {
      this.handleMarketPriceUpdate(update);
    });
  }

  async handleConnection(client: Socket) {
    console.log(`Client connected: ${client.id}`);
    // Send initial welcome message
    client.emit('connected', {
      message: 'Connected to Instrument Service',
      socketId: client.id,
      marketDataConnected: this.marketDataClient.isConnected(),
    });
  }

  handleDisconnect(client: Socket) {
    console.log(`Client disconnected: ${client.id}`);
    this.subscriptions.delete(client.id);
    this.watchlistSubscriptions.delete(client.id);
  }

  @SubscribeMessage('subscribe:instruments')
  async handleSubscribeInstruments(
    @MessageBody() data: { instrumentIds: string[] },
    @ConnectedSocket() client: Socket,
  ) {
    const { instrumentIds } = data;

    if (!Array.isArray(instrumentIds)) {
      client.emit('error', { message: 'instrumentIds must be an array' });
      return;
    }

    // Get current subscriptions for this client
    let subs = this.subscriptions.get(client.id);
    if (!subs) {
      subs = new Set();
      this.subscriptions.set(client.id, subs);
    }

    // Get symbols to subscribe to from market-data service
    const symbolsToSubscribe: string[] = [];

    // Send current data for subscribed instruments
    const instruments = [];
    for (const id of instrumentIds) {
      try {
        const instrument = await this.instrumentsService.findOne(Number(id));
        instruments.push({
          instrumentId: String(instrument.id),
          symbol: instrument.symbol,
          timestamp: Date.now(),
        });

        // Update mappings
        this.symbolToInstrumentId.set(instrument.symbol, String(instrument.id));
        this.instrumentIdToSymbol.set(String(instrument.id), instrument.symbol);
        symbolsToSubscribe.push(instrument.symbol);

        // Add to subscriptions
        subs.add(id);
      } catch {
        // Instrument not found, skip
      }
    }

    // Subscribe to symbols in market-data service
    if (symbolsToSubscribe.length > 0) {
      this.marketDataClient.subscribe(symbolsToSubscribe);
    }

    client.emit('subscribed', {
      type: 'instruments',
      instrumentIds: Array.from(subs),
    });

    if (instruments.length > 0) {
      client.emit('prices:update', instruments);
    }
  }

  @SubscribeMessage('unsubscribe:instruments')
  async handleUnsubscribeInstruments(
    @MessageBody() data: { instrumentIds: string[] },
    @ConnectedSocket() client: Socket,
  ) {
    const { instrumentIds } = data;
    const subs = this.subscriptions.get(client.id);

    if (subs) {
      const symbolsToUnsubscribe: string[] = [];

      for (const id of instrumentIds) {
        if (subs.has(id)) {
          subs.delete(id);
          const symbol = this.instrumentIdToSymbol.get(id);
          if (symbol) {
            symbolsToUnsubscribe.push(symbol);
          }
        }
      }

      // Check if any other clients are subscribed to these symbols
      const stillSubscribedSymbols = new Set<string>();
      for (const [_, subscribedIds] of this.subscriptions.entries()) {
        for (const id of subscribedIds) {
          const symbol = this.instrumentIdToSymbol.get(id);
          if (symbol) {
            stillSubscribedSymbols.add(symbol);
          }
        }
      }

      // Unsubscribe from symbols that no clients are subscribed to
      const symbolsToActuallyUnsubscribe = symbolsToUnsubscribe.filter(
        (s) => !stillSubscribedSymbols.has(s),
      );
      if (symbolsToActuallyUnsubscribe.length > 0) {
        this.marketDataClient.unsubscribe(symbolsToActuallyUnsubscribe);
      }
    }

    client.emit('unsubscribed', {
      type: 'instruments',
      instrumentIds,
    });
  }

  @SubscribeMessage('subscribe:watchlist')
  async handleSubscribeWatchlist(
    @MessageBody() data: { watchlistId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { watchlistId } = data;

    // Get current watchlist subscriptions
    let watchlistSubs = this.watchlistSubscriptions.get(client.id);
    if (!watchlistSubs) {
      watchlistSubs = new Set();
      this.watchlistSubscriptions.set(client.id, watchlistSubs);
    }
    watchlistSubs.add(watchlistId);

    // Get instrument IDs for this watchlist
    const instrumentIds = await this.watchlistsService.getWatchlistInstrumentIds(
      watchlistId,
    );

    // Subscribe to those instruments
    let subs = this.subscriptions.get(client.id);
    if (!subs) {
      subs = new Set();
      this.subscriptions.set(client.id, subs);
    }

    const symbolsToSubscribe: string[] = [];
    const instruments = [];

    for (const id of instrumentIds) {
      subs.add(String(id));
      try {
        const instrument = await this.instrumentsService.findOne(id);
        instruments.push({
          instrumentId: String(instrument.id),
          symbol: instrument.symbol,
          timestamp: Date.now(),
        });

        // Update mappings
        this.symbolToInstrumentId.set(instrument.symbol, String(instrument.id));
        this.instrumentIdToSymbol.set(String(instrument.id), instrument.symbol);
        symbolsToSubscribe.push(instrument.symbol);
      } catch {
        // Instrument not found, skip
      }
    }

    // Subscribe to symbols in market-data service
    if (symbolsToSubscribe.length > 0) {
      this.marketDataClient.subscribe(symbolsToSubscribe);
    }

    client.emit('subscribed', {
      type: 'watchlist',
      watchlistId,
      instrumentIds,
    });

    if (instruments.length > 0) {
      client.emit('prices:update', instruments);
    }
  }

  @SubscribeMessage('unsubscribe:watchlist')
  handleUnsubscribeWatchlist(
    @MessageBody() data: { watchlistId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { watchlistId } = data;
    const watchlistSubs = this.watchlistSubscriptions.get(client.id);

    if (watchlistSubs) {
      watchlistSubs.delete(watchlistId);
    }

    client.emit('unsubscribed', {
      type: 'watchlist',
      watchlistId,
    });
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: Socket) {
    client.emit('pong', { timestamp: Date.now(), marketDataConnected: this.marketDataClient.isConnected() });
  }

  // Handle price updates from market-data service
  private async handleMarketPriceUpdate(update: PriceUpdate) {
    const instrumentId = this.symbolToInstrumentId.get(update.symbol);
    if (!instrumentId) {
      return;
    }

    // Broadcast to subscribed clients
    const instrumentUpdate: InstrumentPriceUpdate = {
      instrumentId,
      symbol: update.symbol,
      price: update.price,
      change: update.change,
      changePercent: update.changePercent,
      timestamp: update.timestamp,
    };

    // Check which clients are subscribed to this instrument
    for (const [socketId, subscribedIds] of this.subscriptions.entries()) {
      if (subscribedIds.has(instrumentId)) {
        this.server.to(socketId).emit('prices:update', [instrumentUpdate]);
      }
    }
  }
}

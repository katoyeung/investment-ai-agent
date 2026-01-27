import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { MarketDataService } from "./market-data.service";

@WebSocketGateway({
  path: "/ws/market",
  cors: { origin: "*" },
})
export class MarketDataGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private clients: Map<Socket, Set<string>> = new Map();

  constructor(private readonly marketDataService: MarketDataService) {}

  afterInit() {
    console.log("Market WebSocket Gateway initialized on /ws/market");
  }

  handleConnection(client: Socket) {
    console.log(`Client connected: ${client.id}`);
    this.clients.set(client, new Set());
  }

  handleDisconnect(client: Socket) {
    this.clients.delete(client);
    console.log(`Client disconnected: ${client.id}`);
  }

  // Handle subscribe event from client
  @SubscribeMessage("subscribe")
  handleSubscribe(client: Socket, payload: { symbols: string[] }) {
    const { symbols } = payload;
    const subscribedSymbols = this.clients.get(client) || new Set();

    for (const symbol of symbols) {
      this.marketDataService.subscribe(symbol);
      subscribedSymbols.add(symbol);
    }

    client.emit("subscribed", { symbols });
  }

  // Handle unsubscribe event from client
  @SubscribeMessage("unsubscribe")
  handleUnsubscribe(client: Socket, payload: { symbols: string[] }) {
    const { symbols } = payload;
    const subscribedSymbols = this.clients.get(client);

    for (const symbol of symbols) {
      this.marketDataService.unsubscribe(symbol);
      subscribedSymbols?.delete(symbol);
    }

    client.emit("unsubscribed", { symbols });
  }

  // Broadcast price update to all subscribed clients
  broadcastPrice(symbol: string, data: any) {
    this.server.emit("price", {
      symbol,
      ...data,
    });
  }

  getSubscriptions() {
    const subscriptions: Record<string, number> = {};

    this.clients.forEach((symbols) => {
      symbols.forEach((symbol) => {
        subscriptions[symbol] = (subscriptions[symbol] || 0) + 1;
      });
    });

    return subscriptions;
  }
}

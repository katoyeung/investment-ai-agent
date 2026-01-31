'use client';

import { createContext, useContext, useEffect, useState, useRef, ReactNode } from 'react';

interface Price {
  symbol: string;
  price: number;
  change24h: number;
  changePercent24h: number;
  volume24h?: number;
  timestamp: Date;
}

interface ScreenerWebSocketContextValue {
  prices: Record<string, Price>;
  isConnected: boolean;
  lastUpdate: Date | null;
  subscribe: (symbols: string[]) => void;
  unsubscribe: (symbols: string[]) => void;
}

const ScreenerWebSocketContext = createContext<ScreenerWebSocketContextValue>({
  prices: {},
  isConnected: false,
  lastUpdate: null,
  subscribe: () => {},
  unsubscribe: () => {},
});

export function useScreenerWebSocket() {
  const context = useContext(ScreenerWebSocketContext);
  if (!context) {
    throw new Error('useScreenerWebSocket must be used within ScreenerWebSocketProvider');
  }
  return context;
}

interface ScreenerWebSocketProviderProps {
  children: ReactNode;
}

export function ScreenerWebSocketProvider({ children }: ScreenerWebSocketProviderProps) {
  const [prices, setPrices] = useState<Record<string, Price>>({});
  const [isConnected, setIsConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const socketRef = useRef<any>(null);
  const subscribedSymbolsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let mounted = true;

    const initSocket = async () => {
      try {
        // Dynamic import for socket.io-client (SSR-safe)
        const { io } = await import('socket.io-client');
        const wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3002';

        const socket = io(wsUrl, {
          path: '/ws/market',
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: 5,
          reconnectionDelay: 1000,
        });

        if (!mounted) {
          socket.disconnect();
          return;
        }

        socketRef.current = socket;

        socket.on('connect', () => {
          console.log('[ScreenerWebSocket] Connected');
          setIsConnected(true);

          // Re-subscribe to symbols after reconnection
          if (subscribedSymbolsRef.current.size > 0) {
            socket.emit('subscribe', {
              symbols: Array.from(subscribedSymbolsRef.current),
            });
          }
        });

        socket.on('price', (data: Price) => {
          setPrices((prev) => ({
            ...prev,
            [data.symbol]: {
              ...data,
              timestamp: new Date(data.timestamp),
            },
          }));
          setLastUpdate(new Date());
        });

        socket.on('subscribed', (data: { symbols: string[] }) => {
          console.log('[ScreenerWebSocket] Subscribed to symbols:', data.symbols);
        });

        socket.on('unsubscribed', (data: { symbols: string[] }) => {
          console.log('[ScreenerWebSocket] Unsubscribed from symbols:', data.symbols);
        });

        socket.on('disconnect', () => {
          console.log('[ScreenerWebSocket] Disconnected');
          setIsConnected(false);
        });

        socket.on('connect_error', (error) => {
          console.error('[ScreenerWebSocket] Connection error:', error);
        });
      } catch (error) {
        console.error('[ScreenerWebSocket] Failed to initialize socket:', error);
      }
    };

    initSocket();

    return () => {
      mounted = false;
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  const subscribe = (symbols: string[]) => {
    if (!socketRef.current || !isConnected) {
      // Queue symbols for subscription when connected
      symbols.forEach(s => subscribedSymbolsRef.current.add(s));
      return;
    }

    const newSymbols = symbols.filter(s => !subscribedSymbolsRef.current.has(s));
    if (newSymbols.length > 0) {
      newSymbols.forEach(s => subscribedSymbolsRef.current.add(s));
      socketRef.current.emit('subscribe', { symbols: newSymbols });
    }
  };

  const unsubscribe = (symbols: string[]) => {
    if (!socketRef.current) return;

    symbols.forEach(s => subscribedSymbolsRef.current.delete(s));
    socketRef.current.emit('unsubscribe', { symbols });

    // Remove prices from state
    setPrices((prev) => {
      const updated = { ...prev };
      symbols.forEach(s => delete updated[s]);
      return updated;
    });
  };

  return (
    <ScreenerWebSocketContext.Provider
      value={{
        prices,
        isConnected,
        lastUpdate,
        subscribe,
        unsubscribe,
      }}
    >
      {children}
    </ScreenerWebSocketContext.Provider>
  );
}

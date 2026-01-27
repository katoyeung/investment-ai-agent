"use client";

import { useEffect, useState, useRef } from "react";

interface Price {
  symbol: string;
  price: number;
  change24h: number;
  changePercent24h: number;
}

interface LivePricesProps {
  symbols: string[];
}

export function LivePrices({ symbols }: LivePricesProps) {
  const [prices, setPrices] = useState<Record<string, Price>>({});
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<any>(null);

  useEffect(() => {
    let mounted = true;

    const initSocket = async () => {
      try {
        // Dynamic import for socket.io-client (SSR-safe)
        const { io } = await import("socket.io-client");
        const wsUrl = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:3008";

        const socket = io(wsUrl, {
          path: "/ws/market",
          transports: ["websocket", "polling"],
          reconnection: true,
          reconnectionAttempts: 5,
          reconnectionDelay: 1000,
        });

        if (!mounted) {
          socket.disconnect();
          return;
        }

        socketRef.current = socket;

        socket.on("connect", () => {
          console.log("Socket.IO connected");
          setIsConnected(true);

          // Subscribe to symbols
          socket.emit("subscribe", { symbols });
        });

        socket.on("price", (data: Price) => {
          setPrices((prev) => ({
            ...prev,
            [data.symbol]: data,
          }));
        });

        socket.on("subscribed", (data: { symbols: string[] }) => {
          console.log("Subscribed to symbols:", data.symbols);
        });

        socket.on("disconnect", () => {
          console.log("Socket.IO disconnected");
          setIsConnected(false);
        });

        socket.on("connect_error", (error) => {
          console.error("Socket.IO error:", error);
        });
      } catch (error) {
        console.error("Failed to initialize socket:", error);
      }
    };

    initSocket();

    return () => {
      mounted = false;
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, [symbols]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
        <span
          className={`h-2 w-2 rounded-full ${
            isConnected ? "bg-green-500" : "bg-gray-400"
          }`}
        />
        {isConnected ? "Live" : "Connecting..."}
      </div>

      {symbols.map((symbol) => {
        const price = prices[symbol];
        return (
          <div
            key={symbol}
            className="flex items-center justify-between rounded border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800"
          >
            <div>
              <p className="font-medium dark:text-white">{symbol}</p>
              {price && (
                <p
                  className={`text-sm ${
                    price.changePercent24h >= 0 ? "text-green-600" : "text-red-600"
                  }`}
                >
                  {price.changePercent24h >= 0 ? "+" : ""}
                  {price.changePercent24h?.toFixed(2)}%
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="font-semibold dark:text-white">
                {price ? `$${price.price.toLocaleString()}` : "---"}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

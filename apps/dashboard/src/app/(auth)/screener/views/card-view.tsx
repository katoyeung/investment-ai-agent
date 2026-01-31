'use client';

import { useScreenerWebSocket } from '@/contexts/ScreenerWebSocketContext';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { useEffect, useState } from 'react';

interface Instrument {
  id: string;
  symbol: string;
  name: string | null;
  type: string;
  exchange: string;
  currentPrice?: number;
  priceChangePercent?: number;
  priceChange24h?: number;
  volume24h?: number;
  marketCap?: number;
  sector?: string;
  industry?: string;
  lastUpdate?: Date;
}

interface CardViewProps {
  instruments: Instrument[];
  loading?: boolean;
}

export function CardView({ instruments, loading }: CardViewProps) {
  const { prices, isConnected, lastUpdate, subscribe } = useScreenerWebSocket();
  const [prevPrices, setPrevPrices] = useState<Record<string, number>>({});

  // Subscribe to all symbols
  useEffect(() => {
    if (instruments.length > 0) {
      const symbols = instruments.map(i => i.symbol);
      subscribe(symbols);
    }
  }, [instruments, subscribe]);

  // Track previous prices for flash animation
  useEffect(() => {
    Object.entries(prices).forEach(([symbol, price]) => {
      if (prevPrices[symbol] !== price.price) {
        setPrevPrices(prev => ({ ...prev, [symbol]: price.price }));
      }
    });
  }, [prices]);

  const getPrice = (symbol: string): number | undefined => {
    return prices[symbol]?.price;
  };

  const getChange = (symbol: string): number | undefined => {
    return prices[symbol]?.changePercent24h;
  };

  const getVolume = (symbol: string): number | undefined => {
    return prices[symbol]?.volume24h;
  };

  const formatPrice = (price: number): string => {
    if (price >= 1000) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (price >= 1) return `$${price.toFixed(2)}`;
    return `$${price.toFixed(4)}`;
  };

  const formatMarketCap = (marketCap: number): string => {
    if (marketCap >= 1e12) return `$${(marketCap / 1e12).toFixed(2)}T`;
    if (marketCap >= 1e9) return `$${(marketCap / 1e9).toFixed(2)}B`;
    if (marketCap >= 1e6) return `$${(marketCap / 1e6).toFixed(2)}M`;
    return `$${marketCap.toLocaleString()}`;
  };

  const formatVolume = (volume: number): string => {
    if (volume >= 1e9) return `${(volume / 1e9).toFixed(2)}B`;
    if (volume >= 1e6) return `${(volume / 1e6).toFixed(2)}M`;
    if (volume >= 1e3) return `${(volume / 1e3).toFixed(2)}K`;
    return volume.toLocaleString();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-500 dark:text-slate-400">Loading instruments...</div>
      </div>
    );
  }

  if (instruments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4">
        <div className="text-slate-500 dark:text-slate-400">No instruments found</div>
        <div className="text-sm text-slate-400 dark:text-slate-500">
          Try adjusting your filters
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Status Bar */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
            <span className="text-slate-600 dark:text-slate-400">
              {isConnected ? 'Live' : 'Disconnected'}
            </span>
          </div>
          <span className="text-slate-500 dark:text-slate-500">|</span>
          <span className="text-slate-600 dark:text-slate-400">
            {instruments.length} instruments
          </span>
        </div>
        {lastUpdate && (
          <div className="text-xs text-slate-500 dark:text-slate-500">
            Updated {lastUpdate.toLocaleTimeString()}
          </div>
        )}
      </div>

      {/* Card Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {instruments.map((instrument) => {
          const price = getPrice(instrument.symbol);
          const change = getChange(instrument.symbol);
          const volume = getVolume(instrument.symbol) || instrument.volume24h;

          return (
            <div
              key={instrument.id}
              className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-4 hover:shadow-lg hover:border-slate-300 dark:hover:border-slate-700 transition-all"
            >
              {/* Header */}
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {instrument.symbol}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 truncate max-w-[150px]">
                    {instrument.name || '-'}
                  </p>
                </div>
                <div className="px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded text-xs font-medium text-slate-600 dark:text-slate-400">
                  {instrument.exchange}
                </div>
              </div>

              {/* Price */}
              <div className="mb-3">
                {price ? (
                  <>
                    <div className="text-2xl font-bold text-slate-900 dark:text-white">
                      {formatPrice(price)}
                    </div>
                    {change !== undefined && (
                      <div className={`flex items-center gap-1 text-sm font-medium mt-1 ${
                        change >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'
                      }`}>
                        {change > 0 && <TrendingUp className="h-4 w-4" />}
                        {change < 0 && <TrendingDown className="h-4 w-4" />}
                        {change === 0 && <Minus className="h-4 w-4" />}
                        {change >= 0 ? '+' : ''}{change.toFixed(2)}%
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-2xl font-bold text-slate-400 dark:text-slate-600">
                    ---
                  </div>
                )}
              </div>

              {/* Metrics Grid */}
              <div className="grid grid-cols-2 gap-2 text-sm">
                {volume && (
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Volume</div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {formatVolume(volume)}
                    </div>
                  </div>
                )}
                {instrument.marketCap && (
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Market Cap</div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {formatMarketCap(instrument.marketCap)}
                    </div>
                  </div>
                )}
                {instrument.sector && (
                  <div className="col-span-2">
                    <div className="text-slate-500 dark:text-slate-400">Sector</div>
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {instrument.sector}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
                <span>{instrument.type}</span>
                {instrument.lastUpdate && (
                  <span>{new Date(instrument.lastUpdate).toLocaleTimeString()}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

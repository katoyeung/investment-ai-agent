'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useScreenerWebSocket } from '@/contexts/ScreenerWebSocketContext';
import { ArrowUp, ArrowDown, Minus } from 'lucide-react';
import { ColumnConfig } from './column-picker';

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
  isStale?: boolean;
}

interface EnhancedResultsTableProps {
  results: Instrument[];
  total: number;
  loading: boolean;
  columns?: ColumnConfig[];
}

type SortField = 'symbol' | 'name' | 'type' | 'price' | 'change' | 'changeAbs' | 'bidAsk' | 'volume' | 'avgVolume' | 'marketCap' | 'exchange' | 'sector' | 'industry' | 'pe' | 'eps' | 'dividend' | '52week' | 'rsi' | 'sma50' | 'sma200' | 'perf1d' | 'perf1w' | 'perf1m' | 'perf3m' | 'perfYTD' | 'perf1y';
type SortDirection = 'asc' | 'desc' | null;

interface SortConfig {
  field: SortField;
  direction: SortDirection;
}

export function EnhancedResultsTable({ results, total, loading, columns = [] }: EnhancedResultsTableProps) {
  const { prices, isConnected, lastUpdate, subscribe } = useScreenerWebSocket();
  const [sortConfig, setSortConfig] = useState<SortConfig>({ field: 'symbol', direction: 'asc' });
  const [prevPrices, setPrevPrices] = useState<Record<string, number>>({});

  // Tooltip state
  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number } | null>(null);

  // Virtual scrolling state
  const ROW_HEIGHT = 48; // px per row
  const OVERSCAN = 5; // extra rows to render above/below viewport
  const [scrollTop, setScrollTop] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const tableBodyRef = useRef<HTMLTableSectionElement>(null);

  // Helper functions - defined before useMemo that uses them
  const getPrice = (symbol: string): number | undefined => {
    return prices[symbol]?.price;
  };

  const getChange = (symbol: string): number | undefined => {
    return prices[symbol]?.changePercent24h;
  };

  const getPriceDirection = (symbol: string): 'up' | 'down' | null => {
    const currentPrice = prices[symbol]?.price;
    const previousPrice = prevPrices[symbol];

    if (!currentPrice || !previousPrice) return null;
    if (currentPrice > previousPrice) return 'up';
    if (currentPrice < previousPrice) return 'down';
    return null;
  };

  // Subscribe to all visible symbols
  useEffect(() => {
    if (results.length > 0) {
      const symbols = results.map(r => r.symbol);
      subscribe(symbols);
    }
  }, [results, subscribe]);

  // Track previous prices for flash animation
  useEffect(() => {
    const newPrevPrices: Record<string, number> = {};
    Object.entries(prices).forEach(([symbol, price]) => {
      if (prevPrices[symbol] !== price.price) {
        newPrevPrices[symbol] = price.price;
      }
    });
    setPrevPrices(prev => ({ ...prev, ...newPrevPrices }));
  }, [prices]);

  // Sort and filter results
  const sortedResults = useMemo(() => {
    if (!sortConfig.direction) return results;

    const sorted = [...results].sort((a, b) => {
      let aValue: any;
      let bValue: any;

      switch (sortConfig.field) {
        case 'symbol':
          aValue = a.symbol;
          bValue = b.symbol;
          break;
        case 'name':
          aValue = a.name || '';
          bValue = b.name || '';
          break;
        case 'type':
          aValue = a.type;
          bValue = b.type;
          break;
        case 'price':
          // Try WebSocket price first, fall back to instrument price
          aValue = getPrice(a.symbol) ?? a.currentPrice ?? 0;
          bValue = getPrice(b.symbol) ?? b.currentPrice ?? 0;
          break;
        case 'change':
          // Try WebSocket change first, fall back to instrument change
          aValue = getChange(a.symbol) ?? a.priceChangePercent ?? 0;
          bValue = getChange(b.symbol) ?? b.priceChangePercent ?? 0;
          break;
        case 'volume':
          aValue = a.volume24h || 0;
          bValue = b.volume24h || 0;
          break;
        case 'marketCap':
          aValue = a.marketCap || 0;
          bValue = b.marketCap || 0;
          break;
        case 'exchange':
          aValue = a.exchange;
          bValue = b.exchange;
          break;
        case 'sector':
          aValue = a.sector || '';
          bValue = b.sector || '';
          break;
        case 'industry':
          aValue = a.industry || '';
          bValue = b.industry || '';
          break;
        default:
          // For future fields (pe, eps, dividend, rsi, etc.) - not implemented yet
          aValue = 0;
          bValue = 0;
          break;
      }

      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [results, sortConfig, prices, prevPrices]);

  const handleSort = (field: SortField) => {
    setSortConfig((prev) => {
      if (prev.field === field) {
        // Cycle: asc -> desc -> null
        if (prev.direction === 'asc') return { field, direction: 'desc' };
        if (prev.direction === 'desc') return { field, direction: null };
      }
      return { field, direction: 'asc' };
    });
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

  const truncateName = (name: string | null, maxLength: number = 25): string => {
    if (!name) return '-';
    if (name.length <= maxLength) return name;
    return name.substring(0, maxLength) + '...';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-500 dark:text-slate-400">Loading instruments...</div>
      </div>
    );
  }

  if (results.length === 0) {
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
    <div className="flex flex-col h-full">
      {/* Connection Status Bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm">
        <div className="flex items-center gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
            <span className="text-slate-600 dark:text-slate-400">
              {isConnected ? 'Live' : 'Disconnected'}
            </span>
          </div>
          <span className="text-slate-500 dark:text-slate-500">|</span>
          <span className="text-slate-600 dark:text-slate-400">
            {total.toLocaleString()} results
          </span>
        </div>
        {lastUpdate && (
          <div className="text-xs text-slate-500 dark:text-slate-500">
            Updated {lastUpdate.toLocaleTimeString()}
          </div>
        )}
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-white dark:bg-slate-950 z-10 shadow-sm">
            <tr>
              {columns.length > 0 && columns.filter(c => c.visible).map((column) => (
                column.sortable ? (
                  <SortableHeader
                    key={column.id}
                    label={column.label}
                    field={column.field}
                    sortConfig={sortConfig}
                    onSort={handleSort}
                    className={`px-4 py-3 text-${column.align || 'left'} text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider ${column.width}`}
                  />
                ) : (
                  <th
                    key={column.id}
                    className={`px-4 py-3 text-${column.align || 'left'} text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider ${column.width}`}
                  >
                    {column.label}
                  </th>
                )
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {sortedResults.map((instrument) => {
              // Get price from WebSocket first, fall back to instrument metadata
              const wsPrice = getPrice(instrument.symbol);
              const wsChange = getChange(instrument.symbol);
              const price = wsPrice ?? instrument.currentPrice;
              const change = wsChange ?? instrument.priceChangePercent;
              const direction = getPriceDirection(instrument.symbol);

              return (
                <tr
                  key={instrument.id}
                  className={`hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors ${
                    direction ? `flash-${direction}` : ''
                  }`}
                >
                  {columns.length > 0 && columns.filter(c => c.visible).map((column) => (
                    <td
                      key={column.id}
                      className={`px-4 py-3 ${column.align === 'right' ? 'text-right' : ''}`}
                    >
                      {column.field === 'symbol' && (
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {instrument.symbol}
                        </div>
                      )}
                      {column.field === 'name' && (
                        <div
                          className="text-sm text-slate-600 dark:text-slate-400 truncate cursor-help relative"
                          onMouseEnter={(e) => {
                            if (instrument.name && instrument.name.length > 25) {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setTooltip({
                                text: instrument.name,
                                x: rect.left,
                                y: rect.bottom + 5
                              });
                            }
                          }}
                          onMouseLeave={() => {
                            setTooltip(null);
                          }}
                        >
                          {truncateName(instrument.name)}
                        </div>
                      )}
                      {column.field === 'type' && (
                        <div className="text-sm text-slate-600 dark:text-slate-400">
                          {instrument.type || '-'}
                        </div>
                      )}
                      {column.field === 'price' && (
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {price ? formatPrice(price) : '-'}
                        </div>
                      )}
                      {column.field === 'change' && (
                        change !== undefined ? (
                          <div className={`flex items-center justify-end gap-1 text-sm font-medium ${
                            change >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'
                          }`}>
                            {change > 0 && <ArrowUp className="h-3 w-3" />}
                            {change < 0 && <ArrowDown className="h-3 w-3" />}
                            {change === 0 && <Minus className="h-3 w-3" />}
                            {change >= 0 ? '+' : ''}{change.toFixed(2)}%
                          </div>
                        ) : (
                          <div className="text-slate-400 dark:text-slate-600">-</div>
                        )
                      )}
                      {column.field === 'volume' && (
                        <div className="text-sm text-slate-600 dark:text-slate-400">
                          {instrument.volume24h ? formatVolume(instrument.volume24h) : '-'}
                        </div>
                      )}
                      {column.field === 'marketCap' && (
                        <div className="text-sm text-slate-600 dark:text-slate-400">
                          {instrument.marketCap ? formatMarketCap(instrument.marketCap) : '-'}
                        </div>
                      )}
                      {column.field === 'sector' && (
                        <div className="text-sm text-slate-600 dark:text-slate-400">
                          {instrument.sector || '-'}
                        </div>
                      )}
                      {column.field === 'industry' && (
                        <div className="text-sm text-slate-600 dark:text-slate-400">
                          {instrument.industry || '-'}
                        </div>
                      )}
                      {column.field === 'exchange' && (
                        <div className="text-sm text-slate-600 dark:text-slate-400">
                          {instrument.exchange}
                        </div>
                      )}
                      {/* Future fields - not implemented yet */}
                      {(column.field === 'changeAbs' || column.field === 'bidAsk' ||
                        column.field === 'avgVolume' || column.field === 'pe' ||
                        column.field === 'eps' || column.field === 'dividend' ||
                        column.field === '52week' || column.field === 'rsi' ||
                        column.field === 'sma50' || column.field === 'sma200' ||
                        column.field === 'perf1d' || column.field === 'perf1w' ||
                        column.field === 'perf1m' || column.field === 'perf3m' ||
                        column.field === 'perfYTD' || column.field === 'perf1y') && (
                        <div className="text-sm text-slate-400 dark:text-slate-600">
                          -
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div
          className="fixed z-50 px-3 py-2 text-sm bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded shadow-lg pointer-events-none max-w-md"
          style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
        >
          {tooltip.text}
        </div>
      )}
    </div>
  );
}

interface SortableHeaderProps {
  label: string;
  field: SortField;
  sortConfig: SortConfig;
  onSort: (field: SortField) => void;
  className?: string;
}

function SortableHeader({ label, field, sortConfig, onSort, className }: SortableHeaderProps) {
  const isActive = sortConfig.field === field;
  const direction = isActive ? sortConfig.direction : null;

  return (
    <th
      className={`${className} cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors select-none`}
      onClick={() => onSort(field)}
    >
      <div className="flex items-center gap-1">
        {label}
        {direction && (
          <span className="text-slate-400">
            {direction === 'asc' ? '↑' : '↓'}
          </span>
        )}
      </div>
    </th>
  );
}

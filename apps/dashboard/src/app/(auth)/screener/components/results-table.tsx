'use client';

import { useState, useEffect } from 'react';
import { ArrowUpDown, TrendingUp, TrendingDown } from 'lucide-react';
import { Instrument } from '@/lib/types/screener';

interface ResultsTableProps {
  results: Instrument[];
  total: number;
  loading: boolean;
}

type SortField = 'symbol' | 'name' | 'type' | 'currentPrice' | 'priceChangePercent' | 'marketCap';

export default function ResultsTable({ results, total, loading }: ResultsTableProps) {
  const [sortField, setSortField] = useState<SortField>('symbol');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const sortedResults = [...results].sort((a, b) => {
    const aVal = a[sortField];
    const bVal = b[sortField];

    if (aVal === undefined || aVal === null) return 1;
    if (bVal === undefined || bVal === null) return -1;

    if (typeof aVal === 'number' && typeof bVal === 'number') {
      return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
    }

    const aStr = String(aVal);
    const bStr = String(bVal);
    return sortOrder === 'asc'
      ? aStr.localeCompare(bStr)
      : bStr.localeCompare(aStr);
  });

  const formatPrice = (price: number) => {
    if (price >= 1000) {
      return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return price.toFixed(price < 1 ? 4 : 2);
  };

  const formatMarketCap = (marketCap: number) => {
    if (marketCap >= 1_000_000_000_000) {
      return `$${(marketCap / 1_000_000_000_000).toFixed(1)}T`;
    }
    if (marketCap >= 1_000_000_000) {
      return `$${(marketCap / 1_000_000_000).toFixed(1)}B`;
    }
    if (marketCap >= 1_000_000) {
      return `$${(marketCap / 1_000_000).toFixed(1)}M`;
    }
    return `$${marketCap.toLocaleString()}`;
  };

  const formatChangePercent = (change: number) => {
    const sign = change >= 0 ? '+' : '';
    return `${sign}${change.toFixed(2)}%`;
  };

  const truncateName = (name: string, maxLength: number = 25) => {
    if (!name || name.length <= maxLength) {
      return name;
    }
    return name.substring(0, maxLength) + '...';
  };

  return (
    <div className="flex-1 flex flex-col bg-gray-900 overflow-hidden">
      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full">
          <thead className="sticky top-0 bg-gray-900 border-b border-gray-800">
            <tr>
              <th
                onClick={() => handleSort('symbol')}
                className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider cursor-pointer hover:text-white"
              >
                <div className="flex items-center gap-1">
                  Symbol
                  <ArrowUpDown size={12} />
                </div>
              </th>
              <th
                onClick={() => handleSort('name')}
                className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider cursor-pointer hover:text-white"
              >
                <div className="flex items-center gap-1">
                  Name
                  <ArrowUpDown size={12} />
                </div>
              </th>
              <th
                onClick={() => handleSort('type')}
                className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider cursor-pointer hover:text-white"
              >
                <div className="flex items-center gap-1">
                  Type
                  <ArrowUpDown size={12} />
                </div>
              </th>
              <th
                onClick={() => handleSort('currentPrice')}
                className="px-4 py-3 text-right text-xs font-medium text-gray-400 uppercase tracking-wider cursor-pointer hover:text-white"
              >
                <div className="flex items-center justify-end gap-1">
                  Price
                  <ArrowUpDown size={12} />
                </div>
              </th>
              <th
                onClick={() => handleSort('priceChangePercent')}
                className="px-4 py-3 text-right text-xs font-medium text-gray-400 uppercase tracking-wider cursor-pointer hover:text-white"
              >
                <div className="flex items-center justify-end gap-1">
                  Change
                  <ArrowUpDown size={12} />
                </div>
              </th>
              <th
                onClick={() => handleSort('marketCap')}
                className="px-4 py-3 text-right text-xs font-medium text-gray-400 uppercase tracking-wider cursor-pointer hover:text-white"
              >
                <div className="flex items-center justify-end gap-1">
                  Market Cap
                  <ArrowUpDown size={12} />
                </div>
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                Sector
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                  Loading...
                </td>
              </tr>
            ) : results.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                  No results found. Try adjusting your filters.
                </td>
              </tr>
            ) : (
              sortedResults.map((instrument) => (
                <tr
                  key={instrument.id}
                  className="hover:bg-gray-800 transition-colors cursor-pointer"
                >
                  <td className="px-4 py-3 text-sm font-medium text-white">
                    {instrument.symbol}
                  </td>
                  <td
                    className="px-4 py-3 text-sm text-gray-300"
                    title={instrument.name || undefined}
                  >
                    {truncateName(instrument.name || '')}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-400">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-800 text-gray-300">
                      {instrument.type}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-right text-white font-mono">
                    {instrument.currentPrice !== undefined
                      ? formatPrice(instrument.currentPrice)
                      : '-'}
                  </td>
                  <td className="px-4 py-3 text-sm text-right">
                    {instrument.priceChangePercent !== undefined ? (
                      <span
                        className={`inline-flex items-center gap-1 ${
                          instrument.priceChangePercent >= 0
                            ? 'text-green-400'
                            : 'text-red-400'
                        }`}
                      >
                        {instrument.priceChangePercent >= 0 ? (
                          <TrendingUp size={14} />
                        ) : (
                          <TrendingDown size={14} />
                        )}
                        {formatChangePercent(instrument.priceChangePercent)}
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-right text-gray-300">
                    {instrument.marketCap !== undefined
                      ? formatMarketCap(instrument.marketCap)
                      : '-'}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-400">
                    {instrument.sector || '-'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-gray-800">
        <div className="flex items-center justify-between text-sm text-gray-400">
          <span>Showing {results.length} of {total} results</span>
          <div className="flex gap-2">
            <button className="px-3 py-1 bg-gray-800 hover:bg-gray-700 rounded disabled:opacity-50" disabled>
              Previous
            </button>
            <button className="px-3 py-1 bg-gray-800 hover:bg-gray-700 rounded disabled:opacity-50" disabled>
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

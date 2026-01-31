'use client';

import { ScreenerFilter } from '@/lib/types/screener';
import { X, Plus, Filter } from 'lucide-react';

interface FilterPill {
  key: string;
  category: string;
  label: string;
  value: any;
}

interface FilterPillsProps {
  filters: ScreenerFilter;
  onRemove: (key: string) => void;
  onClearAll: () => void;
  onAddFilter: () => void;
}

export function FilterPills({ filters, onRemove, onClearAll, onAddFilter }: FilterPillsProps) {
  const pills: FilterPill[] = [];

  // Asset types
  if (filters.type && filters.type.length > 0) {
    pills.push({
      key: 'type',
      category: 'Type',
      label: filters.type.join(', '),
      value: filters.type,
    });
  }

  // Market cap
  if (filters.marketCap) {
    const parts: string[] = [];
    if (filters.marketCap.gt !== undefined) parts.push(`>$${(filters.marketCap.gt / 1e9).toFixed(0)}B`);
    if (filters.marketCap.lt !== undefined) parts.push(`<$${(filters.marketCap.lt / 1e9).toFixed(0)}B`);
    if (parts.length > 0) {
      pills.push({
        key: 'marketCap',
        category: 'Market Cap',
        label: parts.join(', '),
        value: filters.marketCap,
      });
    }
  }

  // Sectors
  if (filters.sector && filters.sector.length > 0) {
    pills.push({
      key: 'sector',
      category: 'Sector',
      label: filters.sector.length === 1 ? filters.sector[0] : `${filters.sector.length} sectors`,
      value: filters.sector,
    });
  }

  // Industries
  if (filters.industry && filters.industry.length > 0) {
    pills.push({
      key: 'industry',
      category: 'Industry',
      label: filters.industry.length === 1 ? filters.industry[0] : `${filters.industry.length} industries`,
      value: filters.industry,
    });
  }

  // Exchanges
  if (filters.exchange && filters.exchange.length > 0) {
    pills.push({
      key: 'exchange',
      category: 'Exchange',
      label: filters.exchange.join(', '),
      value: filters.exchange,
    });
  }

  // Price range
  if (filters.price) {
    const parts: string[] = [];
    if (filters.price.gt !== undefined) parts.push(`>$${filters.price.gt}`);
    if (filters.price.lt !== undefined) parts.push(`<$${filters.price.lt}`);
    if (parts.length > 0) {
      pills.push({
        key: 'price',
        category: 'Price',
        label: parts.join(', '),
        value: filters.price,
      });
    }
  }

  return (
    <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm">
      <Filter className="h-4 w-4 text-slate-400" />
      {pills.length === 0 ? (
        <span className="text-sm text-slate-500 dark:text-slate-400">
          No active filters
        </span>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 flex-1">
            {pills.map(pill => (
              <div
                key={pill.key}
                className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-md text-sm"
              >
                <span className="text-xs font-medium text-blue-700 dark:text-blue-300">
                  {pill.category}:
                </span>
                <span className="text-blue-900 dark:text-blue-100">{pill.label}</span>
                <button
                  onClick={() => onRemove(pill.key)}
                  className="ml-1 p-0.5 hover:bg-blue-200 dark:hover:bg-blue-800 rounded transition-colors"
                >
                  <X className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                </button>
              </div>
            ))}
          </div>
          <button
            onClick={onClearAll}
            className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
          >
            Clear All
          </button>
        </>
      )}
      <button
        onClick={onAddFilter}
        className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors"
      >
        <Plus className="h-4 w-4" />
        Add Filter
      </button>
    </div>
  );
}

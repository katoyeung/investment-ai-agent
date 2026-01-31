'use client';

import { useState } from 'react';
import { X, Check, Grid3x3, TrendingUp, DollarSign, BarChart3, Activity } from 'lucide-react';

export interface ColumnConfig {
  id: string;
  label: string;
  field: 'symbol' | 'name' | 'type' | 'price' | 'change' | 'changeAbs' | 'bidAsk' | 'volume' | 'avgVolume' | 'marketCap' | 'pe' | 'eps' | 'dividend' | '52week' | 'rsi' | 'sma50' | 'sma200' | 'perf1d' | 'perf1w' | 'perf1m' | 'perf3m' | 'perfYTD' | 'perf1y' | 'sector' | 'industry' | 'exchange';
  width: string;
  sortable: boolean;
  visible: boolean;
  category: 'essential' | 'price' | 'valuation' | 'technical' | 'performance';
  align?: 'left' | 'right';
}

export interface SavedColumnConfig {
  id: string;
  name: string;
  columns: ColumnConfig[];
  isDefault: boolean;
}

interface ColumnPickerProps {
  columns: ColumnConfig[];
  onChange: (columns: ColumnConfig[]) => void;
  isOpen: boolean;
  onClose: () => void;
}

const DEFAULT_COLUMNS: ColumnConfig[] = [
  // Essential
  { id: 'symbol', label: 'Symbol', field: 'symbol', width: '100px', sortable: true, visible: true, category: 'essential', align: 'left' },
  { id: 'name', label: 'Name', field: 'name', width: '180px', sortable: true, visible: true, category: 'essential', align: 'left' },
  { id: 'type', label: 'Type', field: 'type', width: '80px', sortable: true, visible: false, category: 'essential', align: 'left' },
  { id: 'exchange', label: 'Exchange', field: 'exchange', width: '100px', sortable: true, visible: true, category: 'essential', align: 'left' },
  { id: 'sector', label: 'Sector', field: 'sector', width: '140px', sortable: true, visible: true, category: 'essential', align: 'left' },
  { id: 'industry', label: 'Industry', field: 'industry', width: '140px', sortable: true, visible: false, category: 'essential', align: 'left' },
  // Price
  { id: 'price', label: 'Price', field: 'price', width: '100px', sortable: true, visible: true, category: 'price', align: 'right' },
  { id: 'change', label: 'Change %', field: 'change', width: '90px', sortable: true, visible: true, category: 'price', align: 'right' },
  { id: 'changeAbs', label: 'Change $', field: 'changeAbs', width: '90px', sortable: true, visible: false, category: 'price', align: 'right' },
  { id: 'bidAsk', label: 'Bid/Ask', field: 'bidAsk', width: '120px', sortable: false, visible: false, category: 'price', align: 'right' },
  { id: 'volume', label: 'Volume', field: 'volume', width: '100px', sortable: true, visible: true, category: 'price', align: 'right' },
  { id: 'avgVolume', label: 'Avg Volume', field: 'avgVolume', width: '100px', sortable: true, visible: false, category: 'price', align: 'right' },
  // Valuation
  { id: 'marketCap', label: 'Market Cap', field: 'marketCap', width: '100px', sortable: true, visible: true, category: 'valuation', align: 'right' },
  { id: 'pe', label: 'P/E Ratio', field: 'pe', width: '80px', sortable: true, visible: false, category: 'valuation', align: 'right' },
  { id: 'eps', label: 'EPS', field: 'eps', width: '80px', sortable: true, visible: false, category: 'valuation', align: 'right' },
  { id: 'dividend', label: 'Div Yield', field: 'dividend', width: '90px', sortable: true, visible: false, category: 'valuation', align: 'right' },
  // Technical
  { id: '52week', label: '52W Range', field: '52week', width: '150px', sortable: false, visible: false, category: 'technical', align: 'right' },
  { id: 'rsi', label: 'RSI', field: 'rsi', width: '80px', sortable: true, visible: false, category: 'technical', align: 'right' },
  { id: 'sma50', label: 'SMA 50', field: 'sma50', width: '90px', sortable: true, visible: false, category: 'technical', align: 'right' },
  { id: 'sma200', label: 'SMA 200', field: 'sma200', width: '90px', sortable: true, visible: false, category: 'technical', align: 'right' },
  // Performance
  { id: 'perf1d', label: '1D', field: 'perf1d', width: '70px', sortable: true, visible: false, category: 'performance', align: 'right' },
  { id: 'perf1w', label: '1W', field: 'perf1w', width: '70px', sortable: true, visible: false, category: 'performance', align: 'right' },
  { id: 'perf1m', label: '1M', field: 'perf1m', width: '70px', sortable: true, visible: false, category: 'performance', align: 'right' },
  { id: 'perf3m', label: '3M', field: 'perf3m', width: '70px', sortable: true, visible: false, category: 'performance', align: 'right' },
  { id: 'perfYTD', label: 'YTD', field: 'perfYTD', width: '70px', sortable: true, visible: false, category: 'performance', align: 'right' },
  { id: 'perf1y', label: '1Y', field: 'perf1y', width: '70px', sortable: true, visible: false, category: 'performance', align: 'right' },
];

const PRESET_CONFIGS: SavedColumnConfig[] = [
  {
    id: 'day-trading',
    name: 'Day Trading',
    isDefault: true,
    columns: [
      { id: 'symbol', label: 'Symbol', field: 'symbol', width: '100px', sortable: true, visible: true, category: 'essential', align: 'left' },
      { id: 'price', label: 'Price', field: 'price', width: '100px', sortable: true, visible: true, category: 'price', align: 'right' },
      { id: 'change', label: 'Change %', field: 'change', width: '90px', sortable: true, visible: true, category: 'price', align: 'right' },
      { id: 'volume', label: 'Volume', field: 'volume', width: '100px', sortable: true, visible: true, category: 'price', align: 'right' },
      { id: 'rsi', label: 'RSI', field: 'rsi', width: '80px', sortable: true, visible: true, category: 'technical', align: 'right' },
    ],
  },
  {
    id: 'swing-trading',
    name: 'Swing Trading',
    isDefault: true,
    columns: [
      { id: 'symbol', label: 'Symbol', field: 'symbol', width: '100px', sortable: true, visible: true, category: 'essential', align: 'left' },
      { id: 'price', label: 'Price', field: 'price', width: '100px', sortable: true, visible: true, category: 'price', align: 'right' },
      { id: 'change', label: 'Change %', field: 'change', width: '90px', sortable: true, visible: true, category: 'price', align: 'right' },
      { id: '52week', label: '52W Range', field: '52week', width: '150px', sortable: false, visible: true, category: 'technical', align: 'right' },
      { id: 'sma50', label: 'SMA 50', field: 'sma50', width: '90px', sortable: true, visible: true, category: 'technical', align: 'right' },
      { id: 'sma200', label: 'SMA 200', field: 'sma200', width: '90px', sortable: true, visible: true, category: 'technical', align: 'right' },
      { id: 'volume', label: 'Volume', field: 'volume', width: '100px', sortable: true, visible: true, category: 'price', align: 'right' },
    ],
  },
  {
    id: 'investing',
    name: 'Long-term Investing',
    isDefault: true,
    columns: [
      { id: 'symbol', label: 'Symbol', field: 'symbol', width: '100px', sortable: true, visible: true, category: 'essential', align: 'left' },
      { id: 'name', label: 'Name', field: 'name', width: '180px', sortable: true, visible: true, category: 'essential', align: 'left' },
      { id: 'price', label: 'Price', field: 'price', width: '100px', sortable: true, visible: true, category: 'price', align: 'right' },
      { id: 'marketCap', label: 'Market Cap', field: 'marketCap', width: '100px', sortable: true, visible: true, category: 'valuation', align: 'right' },
      { id: 'pe', label: 'P/E Ratio', field: 'pe', width: '80px', sortable: true, visible: true, category: 'valuation', align: 'right' },
      { id: 'eps', label: 'EPS', field: 'eps', width: '80px', sortable: true, visible: true, category: 'valuation', align: 'right' },
      { id: 'dividend', label: 'Div Yield', field: 'dividend', width: '90px', sortable: true, visible: true, category: 'valuation', align: 'right' },
      { id: 'sector', label: 'Sector', field: 'sector', width: '140px', sortable: true, visible: true, category: 'essential', align: 'left' },
    ],
  },
];

const CATEGORY_ICONS = {
  essential: Grid3x3,
  price: DollarSign,
  valuation: TrendingUp,
  technical: BarChart3,
  performance: Activity,
};

const CATEGORY_LABELS = {
  essential: 'Essential',
  price: 'Price & Volume',
  valuation: 'Valuation',
  technical: 'Technical',
  performance: 'Performance',
};

export function ColumnPicker({ columns, onChange, isOpen, onClose }: ColumnPickerProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  if (!isOpen) return null;

  const filteredColumns = DEFAULT_COLUMNS.filter(col => {
    const matchesCategory = selectedCategory === 'all' || col.category === selectedCategory;
    const matchesSearch = col.label.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const visibleCount = columns.filter(c => c.visible).length;

  const handleToggle = (columnId: string) => {
    const updated = columns.map(col =>
      col.id === columnId ? { ...col, visible: !col.visible } : col
    );
    onChange(updated);
  };

  const handleLoadPreset = (preset: SavedColumnConfig) => {
    onChange(preset.columns);
  };

  const handleSelectAll = () => {
    const updated = columns.map(col => ({ ...col, visible: true }));
    onChange(updated);
  };

  const handleClearAll = () => {
    const updated = columns.map(col => ({ ...col, visible: false }));
    onChange(updated);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-slate-900 rounded-lg shadow-xl w-full max-w-4xl max-h-[80vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-700">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Customize Columns
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {visibleCount} columns selected
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>

        <div className="flex h-[600px]">
          {/* Sidebar - Presets & Categories */}
          <div className="w-64 border-r border-slate-200 dark:border-slate-700 p-4 overflow-y-auto">
            {/* Presets */}
            <div className="mb-6">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                Presets
              </h3>
              <div className="space-y-1">
                {PRESET_CONFIGS.map(preset => (
                  <button
                    key={preset.id}
                    onClick={() => handleLoadPreset(preset)}
                    className="w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-700 dark:text-slate-300"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Categories */}
            <div>
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                Categories
              </h3>
              <div className="space-y-1">
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`w-full text-left px-3 py-2 text-sm rounded-lg transition-colors ${
                    selectedCategory === 'all'
                      ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 font-medium'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  All Columns
                </button>
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => {
                  const Icon = CATEGORY_ICONS[key as keyof typeof CATEGORY_ICONS];
                  return (
                    <button
                      key={key}
                      onClick={() => setSelectedCategory(key)}
                      className={`w-full text-left px-3 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
                        selectedCategory === key
                          ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 font-medium'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1 flex flex-col">
            {/* Search & Actions */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-3 mb-3">
                <input
                  type="text"
                  placeholder="Search columns..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="flex-1 px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSelectAll}
                  className="px-3 py-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors"
                >
                  Select All
                </button>
                <button
                  onClick={handleClearAll}
                  className="px-3 py-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Clear All
                </button>
              </div>
            </div>

            {/* Column List */}
            <div className="flex-1 overflow-y-auto p-4">
              <div className="grid grid-cols-2 gap-2">
                {filteredColumns.map(column => {
                  const isVisible = columns.find(c => c.id === column.id)?.visible ?? false;
                  return (
                    <button
                      key={column.id}
                      onClick={() => handleToggle(column.id)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border transition-colors text-left ${
                        isVisible
                          ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className={`flex-shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center ${
                        isVisible
                          ? 'border-blue-500 bg-blue-500'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}>
                        {isVisible && <Check className="h-3 w-3 text-white" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`text-sm font-medium truncate ${
                          isVisible
                            ? 'text-slate-900 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}>
                          {column.label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-500">
                          {column.width}px
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
          >
            Apply Changes
          </button>
        </div>
      </div>
    </div>
  );
}

export { DEFAULT_COLUMNS, PRESET_CONFIGS };

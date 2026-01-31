'use client';

import { useState, useEffect } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { ScreenerFilter, SCREENER_PRESETS, ASSET_TYPES, SECTORS, EXCHANGES } from '@/lib/types/screener';

interface FilterSidebarProps {
  filters: ScreenerFilter;
  onRun: (filters: ScreenerFilter) => void;
  loading: boolean;
}

interface SavedPreset {
  id: string;
  name: string;
  filters: ScreenerFilter;
  createdAt: string;
}

const STORAGE_KEY = 'saved-screener-presets';

export default function FilterSidebar({ filters, onRun, loading }: FilterSidebarProps) {
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    presets: true,
    saved: false,
    type: true,
    price: false,
    marketCap: false,
    sector: false,
    exchange: false,
  });
  const [showSaveInput, setShowSaveInput] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>([]);

  const [localFilters, setLocalFilters] = useState<ScreenerFilter>(filters);

  // Load saved presets from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        setSavedPresets(JSON.parse(stored));
      }
    } catch (error) {
      console.error('Failed to load saved presets:', error);
    }
  }, []);

  // Sync localFilters with filters prop (for localStorage persistence)
  useEffect(() => {
    console.log('FilterSidebar: syncing localFilters with filters prop:', filters);
    setLocalFilters(filters);
  }, [filters]);

  // Save presets to localStorage whenever they change
  const saveToLocalStorage = (presets: SavedPreset[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
      setSavedPresets(presets);
    } catch (error) {
      console.error('Failed to save presets:', error);
    }
  };

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const applyPreset = (presetFilters: ScreenerFilter) => {
    setLocalFilters(presetFilters);
    onRun(presetFilters);
  };

  const toggleType = (type: string) => {
    const newFilters = (() => {
      const types = localFilters.type?.includes(type)
        ? localFilters.type.filter((t) => t !== type)
        : [...(localFilters.type || []), type];
      return { ...localFilters, type: types.length > 0 ? types : undefined };
    })();
    setLocalFilters(newFilters);
    onRun(newFilters);
  };

  const toggleSector = (sector: string) => {
    const newFilters = (() => {
      const sectors = localFilters.sector?.includes(sector)
        ? localFilters.sector.filter((s) => s !== sector)
        : [...(localFilters.sector || []), sector];
      return { ...localFilters, sector: sectors.length > 0 ? sectors : undefined };
    })();
    setLocalFilters(newFilters);
    onRun(newFilters);
  };

  const toggleExchange = (exchange: string) => {
    const newFilters = (() => {
      const exchanges = localFilters.exchange?.includes(exchange)
        ? localFilters.exchange.filter((e) => e !== exchange)
        : [...(localFilters.exchange || []), exchange];
      return { ...localFilters, exchange: exchanges.length > 0 ? exchanges : undefined };
    })();
    setLocalFilters(newFilters);
    onRun(newFilters);
  };

  const handleSavePreset = () => {
    if (!saveName.trim()) return;

    const newPreset: SavedPreset = {
      id: Date.now().toString(),
      name: saveName.trim(),
      filters: { ...localFilters },
      createdAt: new Date().toISOString(),
    };

    const updated = [...savedPresets, newPreset];
    saveToLocalStorage(updated);
    setSaveName('');
    setShowSaveInput(false);
  };

  const handleDeletePreset = (id: string) => {
    const updated = savedPresets.filter((p) => p.id !== id);
    saveToLocalStorage(updated);
  };

  return (
    <div className="w-72 bg-white dark:bg-gray-900 border-r border-slate-200 dark:border-gray-800 overflow-y-auto p-4">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Filters</h2>

      {/* Presets */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('presets')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-slate-700 dark:text-gray-300 mb-2 hover:text-slate-900 dark:hover:text-white"
        >
          <span>Quick Presets</span>
          {expandedSections.presets ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.presets && (
          <div className="space-y-1 ml-2">
            {SCREENER_PRESETS.map((preset) => (
              <button
                key={preset.key}
                onClick={() => applyPreset(preset.filters)}
                className="block w-full text-left px-3 py-2 text-sm text-slate-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white rounded-md transition-colors"
              >
                {preset.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Saved Presets */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('saved')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-slate-700 dark:text-gray-300 mb-2 hover:text-slate-900 dark:hover:text-white"
        >
          <span>Saved Presets ({savedPresets.length})</span>
          {expandedSections.saved ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.saved && (
          <div className="space-y-1 ml-2">
            {savedPresets.length === 0 ? (
              <div className="px-3 py-2 text-sm text-slate-500 dark:text-gray-500">No saved presets</div>
            ) : (
              savedPresets.map((preset) => (
                <div
                  key={preset.id}
                  className="flex items-center justify-between group"
                >
                  <button
                    onClick={() => applyPreset(preset.filters)}
                    className="flex-1 text-left px-3 py-2 text-sm text-slate-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white rounded-md transition-colors"
                  >
                    {preset.name}
                  </button>
                  <button
                    onClick={() => handleDeletePreset(preset.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-500 transition-opacity"
                    title="Delete preset"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Asset Type */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('type')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-slate-700 dark:text-gray-300 mb-2 hover:text-slate-900 dark:hover:text-white"
        >
          <span>Asset Type</span>
          {expandedSections.type ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.type && (
          <div className="space-y-1 ml-2">
            {ASSET_TYPES.map((type) => (
              <label key={type.value} className="flex items-center space-x-2 text-sm text-slate-600 dark:text-gray-400">
                <input
                  type="checkbox"
                  checked={localFilters.type?.includes(type.value) || false}
                  onChange={() => toggleType(type.value)}
                  className="rounded border-slate-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-blue-500 focus:ring-blue-500"
                />
                <span>{type.label}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Price Range */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('price')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-slate-700 dark:text-gray-300 mb-2 hover:text-slate-900 dark:hover:text-white"
        >
          <span>Price Range</span>
          {expandedSections.price ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.price && (
          <div className="ml-2 space-y-2">
            <div>
              <label className="text-xs text-slate-500 dark:text-gray-500">Min Price</label>
              <input
                type="number"
                value={localFilters.price?.gt || ''}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : undefined;
                  setLocalFilters((prev) => ({
                    ...prev,
                    price: { ...prev.price, gt: val },
                  }));
                }}
                onBlur={() => onRun(localFilters)}
                placeholder="No min"
                className="w-full mt-1 px-3 py-2 bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-md text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 dark:text-gray-500">Max Price</label>
              <input
                type="number"
                value={localFilters.price?.lt || ''}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : undefined;
                  setLocalFilters((prev) => ({
                    ...prev,
                    price: { ...prev.price, lt: val },
                  }));
                }}
                onBlur={() => onRun(localFilters)}
                placeholder="No max"
                className="w-full mt-1 px-3 py-2 bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-md text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* Market Cap */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('marketCap')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-slate-700 dark:text-gray-300 mb-2 hover:text-slate-900 dark:hover:text-white"
        >
          <span>Market Cap</span>
          {expandedSections.marketCap ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.marketCap && (
          <div className="ml-2 space-y-1">
            {[
              { label: 'Mega Cap ($200B+)', value: 200_000_000_000 },
              { label: 'Large Cap ($10B-$200B)', value: 10_000_000_000 },
              { label: 'Mid Cap ($2B-$10B)', value: 2_000_000_000 },
              { label: 'Small Cap (<$2B)', value: 0 },
            ].map((cap) => (
              <button
                key={cap.label}
                onClick={() => {
                  let newFilters;
                  if (cap.label.startsWith('Small')) {
                    newFilters = { ...localFilters, marketCap: { lt: 2_000_000_000 } };
                  } else if (cap.label.startsWith('Mega')) {
                    newFilters = { ...localFilters, marketCap: { gt: 200_000_000_000 } };
                  } else if (cap.label.startsWith('Large')) {
                    newFilters = { ...localFilters, marketCap: { gt: 10_000_000_000, lt: 200_000_000_000 } };
                  } else {
                    newFilters = { ...localFilters, marketCap: { gt: 2_000_000_000, lt: 10_000_000_000 } };
                  }
                  setLocalFilters(newFilters);
                  onRun(newFilters);
                }}
                className="block w-full text-left px-3 py-2 text-sm text-slate-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white rounded-md transition-colors"
              >
                {cap.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sector */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('sector')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-slate-700 dark:text-gray-300 mb-2 hover:text-slate-900 dark:hover:text-white"
        >
          <span>Sector</span>
          {expandedSections.sector ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.sector && (
          <div className="space-y-1 ml-2 max-h-48 overflow-y-auto">
            {SECTORS.map((sector) => (
              <label key={sector} className="flex items-center space-x-2 text-sm text-slate-600 dark:text-gray-400">
                <input
                  type="checkbox"
                  checked={localFilters.sector?.includes(sector) || false}
                  onChange={() => toggleSector(sector)}
                  className="rounded border-slate-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-blue-500 focus:ring-blue-500"
                />
                <span>{sector}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Exchange */}
      <div className="mb-6">
        <button
          onClick={() => toggleSection('exchange')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-slate-700 dark:text-gray-300 mb-2 hover:text-slate-900 dark:hover:text-white"
        >
          <span>Exchange</span>
          {expandedSections.exchange ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.exchange && (
          <div className="space-y-1 ml-2">
            {EXCHANGES.map((exchange) => (
              <label key={exchange} className="flex items-center space-x-2 text-sm text-slate-600 dark:text-gray-400">
                <input
                  type="checkbox"
                  checked={localFilters.exchange?.includes(exchange) || false}
                  onChange={() => toggleExchange(exchange)}
                  className="rounded border-slate-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-blue-500 focus:ring-blue-500"
                />
                <span>{exchange}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Save Preset Button */}
      {showSaveInput ? (
        <div className="flex gap-2">
          <input
            type="text"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && handleSavePreset()}
            placeholder="Preset name..."
            className="flex-1 px-3 py-2 bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-md text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            onClick={handleSavePreset}
            className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-md transition-colors"
          >
            Save
          </button>
          <button
            onClick={() => {
              setShowSaveInput(false);
              setSaveName('');
            }}
            className="px-3 py-2 bg-slate-200 dark:bg-gray-700 hover:bg-slate-300 dark:hover:bg-gray-600 text-slate-700 dark:text-gray-300 text-sm font-medium rounded-md transition-colors"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          onClick={() => setShowSaveInput(true)}
          className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md transition-colors"
        >
          Save as Preset
        </button>
      )}

      {/* Clear Button */}
      <button
        onClick={() => {
          setLocalFilters({});
          onRun({});
        }}
        className="w-full mt-2 py-2 px-4 bg-slate-100 dark:bg-gray-800 hover:bg-slate-200 dark:hover:bg-gray-700 text-slate-700 dark:text-gray-300 font-medium rounded-md transition-colors"
      >
        Clear Filters
      </button>
    </div>
  );
}

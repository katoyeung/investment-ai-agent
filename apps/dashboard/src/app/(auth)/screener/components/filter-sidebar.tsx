'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { ScreenerFilter, SCREENER_PRESETS, ASSET_TYPES, SECTORS, EXCHANGES } from '@/lib/types/screener';

interface FilterSidebarProps {
  filters: ScreenerFilter;
  onRun: (filters: ScreenerFilter) => void;
  loading: boolean;
  savedScreeners?: any[];
  onSaveScreener?: (name: string) => void;
}

export default function FilterSidebar({ filters, onRun, loading, savedScreeners = [], onSaveScreener }: FilterSidebarProps) {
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

  const [localFilters, setLocalFilters] = useState<ScreenerFilter>(filters);

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const applyPreset = (presetFilters: ScreenerFilter) => {
    setLocalFilters(presetFilters);
  };

  const handleRun = () => {
    onRun(localFilters);
  };

  const toggleType = (type: string) => {
    setLocalFilters((prev) => {
      const types = prev.type?.includes(type)
        ? prev.type.filter((t) => t !== type)
        : [...(prev.type || []), type];
      return { ...prev, type: types.length > 0 ? types : undefined };
    });
  };

  const toggleSector = (sector: string) => {
    setLocalFilters((prev) => {
      const sectors = prev.sector?.includes(sector)
        ? prev.sector.filter((s) => s !== sector)
        : [...(prev.sector || []), sector];
      return { ...prev, sector: sectors.length > 0 ? sectors : undefined };
    });
  };

  const toggleExchange = (exchange: string) => {
    setLocalFilters((prev) => {
      const exchanges = prev.exchange?.includes(exchange)
        ? prev.exchange.filter((e) => e !== exchange)
        : [...(prev.exchange || []), exchange];
      return { ...prev, exchange: exchanges.length > 0 ? exchanges : undefined };
    });
  };

  return (
    <div className="w-72 bg-gray-900 border-r border-gray-800 overflow-y-auto p-4">
      <h2 className="text-lg font-semibold text-white mb-4">Filters</h2>

      {/* Presets */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('presets')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-gray-300 mb-2 hover:text-white"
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
                className="block w-full text-left px-3 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-white rounded-md transition-colors"
              >
                {preset.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Saved Screeners */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('saved')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-gray-300 mb-2 hover:text-white"
        >
          <span>Saved Screeners ({savedScreeners.length})</span>
          {expandedSections.saved ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.saved && (
          <div className="space-y-1 ml-2">
            {savedScreeners.length === 0 ? (
              <div className="px-3 py-2 text-sm text-gray-500">No saved screeners</div>
            ) : (
              savedScreeners.map((screener) => (
                <button
                  key={screener.id}
                  onClick={() => applyPreset(screener.filters)}
                  className="block w-full text-left px-3 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-white rounded-md transition-colors"
                >
                  {screener.name}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Asset Type */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('type')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-gray-300 mb-2 hover:text-white"
        >
          <span>Asset Type</span>
          {expandedSections.type ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.type && (
          <div className="space-y-1 ml-2">
            {ASSET_TYPES.map((type) => (
              <label key={type.value} className="flex items-center space-x-2 text-sm text-gray-400">
                <input
                  type="checkbox"
                  checked={localFilters.type?.includes(type.value) || false}
                  onChange={() => toggleType(type.value)}
                  className="rounded border-gray-700 bg-gray-800 text-blue-500 focus:ring-blue-500"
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
          className="flex items-center justify-between w-full text-left text-sm font-medium text-gray-300 mb-2 hover:text-white"
        >
          <span>Price Range</span>
          {expandedSections.price ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.price && (
          <div className="ml-2 space-y-2">
            <div>
              <label className="text-xs text-gray-500">Min Price</label>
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
                placeholder="No min"
                className="w-full mt-1 px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500">Max Price</label>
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
                placeholder="No max"
                className="w-full mt-1 px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* Market Cap */}
      <div className="mb-4">
        <button
          onClick={() => toggleSection('marketCap')}
          className="flex items-center justify-between w-full text-left text-sm font-medium text-gray-300 mb-2 hover:text-white"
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
                  if (cap.label.startsWith('Small')) {
                    setLocalFilters((prev) => ({
                      ...prev,
                      marketCap: { lt: 2_000_000_000 },
                    }));
                  } else if (cap.label.startsWith('Mega')) {
                    setLocalFilters((prev) => ({
                      ...prev,
                      marketCap: { gt: 200_000_000_000 },
                    }));
                  } else if (cap.label.startsWith('Large')) {
                    setLocalFilters((prev) => ({
                      ...prev,
                      marketCap: { gt: 10_000_000_000, lt: 200_000_000_000 },
                    }));
                  } else {
                    setLocalFilters((prev) => ({
                      ...prev,
                      marketCap: { gt: 2_000_000_000, lt: 10_000_000_000 },
                    }));
                  }
                }}
                className="block w-full text-left px-3 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-white rounded-md transition-colors"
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
          className="flex items-center justify-between w-full text-left text-sm font-medium text-gray-300 mb-2 hover:text-white"
        >
          <span>Sector</span>
          {expandedSections.sector ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.sector && (
          <div className="space-y-1 ml-2 max-h-48 overflow-y-auto">
            {SECTORS.map((sector) => (
              <label key={sector} className="flex items-center space-x-2 text-sm text-gray-400">
                <input
                  type="checkbox"
                  checked={localFilters.sector?.includes(sector) || false}
                  onChange={() => toggleSector(sector)}
                  className="rounded border-gray-700 bg-gray-800 text-blue-500 focus:ring-blue-500"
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
          className="flex items-center justify-between w-full text-left text-sm font-medium text-gray-300 mb-2 hover:text-white"
        >
          <span>Exchange</span>
          {expandedSections.exchange ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {expandedSections.exchange && (
          <div className="space-y-1 ml-2">
            {EXCHANGES.map((exchange) => (
              <label key={exchange} className="flex items-center space-x-2 text-sm text-gray-400">
                <input
                  type="checkbox"
                  checked={localFilters.exchange?.includes(exchange) || false}
                  onChange={() => toggleExchange(exchange)}
                  className="rounded border-gray-700 bg-gray-800 text-blue-500 focus:ring-blue-500"
                />
                <span>{exchange}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Run Button */}
      <button
        onClick={handleRun}
        disabled={loading}
        className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 text-white font-medium rounded-md transition-colors"
      >
        {loading ? 'Running...' : 'Run Screener'}
      </button>

      {/* Save Button */}
      {showSaveInput ? (
        <div className="mt-2 flex gap-2">
          <input
            type="text"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="Screener name..."
            className="flex-1 px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            onClick={() => {
              if (saveName.trim() && onSaveScreener) {
                onSaveScreener(saveName.trim());
                setSaveName('');
                setShowSaveInput(false);
              }
            }}
            className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-md transition-colors"
          >
            Save
          </button>
          <button
            onClick={() => {
              setShowSaveInput(false);
              setSaveName('');
            }}
            className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white text-sm font-medium rounded-md transition-colors"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          onClick={() => setShowSaveInput(true)}
          className="w-full mt-2 py-2 px-4 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium rounded-md transition-colors"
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
        className="w-full mt-2 py-2 px-4 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium rounded-md transition-colors"
      >
        Clear Filters
      </button>
    </div>
  );
}

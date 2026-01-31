'use client';

import { useState, useEffect } from 'react';
import { Header } from '@/components/Header';
import { ScreenerWebSocketProvider } from '@/contexts/ScreenerWebSocketContext';
import FilterSidebar from './components/filter-sidebar';
import { EnhancedResultsTable } from './components/enhanced-results-table';
import { ColumnPicker, DEFAULT_COLUMNS, ColumnConfig } from './components/column-picker';
import { FilterPills } from './components/filter-pills';
import { ViewSwitcher, ViewMode } from './components/view-switcher';
import { CardView } from './views/card-view';
import { ScreenerFilter } from '@/lib/types/screener';
import { Search, Settings } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || 'http://localhost:3010/api/v1';
const FILTERS_STORAGE_KEY = 'screener-active-filters';

function ScreenerContent() {
  const [filters, setFilters] = useState<ScreenerFilter>({});
  const [results, setResults] = useState<any[]>([]);
  const [filteredResults, setFilteredResults] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [columns, setColumns] = useState<ColumnConfig[]>(DEFAULT_COLUMNS);
  const [initialLoadDone, setInitialLoadDone] = useState(false);

  // Save filters to localStorage whenever they change
  useEffect(() => {
    if (initialLoadDone) {
      try {
        localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
        console.log('Filters saved to localStorage:', filters);
      } catch (error) {
        console.error('Failed to save filters to localStorage:', error);
      }
    }
  }, [filters, initialLoadDone]);

  // Load initial results on mount - try to load saved filters first
  useEffect(() => {
    const loadInitialResults = async (savedFilters?: ScreenerFilter) => {
      console.log('Loading initial screener results...', savedFilters ? 'with saved filters' : 'with empty filters');
      setLoading(true);
      try {
        const filtersToUse = savedFilters || {};
        const response = await fetch(`${API_URL}/screeners/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ filters: filtersToUse }),
        });
        console.log('Initial load API response status:', response.status);
        const data = await response.json();
        console.log('Initial load data:', { total: data.total, instrumentsCount: data.instruments?.length });
        const instruments = data.instruments || [];
        setResults(instruments);
        setFilteredResults(instruments);
        setTotal(data.total || instruments.length || 0);

        // Set filters state after successful load
        if (savedFilters) {
          setFilters(savedFilters);
        }
      } catch (error) {
        console.error('Error loading initial results:', error);
      } finally {
        setLoading(false);
        setInitialLoadDone(true);
      }
    };

    // Try to load saved filters from localStorage
    try {
      const storedFilters = localStorage.getItem(FILTERS_STORAGE_KEY);
      if (storedFilters) {
        const savedFilters = JSON.parse(storedFilters);
        console.log('Found saved filters in localStorage:', savedFilters);
        loadInitialResults(savedFilters);
      } else {
        console.log('No saved filters found, loading with empty filters');
        loadInitialResults();
      }
    } catch (error) {
      console.error('Failed to load filters from localStorage:', error);
      loadInitialResults();
    }
  }, []);

  // Filter results by search query
  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredResults(results);
      setTotal(results.length);
    } else {
      const query = searchQuery.toLowerCase();
      const filtered = results.filter((item) =>
        item.symbol?.toLowerCase().includes(query) ||
        item.name?.toLowerCase().includes(query)
      );
      setFilteredResults(filtered);
      setTotal(filtered.length);
    }
  }, [searchQuery, results]);

  const handleRunScreener = async (newFilters: ScreenerFilter) => {
    console.log('handleRunScreener called with filters:', newFilters);
    setFilters(newFilters);
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/screeners/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ filters: newFilters }),
      });
      console.log('API response status:', response.status);
      const data = await response.json();
      console.log('API response data:', { total: data.total, instrumentsCount: data.instruments?.length });
      const instruments = data.instruments || [];
      setResults(instruments);
      setFilteredResults(instruments);
      setTotal(data.total || instruments.length || 0);
    } catch (error) {
      console.error('Error running screener:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveFilter = (key: string) => {
    const updatedFilters = { ...filters };
    if (key === 'type') delete updatedFilters.type;
    if (key === 'marketCap') delete updatedFilters.marketCap;
    if (key === 'sector') delete updatedFilters.sector;
    if (key === 'industry') delete updatedFilters.industry;
    if (key === 'exchange') delete updatedFilters.exchange;
    if (key === 'price') delete updatedFilters.price;
    setFilters(updatedFilters);
    // Re-run screener with updated filters
    handleRunScreener(updatedFilters);
  };

  const handleClearAllFilters = () => {
    setFilters({});
    handleRunScreener({});
    // Clear saved filters from localStorage
    try {
      localStorage.removeItem(FILTERS_STORAGE_KEY);
      console.log('Cleared filters from localStorage');
    } catch (error) {
      console.error('Failed to clear filters from localStorage:', error);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Top Search Bar */}
      <div className="border-b border-slate-200 bg-white/80 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/80">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <div className="flex-1 max-w-md">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by symbol or name..."
                  className="w-full pl-10 pr-4 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
            <ViewSwitcher current={viewMode} onChange={setViewMode} />
            <button
              onClick={() => setShowColumnPicker(true)}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <Settings className="h-4 w-4" />
              <span>Columns</span>
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400">
              {loading ? 'Searching...' : `${total} results`}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Pills */}
      <FilterPills
        filters={filters}
        onRemove={handleRemoveFilter}
        onClearAll={handleClearAllFilters}
        onAddFilter={() => {/* Focus filter sidebar */}}
      />

      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden">
        <FilterSidebar
          filters={filters}
          onRun={handleRunScreener}
          loading={loading}
        />

        {/* Results Area */}
        <div className="flex-1 overflow-hidden">
          {viewMode === 'table' && (
            <EnhancedResultsTable
              results={filteredResults}
              total={total}
              loading={loading}
              columns={columns}
            />
          )}
          {viewMode === 'cards' && (
            <CardView
              instruments={filteredResults}
              loading={loading}
            />
          )}
          {viewMode === 'heatmap' && (
            <div className="flex items-center justify-center h-full">
              <div className="text-slate-500 dark:text-slate-400">
                Heatmap view coming soon!
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Column Picker Modal */}
      <ColumnPicker
        columns={columns}
        onChange={setColumns}
        isOpen={showColumnPicker}
        onClose={() => setShowColumnPicker(false)}
      />
    </div>
  );
}

export default function ScreenerPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <Header />
      <div className="h-[calc(100vh-64px)]">
        <ScreenerWebSocketProvider>
          <ScreenerContent />
        </ScreenerWebSocketProvider>
      </div>
    </main>
  );
}

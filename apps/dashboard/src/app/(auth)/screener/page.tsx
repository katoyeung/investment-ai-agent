'use client';

import { useState, useEffect } from 'react';
import { Header } from '@/components/Header';
import FilterSidebar from './components/filter-sidebar';
import ResultsTable from './components/results-table';
import { ScreenerFilter } from '@/lib/types/screener';
import { Search } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || 'http://localhost:3010/api/v1';

export default function ScreenerPage() {
  const [filters, setFilters] = useState<ScreenerFilter>({});
  const [results, setResults] = useState<any[]>([]);
  const [filteredResults, setFilteredResults] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [savedScreeners, setSavedScreeners] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Fetch user's saved screeners on mount
  useEffect(() => {
    const fetchSavedScreeners = async () => {
      try {
        const response = await fetch(`${API_URL}/screeners`, {
          credentials: 'include',
        });
        if (response.ok) {
          const data = await response.json();
          setSavedScreeners(data.data || []);
        }
      } catch (error) {
        console.log('Could not fetch saved screeners');
      }
    };
    fetchSavedScreeners();

    // Don't auto-load instruments on mount - wait for user to run screener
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
    setFilters(newFilters);
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/screeners/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ filters: newFilters }),
      });
      const data = await response.json();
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

  const handleSaveScreener = async (name: string) => {
    try {
      const response = await fetch(`${API_URL}/screeners`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name,
          preset: 'custom',
          filters,
        }),
      });
      if (response.ok) {
        const data = await response.json();
        setSavedScreeners([...savedScreeners, data]);
      }
    } catch (error) {
      console.error('Error saving screener:', error);
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <Header />

      <div className="h-[calc(100vh-64px)]">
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
              <div className="text-sm text-slate-500 dark:text-slate-400">
                {loading ? 'Searching...' : `${total} results`}
              </div>
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex h-[calc(100vh-120px)]">
          <FilterSidebar
            filters={filters}
            onRun={handleRunScreener}
            loading={loading}
            savedScreeners={savedScreeners}
            onSaveScreener={handleSaveScreener}
          />
          <ResultsTable
            results={filteredResults}
            total={total}
            loading={loading}
          />
        </div>
      </div>
    </main>
  );
}

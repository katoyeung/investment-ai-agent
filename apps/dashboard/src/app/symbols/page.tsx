'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/Header';
import {
  Search,
  Filter,
  Plus,
  TrendingUp,
  TrendingDown,
  FileText,
  Newspaper,
  DollarSign,
  Activity,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  X
} from 'lucide-react';

const INSTRUMENT_API_URL = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || 'http://localhost:3009/api/v1';
const CONTENT_API_URL = process.env.NEXT_PUBLIC_CONTENT_API_URL || 'http://localhost:3010/api/v1';
const PORTFOLIO_API_URL = process.env.NEXT_PUBLIC_PORTFOLIO_API_URL || 'http://localhost:3007/api';

interface Instrument {
  id: number;
  symbol: string;
  name: string;
  type: string;
  exchange: string;
  sector: string | null;
  country: string | null;
  currency: string | null;
  isActive: boolean;
}

interface DataAvailability {
  hasPriceData: boolean;
  hasFundamentals: boolean;
  newsCount: number;
  filingsCount: number;
  earningsCount: number;
  lastPriceUpdate: string | null;
}

interface InstrumentWithData extends Instrument {
  dataAvailability: DataAvailability;
}

interface Portfolio {
  id: string;
  name: string;
}

type SortField = 'symbol' | 'name' | 'sector' | 'newsCount' | 'lastPriceUpdate';
type FilterType = 'all' | 'stocks' | 'crypto' | 'forex' | 'etf';

export default function SymbolsPage() {
  const router = useRouter();
  const [instruments, setInstruments] = useState<InstrumentWithData[]>([]);
  const [filteredInstruments, setFilteredInstruments] = useState<InstrumentWithData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<FilterType>('all');
  const [selectedSector, setSelectedSector] = useState<string>('all');
  const [sectors, setSectors] = useState<string[]>([]);
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedSymbol, setSelectedSymbol] = useState<InstrumentWithData | null>(null);
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('symbol');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 50;

  // Fetch instruments with data availability
  useEffect(() => {
    fetchInstruments();
    fetchPortfolios();
    fetchSectors();
  }, [page, sortField, sortOrder]);

  // Filter instruments
  useEffect(() => {
    filterAndSortInstruments();
  }, [instruments, searchQuery, selectedType, selectedSector, sortField, sortOrder]);

  const fetchInstruments = async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `${INSTRUMENT_API_URL}/instruments?page=${page}&limit=${limit}&sortBy=${sortField}&sortOrder=${sortOrder}`,
        { credentials: 'include' }
      );
      const data = await response.json();

      if (data.data) {
        // Fetch data availability for each instrument
        const instrumentsWithData = await Promise.all(
          data.data.map(async (inst: Instrument) => {
            const dataAvailability = await fetchDataAvailability(inst.symbol);
            return { ...inst, dataAvailability };
          })
        );

        setInstruments(instrumentsWithData);
        setTotal(data.total || 0);
      }
    } catch (error) {
      console.error('Error fetching instruments:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchDataAvailability = async (symbol: string): Promise<DataAvailability> => {
    try {
      // Get content stats for this symbol
      const contentResponse = await fetch(
        `${CONTENT_API_URL}/v1/content/search/semantic`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: symbol,
            symbols: [symbol],
            limit: 1,
            threshold: 2.0
          })
        }
      );

      // Get price data availability from market data
      const priceResponse = await fetch(
        `${INSTRUMENT_API_URL.replace('/api/v1', '')}/market-data/quotes/${symbol}`,
        { credentials: 'include' }
      );

      const newsCount = contentResponse.ok ? ((await contentResponse.json())?.totalResults || 0) : 0;
      const hasPriceData = priceResponse.ok;

      return {
        hasPriceData,
        hasFundamentals: false, // TODO: Check fundamentals endpoint
        newsCount,
        filingsCount: 0, // TODO: Get from content service by type
        earningsCount: 0, // TODO: Get from content service by type
        lastPriceUpdate: hasPriceData ? new Date().toISOString() : null
      };
    } catch (error) {
      console.error(`Error fetching data availability for ${symbol}:`, error);
      return {
        hasPriceData: false,
        hasFundamentals: false,
        newsCount: 0,
        filingsCount: 0,
        earningsCount: 0,
        lastPriceUpdate: null
      };
    }
  };

  const fetchPortfolios = async () => {
    try {
      const response = await fetch(`${PORTFOLIO_API_URL}/portfolios`, {
        credentials: 'include'
      });
      if (response.ok) {
        const data = await response.json();
        setPortfolios(data);
      } else if (response.status === 401) {
        // User not authenticated - that's ok, just skip portfolio functionality
      }
    } catch (error) {
      console.error('Error fetching portfolios:', error);
    }
  };

  const fetchSectors = async () => {
    try {
      const response = await fetch(`${INSTRUMENT_API_URL}/instruments/sector-stats`, {
        credentials: 'include'
      });
      if (response.ok) {
        const data = await response.json();
        const sectorNames = data.map((s: any) => s.sector).filter((s: string) => s);
        setSectors(sectorNames);
      }
    } catch (error) {
      console.error('Error fetching sectors:', error);
    }
  };

  const filterAndSortInstruments = () => {
    let filtered = [...instruments];

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (inst) =>
          inst.symbol.toLowerCase().includes(query) ||
          inst.name.toLowerCase().includes(query)
      );
    }

    // Apply type filter
    if (selectedType !== 'all') {
      filtered = filtered.filter((inst) => inst.type.toLowerCase() === selectedType);
    }

    // Apply sector filter
    if (selectedSector !== 'all') {
      filtered = filtered.filter((inst) => inst.sector === selectedSector);
    }

    // Apply sorting
    filtered.sort((a, b) => {
      let compareValue = 0;

      if (sortField === 'newsCount') {
        compareValue = a.dataAvailability.newsCount - b.dataAvailability.newsCount;
      } else if (sortField === 'lastPriceUpdate') {
        const aDate = a.dataAvailability.lastPriceUpdate ? new Date(a.dataAvailability.lastPriceUpdate).getTime() : 0;
        const bDate = b.dataAvailability.lastPriceUpdate ? new Date(b.dataAvailability.lastPriceUpdate).getTime() : 0;
        compareValue = aDate - bDate;
      } else {
        const aValue = (a as any)[sortField] || '';
        const bValue = (b as any)[sortField] || '';
        compareValue = aValue.toString().localeCompare(bValue.toString());
      }

      return sortOrder === 'asc' ? compareValue : -compareValue;
    });

    setFilteredInstruments(filtered);
  };

  const handleAddToPortfolio = async () => {
    if (!selectedSymbol || !selectedPortfolioId) {
      alert('Please select a portfolio');
      return;
    }

    try {
      const response = await fetch(`${PORTFOLIO_API_URL}/portfolios/${selectedPortfolioId}/positions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          symbol: selectedSymbol.symbol,
          quantity: 0,
          avgPrice: 0
        })
      });

      if (response.ok) {
        alert(`Successfully added ${selectedSymbol.symbol} to portfolio`);
        setShowAddModal(false);
        setSelectedSymbol(null);
        setSelectedPortfolioId('');
      } else {
        const error = await response.json();
        alert(`Failed to add to portfolio: ${error.message || 'Unknown error'}`);
      }
    } catch (error) {
      console.error('Error adding to portfolio:', error);
      alert('Failed to add to portfolio');
    }
  };

  const openAddModal = (instrument: InstrumentWithData) => {
    setSelectedSymbol(instrument);
    if (portfolios.length === 1) {
      setSelectedPortfolioId(portfolios[0].id);
    }
    setShowAddModal(true);
  };

  const getDataStatusIcon = (hasData: boolean) => {
    return hasData ? (
      <CheckCircle2 className="w-4 h-4 text-green-500" />
    ) : (
      <XCircle className="w-4 h-4 text-gray-300" />
    );
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <div className="max-w-[1800px] mx-auto px-4 py-6">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Symbols</h1>
          <p className="text-gray-600">
            Browse all available instruments and their data availability
          </p>
        </div>

        {/* Filters and Search */}
        <div className="bg-white rounded-lg shadow-sm p-4 mb-6">
          <div className="flex flex-wrap gap-4 items-center">
            {/* Search */}
            <div className="flex-1 min-w-[300px] relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Search symbols or company names..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            {/* Type Filter */}
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as FilterType)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Types</option>
              <option value="stocks">Stocks</option>
              <option value="crypto">Crypto</option>
              <option value="forex">Forex</option>
              <option value="etf">ETFs</option>
            </select>

            {/* Sector Filter */}
            <select
              value={selectedSector}
              onChange={(e) => setSelectedSector(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Sectors</option>
              {sectors.map((sector) => (
                <option key={sector} value={sector}>
                  {sector}
                </option>
              ))}
            </select>

            {/* Sort */}
            <select
              value={sortField}
              onChange={(e) => setSortField(e.target.value as SortField)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="symbol">Sort by Symbol</option>
              <option value="name">Sort by Name</option>
              <option value="newsCount">Sort by News Count</option>
              <option value="lastPriceUpdate">Sort by Last Update</option>
            </select>

            <button
              onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 flex items-center gap-2"
            >
              {sortOrder === 'asc' ? '↑' : '↓'} Order
            </button>
          </div>

          {/* Results count */}
          <div className="mt-4 text-sm text-gray-600">
            Showing {filteredInstruments.length} of {total} symbols
          </div>
        </div>

        {/* Symbols Table */}
        <div className="bg-white rounded-lg shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-gray-500">
              <Activity className="w-8 h-8 animate-spin mx-auto mb-2" />
              Loading symbols...
            </div>
          ) : filteredInstruments.length === 0 ? (
            <div className="p-8 text-center text-gray-500">
              No symbols found matching your filters
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Symbol
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Name
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Type
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Sector
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Exchange
                    </th>
                    <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Price Data
                    </th>
                    <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      News
                    </th>
                    <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Last Update
                    </th>
                    <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredInstruments.map((instrument) => (
                    <tr key={instrument.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <div
                            className="text-sm font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                            onClick={() => router.push(`/symbols/${instrument.symbol}`)}
                          >
                            {instrument.symbol}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{instrument.name}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                          {instrument.type}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {instrument.sector || '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {instrument.exchange}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        {getDataStatusIcon(instrument.dataAvailability.hasPriceData)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <span className="inline-flex items-center gap-1 text-sm text-gray-600">
                          <Newspaper className="w-4 h-4" />
                          {instrument.dataAvailability.newsCount}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {instrument.dataAvailability.lastPriceUpdate
                          ? new Date(instrument.dataAvailability.lastPriceUpdate).toLocaleDateString()
                          : '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <button
                          onClick={() => openAddModal(instrument)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded hover:bg-blue-700 transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                          Add to Portfolio
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        <div className="mt-6 flex items-center justify-between">
          <button
            onClick={() => setPage(Math.max(1, page - 1))}
            disabled={page === 1}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Previous
          </button>
          <span className="text-sm text-gray-600">
            Page {page} of {Math.ceil(total / limit)}
          </span>
          <button
            onClick={() => setPage(Math.min(Math.ceil(total / limit), page + 1))}
            disabled={page >= Math.ceil(total / limit)}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      </div>

      {/* Add to Portfolio Modal */}
      {showAddModal && selectedSymbol && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">
                  Add to Portfolio
                </h3>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="text-gray-400 hover:text-gray-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mb-4">
                <p className="text-sm text-gray-600 mb-2">
                  Add <span className="font-semibold text-gray-900">{selectedSymbol.symbol}</span> to portfolio:
                </p>
                <select
                  value={selectedPortfolioId}
                  onChange={(e) => setSelectedPortfolioId(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select a portfolio...</option>
                  {portfolios.map((portfolio) => (
                    <option key={portfolio.id} value={portfolio.id}>
                      {portfolio.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-gray-50 rounded-lg p-3 mb-4 text-sm">
                <p className="text-gray-600">
                  <strong className="text-gray-900">{selectedSymbol.name}</strong><br />
                  Type: {selectedSymbol.type}<br />
                  Exchange: {selectedSymbol.exchange}<br />
                  Sector: {selectedSymbol.sector || 'N/A'}
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={handleAddToPortfolio}
                  disabled={!selectedPortfolioId}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Add to Portfolio
                </button>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

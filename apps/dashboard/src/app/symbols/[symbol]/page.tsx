'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Header } from '@/components/Header';
import {
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  Plus,
  Newspaper,
  FileText,
  DollarSign,
  Activity,
  CheckCircle2,
  XCircle,
  Loader2,
  ExternalLink
} from 'lucide-react';

const INSTRUMENT_API_URL = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || 'http://localhost:3009/api/v1';
const CONTENT_API_URL = process.env.NEXT_PUBLIC_CONTENT_API_URL || 'http://localhost:3010/api';
const PORTFOLIO_API_URL = process.env.NEXT_PUBLIC_PORTFOLIO_API_URL || 'http://localhost:3007/api';
const MARKET_DATA_API_URL = process.env.NEXT_PUBLIC_MARKET_DATA_API_URL || 'http://localhost:3002/api';

interface Instrument {
  id: number;
  symbol: string;
  name: string;
  type: string;
  exchange: string;
  sector: string | null;
  country: string | null;
  currency: string | null;
  description: string | null;
}

interface Quote {
  symbol: string;
  price: number;
  bid: number;
  ask: number;
  change24h: number;
  changePercent24h: number;
  volume24h: number;
  timestamp: string;
}

interface NewsArticle {
  documentId: string;
  type: string;
  title: string;
  content: string;
  source: string;
  sourceUrl: string;
  publishedAt: string;
  relevanceScore: number;
}

type ContentTab = 'all' | 'news' | 'sec' | 'earnings' | 'hk' | 'research';

const CONTENT_TABS = [
  { id: 'all' as ContentTab, label: 'All', icon: FileText },
  { id: 'news' as ContentTab, label: 'News', icon: Newspaper },
  { id: 'sec' as ContentTab, label: 'SEC Filings', icon: FileText },
  { id: 'earnings' as ContentTab, label: 'Earnings', icon: DollarSign },
  { id: 'hk' as ContentTab, label: 'HK Markets', icon: Activity },
  { id: 'research' as ContentTab, label: 'Research', icon: FileText },
];

const getDocumentTypeCategory = (type: string): ContentTab => {
  if (type === 'NEWS_ARTICLE') return 'news';
  if (type.startsWith('SEC_FILING')) return 'sec';
  if (type === 'EARNINGS_TRANSCRIPT') return 'earnings';
  if (['HKEX_ANNOUNCEMENT', 'SFC_DOCUMENT', 'HKMA_DATA'].includes(type)) return 'hk';
  if (type === 'INVESTMENT_RESEARCH') return 'research';
  return 'all';
};

interface IngestionStatus {
  id: string;
  source: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  itemsProcessed?: number;
  itemsFailed?: number;
  startedAt: string;
  completedAt?: string;
}

interface Portfolio {
  id: string;
  name: string;
}

export default function SymbolDetailPage() {
  const params = useParams();
  const router = useRouter();
  const symbol = (params.symbol as string).toUpperCase();

  const [instrument, setInstrument] = useState<Instrument | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [ingestionStatus, setIngestionStatus] = useState<string>('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ContentTab>('all');
  const [ingestedSources, setIngestedSources] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (symbol) {
      fetchSymbolData();
      fetchPortfolios();
    }
  }, [symbol]);

  const fetchSymbolData = async () => {
    setLoading(true);
    try {
      // Fetch instrument details
      const instResponse = await fetch(
        `${INSTRUMENT_API_URL}/instruments/search?q=${symbol}`,
        { credentials: 'include' }
      );

      if (instResponse.ok) {
        const instData = await instResponse.json();
        const found = instData.data?.find((i: Instrument) => i.symbol === symbol);
        if (found) setInstrument(found);
      }

      // Fetch quote from market-data service
      try {
        const quoteResponse = await fetch(
          `${MARKET_DATA_API_URL}/market-data/v1/quote/${symbol}`,
          { credentials: 'include' }
        );

        if (quoteResponse.ok) {
          const quoteData = await quoteResponse.json();
          setQuote(quoteData);
        }
      } catch (quoteError) {
        // Quote data not available - continue without it
      }

      // Fetch recent news/content
      const hasContent = await fetchNewsContent();

      // If no content found and not already ingesting, trigger ingestion
      if (!hasContent && !ingesting && !ingestedSources.has('marketaux')) {
        triggerIngestion('marketaux');
      }
    } catch (error) {
      console.error('Error fetching symbol data:', error);
    } finally {
      setLoading(false);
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

  const triggerIngestion = async (source: string = 'marketaux') => {
    try {
      setIngesting(true);
      setIngestionStatus(`Starting ${source} ingestion...`);

      // Trigger ingestion for this symbol
      const response = await fetch(`${CONTENT_API_URL}/v1/content/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          limit: 20,
          symbols: [symbol]
        })
      });

      if (response.ok) {
        const result = await response.json();
        setIngestionStatus(`${source} ingestion started. Job ID: ${result.jobId}`);
        // Mark as ingested
        setIngestedSources(prev => new Set(prev).add(source));
        // Poll for completion
        pollIngestionStatus();
      } else {
        setIngestionStatus(`Failed to start ${source} ingestion`);
        setIngesting(false);
      }
    } catch (error) {
      console.error(`Error triggering ${source} ingestion:`, error);
      setIngestionStatus(`Error starting ${source} ingestion`);
      setIngesting(false);
    }
  };

  const triggerSecIngestion = async () => {
    if (ingestedSources.has('sec-edgar')) {
      return;
    }
    await triggerIngestion('sec-edgar');
  };

  const handleTabChange = async (tabId: ContentTab) => {
    setActiveTab(tabId);

    // Auto-trigger SEC ingestion when SEC tab is clicked and no SEC data exists
    if (tabId === 'sec' && getTabCount('sec') === 0 && !ingesting && !ingestedSources.has('sec-edgar')) {
      await triggerSecIngestion();
    }
  };

  const pollIngestionStatus = async () => {
    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`${CONTENT_API_URL}/v1/content/ingest/status`);
        if (response.ok) {
          const data = await response.json();
          const activeJobs = data.activeJobs || [];

          if (activeJobs.length === 0) {
            // All jobs completed
            clearInterval(pollInterval);
            setIngesting(false);
            setIngestionStatus('Content ingestion complete!');
            // Refresh content
            fetchNewsContent();
          } else {
            const job = activeJobs[0];
            setIngestionStatus(`Ingesting content... ${job.itemsProcessed || 0} items processed`);
          }
        }
      } catch (error) {
        console.error('Error polling ingestion status:', error);
      }
    }, 2000); // Poll every 2 seconds
  };

  const fetchNewsContent = async (): Promise<boolean> => {
    try {
      const contentResponse = await fetch(
        `${CONTENT_API_URL}/v1/content/search/semantic`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: symbol,
            symbols: [symbol],
            limit: 10,
            threshold: 2.0
          })
        }
      );

      if (contentResponse.ok) {
        const contentData = await contentResponse.json();
        const results = contentData.results || [];
        setNews(results);
        return results.length > 0;
      }
      return false;
    } catch (error) {
      console.error('Error fetching news:', error);
      return false;
    }
  };

  // Filter content by active tab
  const filteredNews = news.filter((article) => {
    if (activeTab === 'all') return true;
    return getDocumentTypeCategory(article.type) === activeTab;
  });

  // Count items per tab
  const getTabCount = (tab: ContentTab): number => {
    if (tab === 'all') return news.length;
    return news.filter((article) => getDocumentTypeCategory(article.type) === tab).length;
  };

  const handleAddToPortfolio = async () => {
    if (!selectedPortfolioId) {
      alert('Please select a portfolio');
      return;
    }

    try {
      const response = await fetch(`${PORTFOLIO_API_URL}/portfolios/${selectedPortfolioId}/positions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          symbol: symbol,
          quantity: 0,
          avgPrice: 0
        })
      });

      if (response.ok) {
        alert(`Successfully added ${symbol} to portfolio`);
        setShowAddModal(false);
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

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-7xl mx-auto px-4 py-8">
          <div className="flex items-center justify-center h-96">
            <div className="text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-600" />
              <p className="text-gray-600">Loading {symbol} data...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!instrument) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-7xl mx-auto px-4 py-8">
          <button
            onClick={() => router.push('/symbols')}
            className="flex items-center gap-2 text-blue-600 hover:text-blue-800 mb-6"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Symbols
          </button>
          <div className="bg-white rounded-lg shadow-sm p-8 text-center">
            <p className="text-gray-500">Symbol {symbol} not found</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="mb-6">
          <button
            onClick={() => router.push('/symbols')}
            className="flex items-center gap-2 text-blue-600 hover:text-blue-800 mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Symbols
          </button>

          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">
                {instrument.symbol}
              </h1>
              <p className="text-lg text-gray-600">{instrument.name}</p>
            </div>
            <button
              onClick={() => {
                if (portfolios.length === 1) {
                  setSelectedPortfolioId(portfolios[0].id);
                }
                setShowAddModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="w-4 h-4" />
              Add to Portfolio
            </button>
          </div>
        </div>

        {/* Price Card */}
        {quote && (
          <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Price Information</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-sm text-gray-500">Price</p>
                <p className="text-2xl font-bold text-gray-900">
                  ${quote.price?.toFixed(2) || 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Change (24h)</p>
                <div className="flex items-center gap-1">
                  {quote.changePercent24h >= 0 ? (
                    <TrendingUp className="w-5 h-5 text-green-500" />
                  ) : (
                    <TrendingDown className="w-5 h-5 text-red-500" />
                  )}
                  <p className={`text-xl font-bold ${
                    quote.changePercent24h >= 0 ? 'text-green-600' : 'text-red-600'
                  }`}>
                    {quote.changePercent24h !== undefined ? `${quote.changePercent24h.toFixed(2)}%` : 'N/A'}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-sm text-gray-500">Volume (24h)</p>
                <p className="text-xl font-semibold text-gray-900">
                  {quote.volume24h ? quote.volume24h.toLocaleString() : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Spread</p>
                <p className="text-xl font-semibold text-gray-900">
                  ${quote.bid?.toFixed(2) || 'N/A'} - ${quote.ask?.toFixed(2) || 'N/A'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Company Info */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Company Information</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-gray-500">Exchange</p>
              <p className="font-medium text-gray-900">{instrument.exchange}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Type</p>
              <p className="font-medium text-gray-900">{instrument.type}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Sector</p>
              <p className="font-medium text-gray-900">{instrument.sector || 'N/A'}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Country</p>
              <p className="font-medium text-gray-900">{instrument.country || 'N/A'}</p>
            </div>
          </div>
          {instrument.description && (
            <div className="mt-4">
              <p className="text-sm text-gray-500 mb-2">Description</p>
              <p className="text-sm text-gray-700">{instrument.description}</p>
            </div>
          )}
        </div>

        {/* Recent News & Content */}
        <div className="bg-white rounded-lg shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Recent News & Content</h2>
            <div className="flex items-center gap-2">
              {!ingesting && (
                <button
                  onClick={triggerIngestion}
                  className="text-xs px-3 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                >
                  Refresh Content
                </button>
              )}
            </div>
          </div>

          {/* Tabs */}
          <div className="border-b border-gray-200 mb-4">
            <nav className="flex gap-1 overflow-x-auto">
              {CONTENT_TABS.map((tab) => {
                const Icon = tab.icon;
                const count = getTabCount(tab.id);
                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    className={`flex items-center gap-2 px-4 py-2 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === tab.id
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                    <span className={`text-xs px-2 py-0.5 rounded ${
                      activeTab === tab.id ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Ingestion Status */}
          {ingesting && (
            <div className="mb-4 p-3 bg-blue-50 rounded-lg flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
              <div>
                <p className="text-sm font-medium text-blue-900">Ingesting Content</p>
                <p className="text-xs text-blue-700">{ingestionStatus}</p>
              </div>
            </div>
          )}

          {news.length === 0 && !ingesting ? (
            <div className="text-center py-8 text-gray-500">
              <Newspaper className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p className="mb-3">No content available for {symbol}</p>
              <button
                onClick={triggerIngestion}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                <Plus className="w-4 h-4" />
                Fetch Latest Content
              </button>
            </div>
          ) : news.length === 0 && ingesting ? (
            <div className="text-center py-8 text-gray-500">
              <Loader2 className="w-12 h-12 mx-auto mb-3 text-blue-400 animate-spin" />
              <p>Fetching latest content for {symbol}...</p>
            </div>
          ) : filteredNews.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p>No content in this category</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredNews.map((article, index) => (
                <div key={index} className="border-b border-gray-100 pb-4 last:border-0 last:pb-0">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded">
                          {article.type.replace(/_/g, ' ')}
                        </span>
                        <a
                          href={article.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-base font-medium text-blue-600 hover:text-blue-800 flex items-center gap-1"
                        >
                          {article.title}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <p className="text-sm text-gray-600 mt-1 line-clamp-2">
                        {article.content.substring(0, 200)}...
                      </p>
                      <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                        <span>{article.source}</span>
                        <span>•</span>
                        <span>{new Date(article.publishedAt).toLocaleDateString()}</span>
                        <span>•</span>
                        <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded">
                          Relevance: {Math.round(article.relevanceScore * 100)}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Add to Portfolio Modal */}
      {showAddModal && (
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

              <p className="text-sm text-gray-600 mb-4">
                Add <span className="font-semibold text-gray-900">{symbol}</span> to portfolio:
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

              <div className="flex gap-3 mt-6">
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

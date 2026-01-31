"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/Header";
import { ScanProgressModal } from "@/components/ScanProgressModal";
import { Loader2 } from "lucide-react";
import axios from "axios";
import { getAccessToken } from "@/lib/auth/tokens";

interface InvestmentIdea {
  id: string;
  symbol: string;
  action: "BUY" | "SELL" | "HOLD";
  quantity: number;
  entryPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  reasoning: string;
  confidence: number;
  riskRewardRatio?: number;
  urgency: "HIGH" | "MEDIUM" | "LOW";
  status: "PENDING" | "ACCEPTED" | "REJECTED";
  dataSource?: string;
  createdAt: string;
  expiresAt?: string;
  ideaType?: string;
  metadata?: {
    entryHint?: string;
    stopLossHint?: string;
    takeProfitHint?: string;
    riskReward?: string;
  };
}

interface Portfolio {
  id: string;
  name: string;
  ideaTrackingEnabled: boolean;
  ideaTimeframe?: string;
  lastIdeaScanAt?: Date;
}

interface Position {
  id: string;
  symbol: string;
  quantity: number;
  averagePrice?: number;
  avgCost?: number;  // API returns avgCost
  currentPrice?: number;
  instrumentId?: string;
}

interface Instrument {
  id: string;
  symbol: string;
  name: string;
  type: string;
  exchange?: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3007";
const ANALYSIS_API_URL = process.env.NEXT_PUBLIC_ANALYSIS_API_URL || "http://localhost:3003/api";
const MARKET_API_URL = process.env.NEXT_PUBLIC_MARKET_DATA_API_URL || "http://localhost:3002/api";

function getIdeaTypeLabel(ideaType: string | undefined, action: string): string {
  if (action === "HOLD") return "Hold Position";

  if (!ideaType) return action === "BUY" ? "Buy Signal" : "Sell Signal";

  const labels: Record<string, string> = {
    "NEW_POSITION": action === "BUY" ? "Buy (New Position)" : "Short (New Position)",
    "CLOSE_POSITION": "Sell (Close Position)",
    "ADD_TO_POSITION": "Buy (Add to Position)",
    "SHORT_POSITION": "Short (Open Position)",
  };

  return labels[ideaType] || `${action} Signal`;
}

function getIdeaTypeDescription(ideaType: string | undefined, action: string): string {
  // HOLD actions don't need a description
  if (action === "HOLD" || ideaType === "HOLD") return "";

  if (!ideaType) return "";

  const descriptions: Record<string, string> = {
    "NEW_POSITION": "Open a new position",
    "CLOSE_POSITION": "Close your existing position (take profits or cut losses)",
    "ADD_TO_POSITION": "Add more to your existing position",
    "SHORT_POSITION": "Open a short position (sell borrowed assets)",
  };

  return descriptions[ideaType] || "";
}

/**
 * Format price with appropriate decimal places based on magnitude
 * - >= $1: 2 decimals (e.g., $123.45)
 * - >= $0.01: 4 decimals (e.g., $0.1234)
 * - < $0.01: 6 decimals (e.g., $0.000123)
 */
function formatPrice(price: number | string): string {
  const numPrice = typeof price === 'string' ? parseFloat(price) : price;
  if (isNaN(numPrice)) return String(price);

  if (numPrice >= 1) {
    return numPrice.toFixed(2);
  } else if (numPrice >= 0.01) {
    return numPrice.toFixed(4);
  } else {
    return numPrice.toFixed(6);
  }
}

/**
 * Format reasoning text into readable paragraphs with bullet points
 */
function formatReasoning(reasoning: string): JSX.Element {
  if (!reasoning) return <span>No analysis available</span>;

  // Split by ".." which appears to be a section separator
  const sections = reasoning.split('..').filter(s => s.trim().length > 0);

  return (
    <div className="space-y-3 text-sm">
      {sections.map((section, idx) => {
        const trimmed = section.trim();

        // Check if this is a key-value pair (like "Fundamentals: ...")
        const colonIndex = trimmed.indexOf(':');
        if (colonIndex > 0 && colonIndex < 50) {
          const label = trimmed.substring(0, colonIndex).trim();
          const content = trimmed.substring(colonIndex + 1).trim();

          return (
            <div key={idx} className="pl-3 border-l-2 border-slate-300 dark:border-slate-600">
              <span className="font-semibold text-slate-900 dark:text-white">{label}:</span>
              <span className="ml-2 text-slate-700 dark:text-slate-300">{content}</span>
            </div>
          );
        }

        // Regular paragraph - split into sentences
        const sentences = trimmed.split(/\. /).filter(s => s.trim().length > 0);
        return (
          <p key={idx} className="leading-relaxed">
            {sentences.map((sentence, sIdx) => (
              <span key={sIdx}>
                {sentence.trim()}.
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export default function IdeasPage() {
  const [ideas, setIdeas] = useState<InvestmentIdea[]>([]);
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [selectedPortfolio, setSelectedPortfolio] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [currentPrices, setCurrentPrices] = useState<Record<string, number>>({});
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([]);
  const [portfolioPositions, setPortfolioPositions] = useState<Position[]>([]);
  const [availableSymbols, setAvailableSymbols] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Instrument[]>([]);
  const [searching, setSearching] = useState(false);
  const [showAddSymbol, setShowAddSymbol] = useState(false);

  // Save selected portfolio to localStorage
  useEffect(() => {
    if (selectedPortfolio) {
      localStorage.setItem('ideas-selected-portfolio', selectedPortfolio);
    }
  }, [selectedPortfolio]);

  // Load selected symbols from localStorage when portfolio changes
  useEffect(() => {
    if (selectedPortfolio) {
      // Fetch portfolio positions first
      fetchPortfolioPositions(selectedPortfolio);
    } else {
      setPortfolioPositions([]);
      setAvailableSymbols([]);
      setSelectedSymbols([]);
    }
  }, [selectedPortfolio]);

  // Save selected symbols to localStorage when they change
  useEffect(() => {
    if (selectedPortfolio) {
      localStorage.setItem(`ideas-selected-symbols-${selectedPortfolio}`, JSON.stringify(selectedSymbols));
    }
  }, [selectedSymbols, selectedPortfolio]);

  // Auto-refresh current prices every 30 seconds
  useEffect(() => {
    if (ideas.length === 0) return;

    const interval = setInterval(() => {
      const symbols = [...new Set(ideas.map((idea: InvestmentIdea) => idea.symbol))];
      fetchCurrentPrices(symbols);
    }, 30000); // 30 seconds

    return () => clearInterval(interval);
  }, [ideas]);

  useEffect(() => {
    if (selectedPortfolio) {
      fetchIdeas();
      fetchStats();
    }
  }, [selectedPortfolio]);

  const fetchPortfolios = async () => {
    try {
      const token = getAccessToken();
      if (!token) {
        console.error("No access token found");
        return;
      }
      const response = await axios.get(`${API_URL}/api/portfolios`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setPortfolios(response.data);

      // Try to load saved portfolio from localStorage first
      const savedPortfolioId = localStorage.getItem('ideas-selected-portfolio');

      if (savedPortfolioId && response.data.some((p: Portfolio) => p.id === savedPortfolioId)) {
        // Use saved portfolio if it still exists
        setSelectedPortfolio(savedPortfolioId);
      } else if (response.data.length > 0) {
        // Auto-select first portfolio if no saved portfolio or saved portfolio not found
        setSelectedPortfolio(response.data[0].id);
      }
    } catch (error) {
      console.error("Failed to fetch portfolios:", error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch portfolios on component mount
  useEffect(() => {
    fetchPortfolios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchIdeas = async () => {
    if (!selectedPortfolio) return;

    try {
      const token = getAccessToken();
      if (!token) {
        console.error("No access token found");
        return;
      }
      const response = await axios.get(
        `${API_URL}/api/portfolios/${selectedPortfolio}/ideas/history?status=PENDING`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const ideas = response.data.ideas || [];
      setIdeas(ideas);

      // Fetch current prices for all unique symbols
      const symbols = [...new Set(ideas.map((idea: InvestmentIdea) => idea.symbol))] as string[];
      fetchCurrentPrices(symbols);
    } catch (error) {
      console.error("Failed to fetch ideas:", error);
    }
  };

  const fetchCurrentPrices = async (symbols: string[]) => {
    if (symbols.length === 0) return;

    try {
      const token = getAccessToken();
      if (!token) return;

      // Fetch from market data service
      const pricePromises = symbols.map(async (symbol) => {
        try {
          const response = await axios.get(
            `${MARKET_API_URL}/market-data/quote/${symbol}`,
            {
              headers: { Authorization: `Bearer ${token}` },
            }
          );
          return { symbol, price: response.data.price };
        } catch (error) {
          console.error(`Failed to fetch price for ${symbol}:`, error);
          return { symbol, price: null };
        }
      });

      const prices = await Promise.all(pricePromises);
      const priceMap: Record<string, number> = {};
      prices.forEach(({ symbol, price }) => {
        if (price !== null) {
          priceMap[symbol] = price;
        }
      });
      setCurrentPrices(priceMap);
    } catch (error) {
      console.error("Failed to fetch current prices:", error);
    }
  };

  const fetchStats = async () => {
    if (!selectedPortfolio) return;

    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await axios.get(
        `${API_URL}/api/portfolios/${selectedPortfolio}/ideas/performance`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      setStats(response.data);
    } catch (error) {
      console.error("Failed to fetch stats:", error);
    }
  };

  const fetchPortfolioPositions = async (portfolioId: string) => {
    try {
      console.log("Fetching portfolio positions for:", portfolioId);
      const token = getAccessToken();
      if (!token) {
        console.error("No access token found");
        return;
      }

      const response = await axios.get(
        `${API_URL}/api/portfolios/${portfolioId}/positions`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      console.log("Portfolio positions response:", response.data);
      // Handle both {data: [...]} and {positions: [...]} formats
      const positions = response.data.data || response.data.positions || response.data || [];

      // Ensure positions is an array
      const positionsArray = Array.isArray(positions) ? positions : [];

      console.log("Positions array:", positionsArray);
      setPortfolioPositions(positionsArray);

      // Extract unique symbols from positions
      const symbolSet = new Set(positionsArray.map((p: Position) => p.symbol));
      const symbols = Array.from(symbolSet) as string[];
      console.log("Extracted symbols:", symbols);
      setAvailableSymbols(symbols);

      // Always auto-select portfolio symbols when portfolio changes
      if (symbols.length > 0) {
        setSelectedSymbols(symbols);
        console.log("Auto-selected symbols:", symbols);
      }
    } catch (error) {
      console.error("Failed to fetch portfolio positions:", error);
      setPortfolioPositions([]);
      setAvailableSymbols([]);
      setSelectedSymbols([]);
    }
  };

  const searchInstruments = async (query: string) => {
    if (!query || query.length < 2) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await axios.get(
        `${API_URL}/api/instruments/search?q=${encodeURIComponent(query)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      setSearchResults(response.data.instruments || []);
    } catch (error) {
      console.error("Failed to search instruments:", error);
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const addSymbol = (symbol: string) => {
    if (!selectedSymbols.includes(symbol)) {
      setSelectedSymbols([...selectedSymbols, symbol]);
    }
    setSearchQuery("");
    setSearchResults([]);
    setShowAddSymbol(false);
  };

  const removeSymbol = (symbol: string) => {
    setSelectedSymbols(selectedSymbols.filter((s) => s !== symbol));
  };

  const enableIdeaTracking = async () => {
    if (!selectedPortfolio) return;

    setEnabling(true);
    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }
      await axios.patch(
        `${API_URL}/api/portfolios/${selectedPortfolio}/idea-tracking`,
        {
          enabled: true,
          ideaTimeframe: "DAILY",
          config: {
            riskTolerance: "MODERATE",
            maxIdeasPerScan: 10,
            minConfidence: 0.6,
          },
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      // Refresh portfolios to get updated state
      await fetchPortfolios();

      alert("Idea tracking enabled! Now click 'Scan for Ideas' to generate ideas.");
    } catch (error: any) {
      console.error("Failed to enable idea tracking:", error);
      alert(error.response?.data?.message || "Failed to enable idea tracking");
    } finally {
      setEnabling(false);
    }
  };

  const scanForIdeas = async () => {
    if (!selectedPortfolio) return;

    const portfolio = portfolios.find((p) => p.id === selectedPortfolio);
    if (!portfolio?.ideaTrackingEnabled) {
      alert("Please enable idea tracking first using the button above.");
      return;
    }

    // Check if symbols are selected
    if (selectedSymbols.length === 0) {
      alert("Please select at least one symbol to scan.");
      return;
    }

    setScanning(true);
    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }

      // Call the analysis service in async mode with selected symbols
      // Using unified LLM-based analysis (combines technical + AI analysis)
      const response = await axios.post(
        `${ANALYSIS_API_URL}/ideas/scan`,
        {
          portfolioId: selectedPortfolio,
          analysisType: "LLM", // Unified LLM-based analysis
          symbols: selectedSymbols,
          async: true,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      // Show progress modal with the job ID
      if (response.data.jobId) {
        setCurrentJobId(response.data.jobId);
        setShowProgressModal(true);
      }
    } catch (error: any) {
      console.error("Failed to start idea scan:", error);
      alert(error.response?.data?.message || "Failed to start idea scan");
      setScanning(false);
    }
  };

  const handleScanComplete = async (ideasGenerated: number) => {
    setScanning(false);
    // Refresh ideas after scan completes
    await fetchIdeas();
    await fetchStats();
  };

  const handleScanError = (error: string) => {
    setScanning(false);
    console.error("Scan error:", error);
  };

  const handleCloseModal = () => {
    // Just hide the modal, but keep scanning state and jobId
    // This allows the scan to continue in background
    setShowProgressModal(false);
    // Note: Don't setScanning(false) here - scan continues running
    // Don't clear setCurrentJobId(null) - we need it to poll for status
  };

  const handleReopenModal = () => {
    if (currentJobId) {
      setShowProgressModal(true);
    }
  };

  const handleCancelScan = async () => {
    if (!currentJobId) return;

    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }

      // Try to cancel the job on the server
      await axios.post(
        `${ANALYSIS_API_URL}/ideas/job/${currentJobId}/cancel`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
    } catch (error) {
      console.log("Cancel request failed (job might not support cancellation):", error);
      // Continue anyway - just hide the UI
    }

    // Hide the UI regardless of whether cancellation succeeded
    setShowProgressModal(false);
    setScanning(false);
    setCurrentJobId(null);
  };

  const handleAction = async (id: string, action: "approve" | "reject") => {
    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }
      await axios.post(
        `${API_URL}/api/portfolios/${selectedPortfolio}/ideas/${id}/action`,
        { action },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      // Refresh ideas and stats
      await fetchIdeas();
      await fetchStats();
    } catch (error) {
      console.error(`Failed to ${action} idea:`, error);
      alert(`Failed to ${action} idea`);
    }
  };

  const cleanupOldIdeas = async () => {
    setCleaning(true);
    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }

      // Call the global cleanup endpoint (not portfolio-specific)
      const response = await axios.post(
        `${ANALYSIS_API_URL}/ideas/cleanup`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      // Refresh ideas after cleanup
      await fetchIdeas();
      await fetchStats();

      const count = response.data?.count || 0;
      alert(`✓ Cleared ${count} ideas successfully!`);
    } catch (error: any) {
      console.error("Failed to cleanup ideas:", error);
      alert(error.response?.data?.message || "Failed to cleanup ideas");
    } finally {
      setCleaning(false);
    }
  };

  const selectedPortfolioData = portfolios.find((p) => p.id === selectedPortfolio);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

  return (
    <>
      <Header />
      <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-6">
        {/* Background Scan Progress Banner */}
        {scanning && currentJobId && !showProgressModal && (
          <div className="mb-6 rounded-lg bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200 dark:border-blue-800 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div
                onClick={handleReopenModal}
                className="flex flex-1 cursor-pointer items-center gap-3"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white animate-pulse">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-blue-900 dark:text-blue-300">
                    AI Analysis Running in Background
                  </p>
                  <p className="text-xs text-blue-700 dark:text-blue-400">
                    Click to view progress • Job ID: {currentJobId.slice(0, 8)}...
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-xs text-blue-600 dark:text-blue-400">
                  In progress...
                </div>
                <button
                  onClick={handleCancelScan}
                  className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40"
                >
                  Stop Scan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Setup Guide Banner */}
        <div className="setup-guide-banner mb-6 rounded-lg bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200 dark:border-blue-800 p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-2xl">⚡</span>
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  Want AI-powered investment ideas?
                </h3>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 mb-2">
                Configure your LLM providers and analysis settings to generate intelligent investment ideas.
              </p>
              <div className="flex items-center gap-3 text-sm">
                <a
                  href="/settings/analysis"
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
                >
                  Configure LLM Settings →
                </a>
                <a
                  href="/settings/providers"
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Add Providers
                </a>
              </div>
            </div>
            <button
              onClick={() => {
                const banner = document.querySelector('.setup-guide-banner');
                if (banner) (banner as HTMLElement).style.display = 'none';
              }}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
            >
              ✕
            </button>
          </div>
        </div>
        <header className="mb-6">
          <div className="mb-4 flex items-center gap-4">
            <div className="flex-1">
              <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
                Investment Ideas
              </h1>
              <p className="text-slate-600 dark:text-slate-400">
                AI-generated trading opportunities
              </p>
            </div>
          </div>

          {/* Portfolio Selector */}
          <div className="mb-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Select Portfolio
                </label>
                <select
                  value={selectedPortfolio}
                  onChange={(e) => setSelectedPortfolio(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  {portfolios.map((portfolio) => (
                    <option key={portfolio.id} value={portfolio.id}>
                      {portfolio.name}
                      {portfolio.ideaTrackingEnabled ? " ✅ Idea Tracking Enabled" : ""}
                    </option>
                  ))}
                </select>
              </div>

              {selectedPortfolioData && !selectedPortfolioData.ideaTrackingEnabled && (
                <button
                  onClick={enableIdeaTracking}
                  disabled={enabling}
                  className="ml-4 rounded-lg bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:bg-slate-400"
                >
                  {enabling ? "Enabling..." : "Enable Idea Tracking"}
                </button>
              )}

              {selectedPortfolioData && selectedPortfolioData.ideaTrackingEnabled && (
                <div className="ml-4 text-sm text-green-600 dark:text-green-400">
                  ✅ Idea tracking enabled
                </div>
              )}
            </div>

            {selectedPortfolioData && selectedPortfolioData.ideaTrackingEnabled && (
              <div className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                ✅ Idea tracking enabled • Timeframe:{" "}
                {selectedPortfolioData.ideaTimeframe || "Not set"}
              </div>
            )}
          </div>

          {/* Symbol Selection Section */}
          {selectedPortfolioData && selectedPortfolioData.ideaTrackingEnabled && (
            <div className="mb-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    📈 Select Symbols to Scan
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    {portfolioPositions.length > 0
                      ? `From portfolio: ${selectedSymbols.length} symbols selected`
                      : "No positions in portfolio - add symbols to scan"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {selectedSymbols.length > 0 && (
                    <button
                      onClick={() => setSelectedSymbols([])}
                      className="rounded-lg border border-red-500 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 dark:border-red-400 dark:bg-red-900/20 dark:text-red-300 dark:hover:bg-red-900/30"
                    >
                      Clear All
                    </button>
                  )}
                  <button
                    onClick={() => setShowAddSymbol(!showAddSymbol)}
                    className="rounded-lg border border-blue-500 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-400 dark:bg-blue-900/20 dark:text-blue-300 dark:hover:bg-blue-900/30"
                  >
                    + Add Symbol
                  </button>
                </div>
              </div>

              {/* Add Symbol Search */}
              {showAddSymbol && (
                <div className="mb-4 rounded-lg border border-slate-300 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                  <input
                    type="text"
                    placeholder="Search for instruments (e.g., AAPL, BTC, TSLA)..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      searchInstruments(e.target.value);
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-white"
                    autoFocus
                  />
                  {searching && (
                    <div className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                      Searching...
                    </div>
                  )}
                  {searchResults.length > 0 && (
                    <div className="mt-2 max-h-60 overflow-y-auto rounded-md border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-700">
                      {searchResults.map((instrument) => (
                        <button
                          key={instrument.id}
                          onClick={() => addSymbol(instrument.symbol)}
                          className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-600"
                        >
                          <div className="font-medium text-slate-900 dark:text-white">
                            {instrument.symbol}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">
                            {instrument.name} • {instrument.type}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchQuery && searchResults.length === 0 && !searching && (
                    <div className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                      No instruments found
                    </div>
                  )}
                </div>
              )}

              {/* Selected Symbols */}
              {selectedSymbols.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {selectedSymbols.map((symbol) => {
                    const position = portfolioPositions.find((p) => p.symbol === symbol);
                    return (
                      <div
                        key={symbol}
                        className="flex items-center gap-2 rounded-lg border border-blue-500 bg-blue-50 px-3 py-2 dark:border-blue-400 dark:bg-blue-900/20"
                      >
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {symbol}
                        </span>
                        {position && (
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {position.quantity} @ {formatPrice(position.averagePrice || position.avgCost || 0)}
                          </span>
                        )}
                        <button
                          onClick={() => removeSymbol(symbol)}
                          className="ml-1 text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
                          title="Remove symbol"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-lg bg-slate-50 p-4 text-center dark:bg-slate-800">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    {portfolioPositions.length === 0
                      ? "No positions in portfolio. Click '+ Add Symbol' to search and add instruments."
                      : "All portfolio positions removed. Click '+ Add Symbol' to add more."}
                  </p>
                </div>
              )}

              {selectedSymbols.length === 0 && (
                <div className="mt-3 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-200">
                  ⚠️ Please select at least one symbol to scan
                </div>
              )}

              {/* Scan Button */}
              {selectedSymbols.length > 0 && (
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
                  <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Analysis:</span>
                    <span className="rounded-full bg-purple-100 px-3 py-1 text-purple-800 dark:bg-purple-900 dark:text-purple-200">
                      🤖 AI-Powered Analysis
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      (Combines technical indicators + LLM analysis)
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={scanForIdeas}
                      disabled={scanning}
                      className="rounded-lg bg-blue-600 px-6 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-slate-400"
                    >
                      {scanning ? "Scanning..." : `Scan for Ideas (${selectedSymbols.length})`}
                    </button>
                    <button
                      onClick={cleanupOldIdeas}
                      disabled={cleaning}
                      className="rounded-lg border border-orange-600 bg-orange-50 px-4 py-2 text-sm text-orange-700 hover:bg-orange-100 disabled:border-slate-400 disabled:bg-slate-100 disabled:text-slate-400 dark:border-orange-400 dark:bg-orange-900/20 dark:text-orange-300 dark:hover:bg-orange-900/30"
                      title="Remove expired, rejected, and old ideas"
                    >
                      {cleaning ? "Cleaning..." : "🧹"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Monitoring Section */}
          {selectedPortfolioData && selectedPortfolioData.ideaTrackingEnabled && (
            <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-lg font-semibold text-slate-900 dark:text-white">
                📊 Idea Tracking Status
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-400">Status</div>
                  <div className="mt-1 text-xl font-bold text-green-600 dark:text-green-400">
                    Enabled ✓
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-400">Timeframe</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {selectedPortfolioData.ideaTimeframe || "Not set"}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-400">Last Scan</div>
                  <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedPortfolioData.lastIdeaScanAt
                      ? new Date(selectedPortfolioData.lastIdeaScanAt).toLocaleString()
                      : "Never"}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-400">Total Ideas</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {stats?.totalIdeas || 0}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-400">Pending Ideas</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {ideas.length}
                  </div>
                </div>
              </div>

              {stats && (
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="rounded-lg bg-blue-50 p-3 dark:bg-blue-900/20">
                    <div className="text-xs text-blue-600 dark:text-blue-400">Accepted Ideas</div>
                    <div className="mt-1 text-xl font-bold text-blue-700 dark:text-blue-300">
                      {stats.acceptedIdeas || 0}
                    </div>
                  </div>
                  <div className="rounded-lg bg-red-50 p-3 dark:bg-red-900/20">
                    <div className="text-xs text-red-600 dark:text-red-400">Rejected Ideas</div>
                    <div className="mt-1 text-xl font-bold text-red-700 dark:text-red-300">
                      {stats.rejectedIdeas || 0}
                    </div>
                  </div>
                  <div className="rounded-lg bg-purple-50 p-3 dark:bg-purple-900/20">
                    <div className="text-xs text-purple-600 dark:text-purple-400">Acceptance Rate</div>
                    <div className="mt-1 text-xl font-bold text-purple-700 dark:text-purple-300">
                      {stats.acceptanceRate ? stats.acceptanceRate.toFixed(1) : 0}%
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-4 rounded-lg bg-slate-100 p-3 dark:bg-slate-800">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  🤖 Unified AI Analysis Features:
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-blue-100 px-2 py-1 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                    Technical Indicators
                  </span>
                  <span className="rounded-full bg-green-100 px-2 py-1 text-green-800 dark:bg-green-900 dark:text-green-200">
                    Price Action Analysis
                  </span>
                  <span className="rounded-full bg-purple-100 px-2 py-1 text-purple-800 dark:bg-purple-900 dark:text-purple-200">
                    Sentiment Analysis
                  </span>
                  <span className="rounded-full bg-yellow-100 px-2 py-1 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">
                    Market Context
                  </span>
                  <span className="rounded-full bg-orange-100 px-2 py-1 text-orange-800 dark:bg-orange-900 dark:text-orange-200">
                    Risk Assessment
                  </span>
                  <span className="rounded-full bg-pink-100 px-2 py-1 text-pink-800 dark:bg-pink-900 dark:text-pink-200">
                    LLM Reasoning
                  </span>
                </div>
              </div>
            </div>
          )}
        </header>

        {!selectedPortfolio ? (
          <div className="rounded-lg border border-slate-200 bg-white p-12 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-slate-500 dark:text-slate-400">
              No portfolio found. Please create a portfolio first.
            </p>
          </div>
        ) : ideas.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-12 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="mb-4 text-slate-500 dark:text-slate-400">
              {selectedPortfolioData?.ideaTrackingEnabled
                ? "No pending ideas. Click 'Scan for Ideas' to generate ideas."
                : "Idea tracking is not enabled for this portfolio. Enable it above to start receiving ideas."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {ideas.map((idea) => {
              const currentPrice = currentPrices[idea.symbol];
              const priceChange = idea.entryPrice && currentPrice
                ? ((currentPrice - idea.entryPrice) / idea.entryPrice) * 100
                : null;
              const priceChangeColor = priceChange && priceChange > 0
                ? "text-green-600 dark:text-green-400"
                : priceChange && priceChange < 0
                ? "text-red-600 dark:text-red-400"
                : "text-slate-600 dark:text-slate-400";

              return (
                <div
                  key={idea.id}
                  className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="mb-3 flex items-center gap-3 flex-wrap">
                        <h3 className="text-2xl font-bold text-slate-900 dark:text-white">
                          {idea.symbol}
                        </h3>
                        <span
                          className={`rounded-full px-3 py-1 text-sm font-medium ${
                            idea.action === "BUY"
                              ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                              : idea.action === "SELL"
                              ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200"
                              : "bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {idea.action}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-sm font-medium ${
                            idea.ideaType === "CLOSE_POSITION"
                              ? "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200"
                              : idea.ideaType === "ADD_TO_POSITION"
                              ? "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
                              : idea.ideaType === "SHORT_POSITION"
                              ? "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200"
                              : "bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-200"
                          }`}
                        >
                          {getIdeaTypeLabel(idea.ideaType, idea.action)}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-sm font-medium ${
                            idea.urgency === "HIGH"
                              ? "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200"
                              : idea.urgency === "MEDIUM"
                              ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200"
                              : "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
                          }`}
                        >
                          {idea.urgency}
                        </span>
                        {idea.dataSource && (
                          <span className="rounded-full bg-purple-100 px-3 py-1 text-sm font-medium text-purple-800 dark:bg-purple-900 dark:text-purple-200">
                            {idea.dataSource}
                          </span>
                        )}
                      </div>

                      {/* Idea type description */}
                      {idea.ideaType && idea.ideaType !== "HOLD" && (
                        <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">
                          💡 {getIdeaTypeDescription(idea.ideaType, idea.action)}
                        </div>
                      )}

                      {/* Timestamp and Expiration */}
                      <div className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                        <div className="flex gap-4 flex-wrap">
                          <span>
                            📅 Created: {new Date(idea.createdAt).toLocaleString()}
                          </span>
                          <span>
                            ⏰ Expires: {new Date(idea.expiresAt || "").toLocaleString()}
                          </span>
                          {idea.createdAt && (
                            <span>
                              ⏱️ Age: {Math.floor((Date.now() - new Date(idea.createdAt).getTime()) / (1000 * 60 * 60))}h ago
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Analysis Details */}
                      <div className="mb-4 text-slate-600 dark:text-slate-400">
                        {formatReasoning(idea.reasoning)}
                      </div>

                      {/* Signal Details Grid */}
                      <div className="mb-4 grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 dark:bg-slate-800 md:grid-cols-4">
                        <div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">Confidence</div>
                          <div className="text-lg font-bold text-slate-900 dark:text-white">
                            {Math.round(idea.confidence * 100)}%
                          </div>
                        </div>
                        {idea.riskRewardRatio && (
                          <div>
                            <div className="text-xs text-slate-600 dark:text-slate-400">Risk/Reward</div>
                            <div className="text-lg font-bold text-slate-900 dark:text-white">
                              {idea.riskRewardRatio.toFixed(1)}
                            </div>
                          </div>
                        )}
                        <div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">Quantity</div>
                          <div className="text-lg font-bold text-slate-900 dark:text-white">
                            {idea.quantity}
                          </div>
                        </div>
                        {currentPrice && (
                          <div>
                            <div className="text-xs text-slate-600 dark:text-slate-400">Current Price</div>
                            <div className="text-lg font-bold text-slate-900 dark:text-white">
                              ${formatPrice(currentPrice)}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Price Details */}
                      {(idea.entryPrice || currentPrice || idea.stopLoss || idea.takeProfit) && (
                        <div className="mb-4 space-y-2">
                          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                            {idea.entryPrice && (
                              <div>
                                <span className="text-slate-600 dark:text-slate-400">
                                  Entry Price:
                                </span>{" "}
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  ${idea.entryPrice}
                                </span>
                              </div>
                            )}
                            {currentPrice && (
                              <div>
                                <span className="text-slate-600 dark:text-slate-400">
                                  Current:
                                </span>{" "}
                                <span className={`font-semibold ${priceChangeColor}`}>
                                  ${formatPrice(currentPrice)}
                                  {priceChange !== null && (
                                    <span className="ml-1">
                                      ({priceChange > 0 ? "+" : ""}{priceChange.toFixed(2)}%)
                                    </span>
                                  )}
                                </span>
                              </div>
                            )}
                            {idea.stopLoss && idea.stopLoss !== 0 && (
                              <div>
                                <span className="text-slate-600 dark:text-slate-400">
                                  Stop Loss:
                                </span>{" "}
                                <span className="font-semibold text-red-600 dark:text-red-400">
                                  ${idea.stopLoss}
                                </span>
                              </div>
                            )}
                            {idea.takeProfit && idea.takeProfit !== 0 && (
                              <div>
                                <span className="text-slate-600 dark:text-slate-400">
                                  Take Profit:
                                </span>{" "}
                                <span className="font-semibold text-green-600 dark:text-green-400">
                                  ${idea.takeProfit}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* HOLD-specific hints */}
                      {idea.action === "HOLD" && idea.metadata && (
                        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                          <div className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                            📊 Analysis Details (HOLD Recommendation)
                          </div>
                          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                            {idea.metadata.entryHint && idea.metadata.entryHint !== "N/A" && (
                              <div>
                                <span className="font-semibold">Entry Hint:</span> {idea.metadata.entryHint}
                              </div>
                            )}
                            {idea.metadata.stopLossHint && idea.metadata.stopLossHint !== "N/A" && (
                              <div>
                                <span className="font-semibold">Stop Loss Hint:</span> {idea.metadata.stopLossHint}
                              </div>
                            )}
                            {idea.metadata.takeProfitHint && idea.metadata.takeProfitHint !== "N/A" && (
                              <div>
                                <span className="font-semibold">Take Profit Hint:</span> {idea.metadata.takeProfitHint}
                              </div>
                            )}
                            {idea.metadata.riskReward && idea.metadata.riskReward !== "N/A" && (
                              <div>
                                <span className="font-semibold">Risk/Reward:</span> {idea.metadata.riskReward}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Price Change Visual Indicator */}
                      {idea.action !== "HOLD" && idea.entryPrice && idea.stopLoss && idea.takeProfit && idea.stopLoss !== 0 && idea.takeProfit !== 0 && (
                        <div className="mb-4">
                          <div className="relative h-2 rounded-full bg-slate-200 dark:bg-slate-700">
                            {idea.action === "BUY" ? (
                              // For BUY: Green target on right, red stop on left
                              <div
                                className="absolute h-2 rounded-full bg-gradient-to-r from-red-500 via-yellow-500 to-green-500"
                                style={{
                                  left: `${Math.min(100, Math.max(0, ((Math.min(idea.stopLoss, idea.takeProfit) - Math.max(idea.stopLoss, idea.takeProfit)) / (idea.entryPrice - Math.max(idea.stopLoss, idea.takeProfit))) * 100))}%`,
                                  right: `${Math.min(100, Math.max(0, ((Math.max(idea.stopLoss, idea.takeProfit) - idea.entryPrice) / (Math.max(idea.stopLoss, idea.takeProfit) - Math.min(idea.stopLoss, idea.takeProfit))) * 100))}%`,
                                }}
                              ></div>
                            ) : (
                              // For SELL: Green target on left, red stop on right (inverted)
                              <div
                                className="absolute h-2 rounded-full bg-gradient-to-r from-green-500 via-yellow-500 to-red-500"
                                style={{
                                  left: `${Math.min(100, Math.max(0, ((Math.min(idea.stopLoss, idea.takeProfit) - Math.max(idea.stopLoss, idea.takeProfit)) / (idea.entryPrice - Math.max(idea.stopLoss, idea.takeProfit))) * 100))}%`,
                                  right: `${Math.min(100, Math.max(0, ((Math.max(idea.stopLoss, idea.takeProfit) - idea.entryPrice) / (Math.max(idea.stopLoss, idea.takeProfit) - Math.min(idea.stopLoss, idea.takeProfit))) * 100))}%`,
                                }}
                              ></div>
                            )}
                            <div
                              className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-blue-600"
                              style={{ left: "50%" }}
                            ></div>
                          </div>
                          <div className="mt-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                            {idea.action === "SELL" ? (
                              <>
                                <span className="text-green-600 font-medium">Target: ${idea.takeProfit} ↓</span>
                                <span className="font-semibold text-blue-600">Entry: ${idea.entryPrice}</span>
                                <span className="text-red-600 font-medium">Stop: ${idea.stopLoss} ↑</span>
                              </>
                            ) : (
                              <>
                                <span className="text-red-600 font-medium">Stop: ${idea.stopLoss} ↓</span>
                                <span className="font-semibold text-blue-600">Entry: ${idea.entryPrice}</span>
                                <span className="text-green-600 font-medium">Target: ${idea.takeProfit} ↑</span>
                              </>
                            )}
                          </div>
                          <div className="mt-1 text-xs text-slate-400 dark:text-slate-500 text-center">
                            {idea.action === "SELL"
                              ? "Short: Profit when price drops ↓"
                              : "Long: Profit when price rises ↑"}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="ml-6 flex gap-2">
                      {idea.action !== "HOLD" ? (
                        <>
                          <button
                            onClick={() => handleAction(idea.id, "reject")}
                            className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40"
                          >
                            Reject
                          </button>
                          <button
                            onClick={() => handleAction(idea.id, "approve")}
                            className="rounded-lg border border-green-300 bg-green-50 px-4 py-2 text-green-700 hover:bg-green-100 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400 dark:hover:bg-green-900/40"
                          >
                            Approve
                          </button>
                        </>
                      ) : (
                        <div className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                          ℹ️ Information only - no action required
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Scan Progress Modal */}
      <ScanProgressModal
        isOpen={showProgressModal}
        jobId={currentJobId}
        onComplete={handleScanComplete}
        onError={handleScanError}
        onClose={handleCloseModal}
        onCancel={handleCancelScan}
      />
    </>
  );
}

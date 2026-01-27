"use client";

import { useEffect, useState, useRef } from "react";
import { Header } from "@/components/Header";
import { getAccessToken } from "@/lib/api/auth";
import { PortfolioSyncSettings } from "@/components/PortfolioSyncSettings";
import { Settings, Filter, ChevronDown, Check, ChevronUp, Wallet, Trash2, Edit2, MoreVertical } from "lucide-react";

interface Portfolio {
  id: string;
  name: string;
  description?: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

interface Position {
  id: string;
  symbol: string;
  quantity: number;
  avgCost: number;
  currentPrice?: number;
  marketValue?: number;
  unrealizedPnl?: number;
  currency: string;
  source: "MANUAL" | "BROKER_SYNC" | "IMPORT";
  lastSyncedAt?: string;
}

interface Quote {
  symbol: string;
  price: number;
  change24h?: number;
  changePercent24h?: number;
  timestamp: Date;
}

interface PortfolioWithPositions extends Portfolio {
  positions: Position[];
}

interface PortfolioSummary {
  totalValue: number;
  totalPnL: number;
  totalPnLPercent: number;
  positionCount: number;
}

interface WalletOverview {
  walletName: string;
  balance: number;
  activate: boolean;
}

interface SyncStatus {
  portfolioId: string;
  isConfigured: boolean;
  isActive: boolean;
  autoSync: boolean;
  syncInterval: number;
  lastSyncAt: string | null;
  nextSyncAt: string | null;
  broker: {
    name: string;
    type: string;
  } | null;
  walletOverview?: WalletOverview[] | null;
}

type SortField = "symbol" | "marketValue" | "currentPrice" | "holdingsPct" | "todayPnl" | "unrealizedPnl";
type SortOrder = "asc" | "desc";

const PORTFOLIO_API = process.env.NEXT_PUBLIC_PORTFOLIO_API_URL || "http://localhost:3007/api";
const MARKET_DATA_API = process.env.NEXT_PUBLIC_MARKET_DATA_API_URL || "http://localhost:3002/api";

const ITEMS_PER_PAGE = 10;

// Sort indicator icon component
function SortIndicator({ field, currentField, order }: { field: SortField; currentField: SortField; order: SortOrder }) {
  if (field !== currentField) {
    return (
      <svg className="h-3 w-3 text-slate-400 opacity-0 group-hover:opacity-100" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
      </svg>
    );
  }
  return (
    <svg className="h-3 w-3 text-slate-600 dark:text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      {order === "asc" ? (
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
      ) : (
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7" />
      )}
    </svg>
  );
}

export default function PortfolioPage() {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [selectedPortfolio, setSelectedPortfolio] = useState<PortfolioWithPositions | null>(null);
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAddPositionModal, setShowAddPositionModal] = useState(false);
  const [showSyncSettings, setShowSyncSettings] = useState(false);
  const [showEditPositionModal, setShowEditPositionModal] = useState(false);
  const [showDeletePortfolioModal, setShowDeletePortfolioModal] = useState(false);
  const [positionToEdit, setPositionToEdit] = useState<Position | null>(null);
  const [newPortfolioName, setNewPortfolioName] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [quotes, setQuotes] = useState<Map<string, Quote>>(new Map());

  const filterDropdownRef = useRef<HTMLDivElement>(null);
  const [showPortfolioMenu, setShowPortfolioMenu] = useState(false);
  const portfolioMenuRef = useRef<HTMLDivElement>(null);

  // Sorting state
  const [sortField, setSortField] = useState<SortField>("symbol");
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);

  // Filter state
  const [hideSmallAssets, setHideSmallAssets] = useState(false);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [walletCollapsed, setWalletCollapsed] = useState(false);

  // Batch delete state
  const [selectedPositions, setSelectedPositions] = useState<Set<string>>(new Set());
  const [showBatchDeleteConfirm, setShowBatchDeleteConfirm] = useState(false);

  // Load saved preferences for portfolio
  useEffect(() => {
    if (selectedPortfolio) {
      const savedFilter = localStorage.getItem(`portfolio-filter-${selectedPortfolio.id}`);
      setHideSmallAssets(savedFilter === 'true');

      const savedWalletCollapsed = localStorage.getItem(`wallet-collapsed-${selectedPortfolio.id}`);
      setWalletCollapsed(savedWalletCollapsed === 'true');
    }
  }, [selectedPortfolio?.id]);

  // Save filter preference when changed
  useEffect(() => {
    if (selectedPortfolio) {
      localStorage.setItem(`portfolio-filter-${selectedPortfolio.id}`, String(hideSmallAssets));
    }
  }, [hideSmallAssets, selectedPortfolio?.id]);

  // Save wallet collapsed preference when changed
  useEffect(() => {
    if (selectedPortfolio) {
      localStorage.setItem(`wallet-collapsed-${selectedPortfolio.id}`, String(walletCollapsed));
    }
  }, [walletCollapsed, selectedPortfolio?.id]);

  useEffect(() => {
    fetchPortfolios();
  }, []);

  useEffect(() => {
    if (selectedPortfolio) {
      fetchSummary(selectedPortfolio.id);
      fetchSyncStatus(selectedPortfolio.id);
      fetchQuotes(selectedPortfolio.positions.map(p => p.symbol));
    }
  }, [selectedPortfolio]);

  // Reset pagination when portfolio changes or filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedPortfolio?.id, hideSmallAssets]);

  // Update quotes every 30 seconds
  useEffect(() => {
    if (!selectedPortfolio) return;
    const interval = setInterval(() => {
      fetchQuotes(selectedPortfolio.positions.map(p => p.symbol));
    }, 30000);
    return () => clearInterval(interval);
  }, [selectedPortfolio]);

  // Close filter dropdown and portfolio menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(event.target as Node)) {
        setShowFilterDropdown(false);
      }
      if (portfolioMenuRef.current && !portfolioMenuRef.current.contains(event.target as Node)) {
        setShowPortfolioMenu(false);
      }
    };

    if (showFilterDropdown || showPortfolioMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showFilterDropdown, showPortfolioMenu]);

  async function fetchPortfolios() {
    try {
      const token = getAccessToken();
      if (!token) {
        console.error("No access token found");
        setLoading(false);
        return;
      }
      const res = await fetch(`${PORTFOLIO_API}/portfolios`, {
        credentials: "include",
        headers: {
          "Authorization": `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setPortfolios(data);
        if (data.length > 0) {
          const defaultPortfolio = data.find((p: Portfolio) => p.isDefault) || data[0];
          await fetchPortfolioDetails(defaultPortfolio.id);
        }
      }
    } catch (error) {
      console.error("Failed to fetch portfolios:", error);
    } finally {
      setLoading(false);
    }
  }

  async function fetchPortfolioDetails(portfolioId: string) {
    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios/${portfolioId}`, {
        credentials: "include",
        headers: {
          "Authorization": `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedPortfolio(data);
      }
    } catch (error) {
      console.error("Failed to fetch portfolio details:", error);
    }
  }

  async function fetchSummary(portfolioId: string) {
    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios/${portfolioId}/summary`, {
        credentials: "include",
        headers: {
          "Authorization": `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setSummary(data);
      }
    } catch (error) {
      console.error("Failed to fetch summary:", error);
    }
  }

  async function fetchSyncStatus(portfolioId: string) {
    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios/${portfolioId}/sync/status`, {
        credentials: "include",
        headers: {
          "Authorization": `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setSyncStatus(data);
      }
    } catch (error) {
      console.error("Failed to fetch sync status:", error);
    }
  }

  async function fetchQuotes(symbols: string[]) {
    if (symbols.length === 0) return;
    try {
      const res = await fetch(`${MARKET_DATA_API}/market-data/quotes?symbols=${symbols.join(",")}`);
      if (res.ok) {
        const data = await res.json();
        const quotesMap = new Map<string, Quote>();
        data.forEach((quote: Quote) => {
          quotesMap.set(quote.symbol, quote);
        });
        setQuotes(quotesMap);
      }
    } catch (error) {
      console.error("Failed to fetch quotes:", error);
    }
  }

  async function createPortfolio() {
    if (!newPortfolioName.trim()) return;

    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        credentials: "include",
        body: JSON.stringify({ name: newPortfolioName }),
      });

      if (res.ok) {
        const newPortfolio = await res.json();
        setPortfolios([...portfolios, newPortfolio]);
        setShowAddModal(false);
        setNewPortfolioName("");
        await fetchPortfolioDetails(newPortfolio.id);
      }
    } catch (error) {
      console.error("Failed to create portfolio:", error);
    }
  }

  async function triggerSync() {
    if (!selectedPortfolio) return;

    setSyncing(true);
    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios/${selectedPortfolio.id}/sync`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Authorization": `Bearer ${token}`,
        },
      });

      if (res.ok) {
        await fetchPortfolioDetails(selectedPortfolio.id);
        await fetchSummary(selectedPortfolio.id);
      }
    } catch (error) {
      console.error("Failed to sync portfolio:", error);
    } finally {
      setSyncing(false);
    }
  }

  async function deletePortfolio() {
    if (!selectedPortfolio) return;

    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }

      const res = await fetch(`${PORTFOLIO_API}/portfolios/${selectedPortfolio.id}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`,
        },
        credentials: "include",
      });

      if (res.ok) {
        setShowDeletePortfolioModal(false);
        setSelectedPortfolio(null);
        setSummary(null);
        setSyncStatus(null);
        await fetchPortfolios();
        alert("Portfolio deleted successfully!");
      } else {
        const errorData = await res.json().catch(() => ({ message: "Failed to delete portfolio" }));
        alert(`Failed to delete portfolio: ${errorData.message || res.statusText}`);
      }
    } catch (error) {
      console.error("Failed to delete portfolio:", error);
      alert("Failed to delete portfolio. Please try again.");
    }
  }

  async function updatePosition(positionId: string, updates: { avgCost?: number; quantity?: number }) {
    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios/${selectedPortfolio?.id}/positions/${positionId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        credentials: "include",
        body: JSON.stringify(updates),
      });

      if (res.ok && selectedPortfolio) {
        await fetchPortfolioDetails(selectedPortfolio.id);
        await fetchSummary(selectedPortfolio.id);
        return true;
      }
      return false;
    } catch (error) {
      console.error("Failed to update position:", error);
      return false;
    }
  }

  // Batch delete functions
  const togglePositionSelection = (positionId: string) => {
    setSelectedPositions(prev => {
      const newSet = new Set(prev);
      if (newSet.has(positionId)) {
        newSet.delete(positionId);
      } else {
        newSet.add(positionId);
      }
      return newSet;
    });
  };

  const toggleSelectAll = () => {
    if (!selectedPortfolio) return;
    const filteredPositions = getPaginatedPositions(getSortedPositions(getFilteredPositions(selectedPortfolio.positions)));

    if (filteredPositions.length === 0) return;

    const allSelected = filteredPositions.every(p => selectedPositions.has(p.id));
    if (allSelected) {
      // Deselect all visible positions
      setSelectedPositions(prev => {
        const newSet = new Set(prev);
        filteredPositions.forEach(p => newSet.delete(p.id));
        return newSet;
      });
    } else {
      // Select all visible positions
      setSelectedPositions(prev => {
        const newSet = new Set(prev);
        filteredPositions.forEach(p => newSet.add(p.id));
        return newSet;
      });
    }
  };

  const isAllSelected = () => {
    if (!selectedPortfolio) return false;
    const filteredPositions = getPaginatedPositions(getSortedPositions(getFilteredPositions(selectedPortfolio.positions)));
    if (filteredPositions.length === 0) return false;
    return filteredPositions.every(p => selectedPositions.has(p.id));
  };

  const isSomeSelected = () => {
    if (!selectedPortfolio) return false;
    const filteredPositions = getPaginatedPositions(getSortedPositions(getFilteredPositions(selectedPortfolio.positions)));
    return filteredPositions.some(p => selectedPositions.has(p.id));
  };

  async function handleBatchDelete() {
    if (selectedPositions.size === 0) return;

    try {
      const token = getAccessToken();
      if (!token) return;

      const res = await fetch(`${PORTFOLIO_API}/positions/batch-delete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        credentials: "include",
        body: JSON.stringify({ ids: Array.from(selectedPositions) }),
      });

      if (res.ok) {
        const data = await res.json();
        setSelectedPositions(new Set());
        setShowBatchDeleteConfirm(false);
        if (selectedPortfolio) {
          await fetchPortfolioDetails(selectedPortfolio.id);
          await fetchSummary(selectedPortfolio.id);
        }
      }
    } catch (error) {
      console.error("Failed to batch delete positions:", error);
    }
  }

  // Sorting and pagination helpers
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  // Filter positions based on market value
  const getFilteredPositions = (positions: Position[]): Position[] => {
    if (!hideSmallAssets) return positions;

    return positions.filter(position => {
      const quote = quotes.get(position.symbol);
      const currentPrice = quote?.price || position.currentPrice;
      const marketValue = currentPrice ? position.quantity * currentPrice : position.marketValue;
      return (marketValue || 0) >= 1;
    });
  };

  const getSortedPositions = (positions: Position[]): Position[] => {
    if (!positions) return [];
    return [...positions].sort((a, b) => {
      let aValue: number | string;
      let bValue: number | string;

      switch (sortField) {
        case "symbol":
          aValue = a.symbol.toLowerCase();
          bValue = b.symbol.toLowerCase();
          break;
        case "currentPrice":
          aValue = a.currentPrice ?? 0;
          bValue = b.currentPrice ?? 0;
          break;
        case "marketValue":
          aValue = a.marketValue ?? 0;
          bValue = b.marketValue ?? 0;
          break;
        case "unrealizedPnl":
          aValue = a.unrealizedPnl ?? 0;
          bValue = b.unrealizedPnl ?? 0;
          break;
        case "holdingsPct":
          aValue = ((a.marketValue ?? 0) / (summary?.totalValue ?? 1)) * 100;
          bValue = ((b.marketValue ?? 0) / (summary?.totalValue ?? 1)) * 100;
          break;
        case "todayPnl":
          const aQuote = quotes.get(a.symbol);
          const bQuote = quotes.get(b.symbol);
          aValue = aQuote?.change24h ? aQuote.change24h * a.quantity : 0;
          bValue = bQuote?.change24h ? bQuote.change24h * b.quantity : 0;
          break;
        default:
          return 0;
      }

      if (typeof aValue === "string" && typeof bValue === "string") {
        return sortOrder === "asc"
          ? aValue.localeCompare(bValue)
          : bValue.localeCompare(aValue);
      }

      return sortOrder === "asc" ? (aValue as number) - (bValue as number) : (bValue as number) - (aValue as number);
    });
  };

  const getPaginatedPositions = (positions: Position[]): Position[] => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return positions.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  };

  const getTotalPages = (positions: Position[]): number => {
    return Math.ceil(positions.length / ITEMS_PER_PAGE);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-lg">Loading portfolio...</div>
      </div>
    );
  }

  return (
    <>
      <Header />
      <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-6">
        <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Portfolio</h1>
          <p className="text-slate-600 dark:text-slate-400">Track your investments</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
        >
          + New Portfolio
        </button>
      </header>

      {portfolios.length > 0 && (
        <div className="mb-6 flex items-center gap-4">
          <div className="relative">
            <select
              value={selectedPortfolio?.id || ""}
              onChange={(e) => fetchPortfolioDetails(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 pr-10 dark:border-slate-700 dark:bg-slate-800 dark:text-white appearance-none"
            >
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.isDefault && "(Default)"}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute right-0 top-0 flex h-full items-center px-3 text-slate-500">
              <ChevronDown className="w-4 h-4" />
            </div>
          </div>
          {selectedPortfolio && (
            <div className="relative" ref={portfolioMenuRef}>
              <button
                onClick={() => setShowPortfolioMenu(!showPortfolioMenu)}
                className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                title="Portfolio options"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
              {showPortfolioMenu && (
                <div className="absolute right-0 top-full z-10 mt-2 w-48 rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <button
                    onClick={() => {
                      setShowDeletePortfolioModal(true);
                      setShowPortfolioMenu(false);
                    }}
                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete Portfolio
                  </button>
                </div>
              )}
            </div>
          )}
          <button
            onClick={triggerSync}
            disabled={syncing}
            className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white disabled:opacity-50"
          >
            {syncing ? "Syncing..." : "Sync"}
          </button>
          {selectedPortfolio && (
            <button
              onClick={() => setShowSyncSettings(true)}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              title="Sync Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
          {selectedPortfolio && (
            <div className="relative" ref={filterDropdownRef}>
              <button
                onClick={() => setShowFilterDropdown(!showFilterDropdown)}
                className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                title="Filter positions"
              >
                <Filter className="w-4 h-4" />
                <span className="text-sm">Filter</span>
                <ChevronDown className="w-3 h-3" />
              </button>
              {showFilterDropdown && (
                <div className="absolute right-0 top-full z-10 mt-2 w-64 rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <div className="p-4">
                    <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Position Filters</h3>
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hideSmallAssets}
                        onChange={(e) => setHideSmallAssets(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                            Hide assets &lt; $1
                          </span>
                          {hideSmallAssets && (
                            <Check className="w-4 h-4 text-blue-600" />
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Hide positions with market value less than $1 USD
                        </p>
                      </div>
                    </label>
                    {hideSmallAssets && (() => {
                      const hiddenCount = selectedPortfolio.positions.filter(p => {
                        const quote = quotes.get(p.symbol);
                        const currentPrice = quote?.price || p.currentPrice;
                        const marketValue = currentPrice ? p.quantity * currentPrice : p.marketValue;
                        return (marketValue || 0) < 1;
                      }).length;
                      return hiddenCount > 0 && (
                        <div className="mt-3 rounded-md bg-blue-50 px-3 py-2 dark:bg-blue-900/20">
                          <p className="text-xs text-blue-700 dark:text-blue-300">
                            {hiddenCount} position{hiddenCount > 1 ? 's' : ''} hidden
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {summary && selectedPortfolio && (
        <div className="mb-8 grid gap-4 md:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-400">Total Value</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              {"$"}{summary.totalValue.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-400">Total P&L</p>
            <p className={"text-2xl font-bold " + (summary.totalPnL >= 0 ? "text-green-600" : "text-red-600")}>
              {summary.totalPnL >= 0 ? "+" : ""}${summary.totalPnL.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-400">Return</p>
            <p className={"text-2xl font-bold " + (summary.totalPnLPercent >= 0 ? "text-green-600" : "text-red-600")}>
              {summary.totalPnLPercent >= 0 ? "+" : ""}{summary.totalPnLPercent.toFixed(2)}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-400">Positions</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">{summary.positionCount}</p>
          </div>
        </div>
      )}

      {syncStatus?.walletOverview && syncStatus.walletOverview.length > 0 && (
        <div className="mb-8 rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            onClick={() => setWalletCollapsed(!walletCollapsed)}
            className="flex w-full items-center justify-between px-6 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Wallet className="w-5 h-5 text-slate-600 dark:text-slate-400" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Wallet Overview</h2>
            </div>
            {walletCollapsed ? (
              <ChevronDown className="w-5 h-5 text-slate-400" />
            ) : (
              <ChevronUp className="w-5 h-5 text-slate-400" />
            )}
          </button>

          {!walletCollapsed && (
            <div className="px-6 pb-6">
              <div className="mb-4 mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {syncStatus.walletOverview
                  .filter((w) => w.balance > 0)
                  .map((wallet, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                      <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">{wallet.walletName}</p>
                      <p className="text-xl font-bold text-slate-900 dark:text-white">
                        {wallet.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
                      </p>
                    </div>
                  ))}
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-700">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-400">Total Balance</p>
                <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                  {syncStatus.walletOverview
                    .reduce((sum, w) => sum + w.balance, 0)
                    .toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
                  USDT
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {selectedPortfolio && (
        <div className="mb-4 flex justify-end">
          <button
            onClick={() => setShowAddPositionModal(true)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
          >
            + Add Position
          </button>
        </div>
      )}

      {selectedPortfolio && (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {selectedPortfolio.name} - {selectedPortfolio.positions.some(p => p.source === "BROKER_SYNC") ? "Synced" : "Manual"}
              </h2>
              {hideSmallAssets && (() => {
                const hiddenCount = selectedPortfolio.positions.filter(p => {
                  const quote = quotes.get(p.symbol);
                  const currentPrice = quote?.price || p.currentPrice;
                  const marketValue = currentPrice ? p.quantity * currentPrice : p.marketValue;
                  return (marketValue || 0) < 1;
                }).length;
                return hiddenCount > 0 && (
                  <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                    ({hiddenCount} hidden)
                  </span>
                );
              })()}
            </div>
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {getFilteredPositions(selectedPortfolio.positions).length} position{getFilteredPositions(selectedPortfolio.positions).length !== 1 ? "s" : ""}
            </span>
          </div>
          <div className="overflow-x-auto">
            {selectedPositions.size > 0 && (
              <div className="mb-4 flex items-center justify-between rounded-lg bg-red-50 p-3 dark:bg-red-900/20">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-red-700 dark:text-red-400">
                    {selectedPositions.size} position{selectedPositions.size !== 1 ? "s" : ""} selected
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSelectedPositions(new Set())}
                    className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setShowBatchDeleteConfirm(true)}
                    className="flex items-center gap-2 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete Selected
                  </button>
                </div>
              </div>
            )}
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className="w-10 px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={isAllSelected()}
                      ref={(input) => {
                        if (input) {
                          input.indeterminate = isSomeSelected() && !isAllSelected();
                        }
                      }}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700"
                    />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                    <button
                      onClick={() => handleSort("symbol")}
                      className="group flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      Symbol
                      <SortIndicator field="symbol" currentField={sortField} order={sortOrder} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                    <button
                      onClick={() => handleSort("marketValue")}
                      className="group ml-auto flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      Market Value / Quantity
                      <SortIndicator field="marketValue" currentField={sortField} order={sortOrder} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                    <button
                      onClick={() => handleSort("currentPrice")}
                      className="group ml-auto flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      Last Price / Avg Cost
                      <SortIndicator field="currentPrice" currentField={sortField} order={sortOrder} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                    <button
                      onClick={() => handleSort("holdingsPct")}
                      className="group ml-auto flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      Holdings %
                      <SortIndicator field="holdingsPct" currentField={sortField} order={sortOrder} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                    <button
                      onClick={() => handleSort("todayPnl")}
                      className="group ml-auto flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      Today's P&L
                      <SortIndicator field="todayPnl" currentField={sortField} order={sortOrder} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                    <button
                      onClick={() => handleSort("unrealizedPnl")}
                      className="group ml-auto flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      Total P&L
                      <SortIndicator field="unrealizedPnl" currentField={sortField} order={sortOrder} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(() => {
                  const filteredPositions = getFilteredPositions(selectedPortfolio.positions);
                  const filteredTotalValue = filteredPositions.reduce((sum, p) => {
                    const quote = quotes.get(p.symbol);
                    const price = quote?.price || p.currentPrice;
                    return sum + (price ? p.quantity * price : (p.marketValue || 0));
                  }, 0);

                  return getPaginatedPositions(getSortedPositions(filteredPositions)).map((position) => {
                    const quote = quotes.get(position.symbol);
                    const currentPrice = quote?.price || position.currentPrice;
                    const marketValue = currentPrice ? position.quantity * currentPrice : position.marketValue;
                    const holdingsPct = filteredTotalValue > 0 ? ((marketValue || 0) / filteredTotalValue) * 100 : 0;
                    const todayPnl = quote?.change24h ? quote.change24h * position.quantity : 0;
                  const todayPnlPercent = quote?.changePercent24h || 0;
                  const unrealizedPnl = currentPrice && position.avgCost
                    ? (currentPrice - position.avgCost) * position.quantity
                    : position.unrealizedPnl;

                  return (
                    <tr key={position.id} className={`hover:bg-slate-50 dark:hover:bg-slate-800 ${selectedPositions.has(position.id) ? "bg-blue-50 dark:bg-blue-900/20" : ""}`}>
                      <td className="w-10 px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={selectedPositions.has(position.id)}
                          onChange={() => togglePositionSelection(position.id)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700"
                        />
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {position.symbol}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-col items-end">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {marketValue ? "$" + marketValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-"}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {position.quantity.toLocaleString()} shares
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-col items-end">
                          <span className="text-slate-900 dark:text-white">
                            {currentPrice ? "$" + currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-"}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Avg ${position.avgCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                        {holdingsPct > 0 ? holdingsPct.toFixed(2) + "%" : "-"}
                      </td>
                      <td className={"px-4 py-3 text-right font-medium " + (todayPnl >= 0 ? "text-green-600" : "text-red-600")}>
                        {todayPnl !== 0 ? (
                          <div className="flex flex-col items-end">
                            <span>{todayPnl >= 0 ? "+" : ""}${todayPnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            <span className="text-xs opacity-75">{todayPnlPercent >= 0 ? "+" : ""}{todayPnlPercent.toFixed(2)}%</span>
                          </div>
                        ) : "-"}
                      </td>
                      <td className={"px-4 py-3 text-right font-medium " + ((unrealizedPnl ?? 0) >= 0 ? "text-green-600" : "text-red-600")}>
                        {unrealizedPnl != null ? (
                          <div className="flex flex-col items-end">
                            <span>{(unrealizedPnl ?? 0) >= 0 ? "+" : ""}${unrealizedPnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            {position.avgCost > 0 ? (
                              <span className="text-xs opacity-75">{unrealizedPnl >= 0 ? "+" : ""}{((unrealizedPnl / (position.avgCost * position.quantity)) * 100).toFixed(2)}%</span>
                            ) : (
                              <span className="text-xs opacity-75">-</span>
                            )}
                          </div>
                        ) : "-"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setPositionToEdit(position);
                            setShowEditPositionModal(true);
                          }}
                          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                          title="Edit position"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                  });
                })()}
                {getFilteredPositions(selectedPortfolio.positions).length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      {hideSmallAssets
                        ? `No positions with market value ≥ $1. ${selectedPortfolio.positions.length > 0 ? 'Uncheck "Hide assets &lt; $1" to see all positions.' : ''}`
                        : 'No positions yet. Click "Add Position" to get started.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {getFilteredPositions(selectedPortfolio.positions).length > ITEMS_PER_PAGE && (() => {
            const filteredPositions = getFilteredPositions(selectedPortfolio.positions);
            const totalPages = getTotalPages(filteredPositions);
            let startPage = 1;
            let endPage = totalPages;

            // Show pages around current page
            if (totalPages > 5) {
              if (currentPage <= 3) {
                endPage = 5;
              } else if (currentPage >= totalPages - 2) {
                startPage = totalPages - 4;
              } else {
                startPage = currentPage - 2;
                endPage = currentPage + 2;
              }
            }

            const pageNumbers = [];
            for (let j = startPage; j <= endPage; j++) {
              pageNumbers.push(j);
            }

            return (
              <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4 dark:border-slate-800">
                <div className="text-sm text-slate-600 dark:text-slate-400">
                  Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} to {Math.min(currentPage * ITEMS_PER_PAGE, filteredPositions.length)} of {filteredPositions.length} positions
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed dark:border-slate-700 dark:text-white disabled:hover:bg-transparent"
                  >
                    Previous
                  </button>
                  {pageNumbers.map((pageNum) => (
                    <button
                      key={pageNum}
                      onClick={() => setCurrentPage(pageNum)}
                      className={"rounded-lg border px-3 py-1 text-sm " + (
                        pageNum === currentPage
                          ? "border-blue-500 bg-blue-500 text-white"
                          : "border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:text-white dark:hover:bg-slate-800"
                      )}
                    >
                      {pageNum}
                    </button>
                  ))}
                  <button
                    onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed dark:border-slate-700 dark:text-white disabled:hover:bg-transparent"
                  >
                    Next
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
            <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-white">Create Portfolio</h2>
            <input
              type="text"
              value={newPortfolioName}
              onChange={(e) => setNewPortfolioName(e.target.value)}
              placeholder="Portfolio name"
              className="mb-4 w-full rounded-lg border border-slate-300 px-4 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowAddModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:text-white"
              >
                Cancel
              </button>
              <button
                onClick={createPortfolio}
                disabled={!newPortfolioName.trim()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddPositionModal && selectedPortfolio && (
        <AddPositionModal
          portfolioId={selectedPortfolio.id}
          onClose={() => setShowAddPositionModal(false)}
          onAdded={() => {
            setShowAddPositionModal(false);
            fetchPortfolioDetails(selectedPortfolio.id);
          }}
        />
      )}

      {showSyncSettings && selectedPortfolio && (
        <PortfolioSyncSettings
          portfolioId={selectedPortfolio.id}
          portfolioName={selectedPortfolio.name}
          onClose={() => {
            setShowSyncSettings(false);
            fetchPortfolioDetails(selectedPortfolio.id);
            fetchSummary(selectedPortfolio.id);
            fetchSyncStatus(selectedPortfolio.id);
          }}
        />
      )}

      {showDeletePortfolioModal && selectedPortfolio && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
            <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-white">Delete Portfolio</h2>
            <p className="mb-6 text-slate-600 dark:text-slate-400">
              Are you sure you want to delete <span className="font-semibold text-slate-900 dark:text-white">{selectedPortfolio.name}</span>? This action cannot be undone and all positions will be permanently deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowDeletePortfolioModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:text-white"
              >
                Cancel
              </button>
              <button
                onClick={deletePortfolio}
                className="rounded-lg bg-red-600 px-4 py-2 text-white hover:bg-red-700"
              >
                Delete Portfolio
              </button>
            </div>
          </div>
        </div>
      )}

      {showBatchDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
            <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-white">Delete Positions</h2>
            <p className="mb-6 text-slate-600 dark:text-slate-400">
              Are you sure you want to delete <span className="font-semibold text-slate-900 dark:text-white">{selectedPositions.size} position{selectedPositions.size !== 1 ? "s" : ""}</span>? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowBatchDeleteConfirm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleBatchDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditPositionModal && positionToEdit && selectedPortfolio && (
        <EditPositionModal
          position={positionToEdit}
          portfolioId={selectedPortfolio.id}
          onClose={() => {
            setShowEditPositionModal(false);
            setPositionToEdit(null);
          }}
          onUpdated={() => {
            setShowEditPositionModal(false);
            setPositionToEdit(null);
            fetchPortfolioDetails(selectedPortfolio.id);
            fetchSummary(selectedPortfolio.id);
          }}
        />
      )}
    </main>
    </>
  );
}

function AddPositionModal({ portfolioId, onClose, onAdded }: {
  portfolioId: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [symbol, setSymbol] = useState("");
  const [quantity, setQuantity] = useState("");
  const [avgCost, setAvgCost] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const INSTRUMENT_API = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || "http://localhost:3010/api/v1";

  async function searchInstruments(query: string) {
    if (!query.trim()) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    setNotFound(false);

    try {
      const res = await fetch(`${INSTRUMENT_API}/instruments/search?q=${query}`);
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data.data || []);
      }
    } catch (error) {
      console.error("Search failed:", error);
    } finally {
      setSearching(false);
    }
  }

  async function addInstrumentAndSubmit(sumbol: string) {
    try {
      const res = await fetch(`${INSTRUMENT_API}/instruments/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbols: [symbol] }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.notFound.includes(symbol)) {
          setNotFound(true);
          return;
        }
      }
    } catch (error) {
      console.error("Failed to add instrument:", error);
    }

    await addPosition(symbol);
  }

  async function addPosition(instrumentSymbol: string) {
    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios/${portfolioId}/positions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        credentials: "include",
        body: JSON.stringify({
          symbol: instrumentSymbol || symbol,
          quantity: parseFloat(quantity),
          avgCost: parseFloat(avgCost),
          currency: "USD",
          assetType: "STOCK",
          source: "MANUAL",
        }),
      });

      if (res.ok) {
        onAdded();
      }
    } catch (error) {
      console.error("Failed to add position:", error);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
        <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-white">Add Position</h2>

        <div className="relative mb-4">
          <input
            type="text"
            value={symbol}
            onChange={(e) => {
              setSymbol(e.target.value);
              searchInstruments(e.target.value);
              setNotFound(false);
            }}
            placeholder="Symbol (e.g., AAPL, TSLA)"
            className="w-full rounded-lg border border-slate-300 px-4 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            autoFocus
          />
          
          {searchResults.length > 0 && (
            <div className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
              {searchResults.map((result) => (
                <button
                  key={result.id}
                  onClick={() => {
                    setSymbol(result.symbol);
                    setSearchResults([]);
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 dark:text-white"
                >
                  <div className="font-medium">{result.symbol}</div>
                  <div className="text-sm text-slate-500 dark:text-slate-400">{result.name}</div>
                </button>
              ))}
            </div>
          )}

          {notFound && (
            <div className="absolute z-10 mt-1 rounded-lg border border-blue-200 bg-blue-50 p-3 shadow-lg dark:border-blue-900 dark:bg-blue-950">
              <p className="text-sm text-blue-900 dark:text-blue-200">
                Symbol "{symbol}" not found. 
                <button
                  onClick={() => addInstrumentAndSubmit(symbol)}
                  className="ml-2 underline font-medium"
                >
                  Add to instruments?
                </button>
              </p>
            </div>
          )}
        </div>

        <input
          type="number"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          placeholder="Quantity"
          className="mb-4 w-full rounded-lg border border-slate-300 px-4 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <input
          type="number"
          value={avgCost}
          onChange={(e) => setAvgCost(e.target.value)}
          placeholder="Average Cost"
          className="mb-4 w-full rounded-lg border border-slate-300 px-4 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:text-white"
          >
            Cancel
          </button>
          <button
            onClick={() => addPosition(symbol)}
            disabled={!symbol || !quantity || !avgCost}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Add Position
          </button>
        </div>
      </div>
    </div>
  );
}

function EditPositionModal({ position, portfolioId, onClose, onUpdated }: {
  position: Position;
  portfolioId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [quantity, setQuantity] = useState(position.quantity.toString());
  const [avgCost, setAvgCost] = useState(position.avgCost.toString());
  const [saving, setSaving] = useState(false);

  async function handleUpdate() {
    setSaving(true);
    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios/${portfolioId}/positions/${position.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        credentials: "include",
        body: JSON.stringify({
          quantity: parseFloat(quantity),
          avgCost: parseFloat(avgCost),
        }),
      });

      if (res.ok) {
        onUpdated();
      }
    } catch (error) {
      console.error("Failed to update position:", error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
        <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-white">Edit Position</h2>

        <div className="mb-4">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
            Symbol
          </label>
          <input
            type="text"
            value={position.symbol}
            disabled
            className="w-full rounded-lg border border-slate-300 px-4 py-2 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
          />
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
            Quantity
          </label>
          <input
            type="number"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="Quantity"
            step="any"
            className="w-full rounded-lg border border-slate-300 px-4 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
            Average Cost (USD)
          </label>
          <input
            type="number"
            value={avgCost}
            onChange={(e) => setAvgCost(e.target.value)}
            placeholder="Average Cost"
            step="any"
            className="w-full rounded-lg border border-slate-300 px-4 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {position.source === "BROKER_SYNC" && (
              <span>⚠️ This position was synced from {position.source === "BROKER_SYNC" ? "Binance" : "broker"} which doesn't provide average cost. You can manually update it here for accurate P&L calculation.</span>
            )}
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:text-white"
          >
            Cancel
          </button>
          <button
            onClick={handleUpdate}
            disabled={!quantity || !avgCost || saving}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Update Position"}
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import { Header } from "@/components/Header";
import { getAccessToken } from "@/lib/api/auth";
import { PortfolioSyncSettings } from "@/components/PortfolioSyncSettings";
import { MultiPortfolioSelect } from "@/components/MultiPortfolioSelect";
import { CurrencySelector } from "@/components/CurrencySelector";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { Settings, Filter, ChevronDown, Check, ChevronUp, Wallet, Trash2, Edit2, MoreVertical, CheckCircle, XCircle } from "lucide-react";

// Currency symbols mapping
const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  USDT: '₮',
  HKD: 'HK$',
  CNY: '¥',
  EUR: '€',
  JPY: '¥',
  SGD: 'S$',
  GBP: '£',
  AUD: 'A$',
  CAD: 'C$',
  CHF: 'Fr',
};

function getCurrencySymbol(code: string): string {
  return CURRENCY_SYMBOLS[code] || code;
}

// Generate a short form of portfolio name (max 8 chars)
function getPortfolioShortName(name: string): string {
  if (name.length <= 8) return name;

  // Try to extract meaningful abbreviations
  const words = name.split(/\s+/);
  if (words.length >= 2) {
    // Take first letter of each word, skipping symbols, max 4 words
    const letters: string[] = [];
    for (const word of words) {
      if (letters.length >= 4) break;
      // Find first alphabetic character
      const firstLetter = word.split('').find(char => /[a-zA-Z]/.test(char));
      if (firstLetter) {
        letters.push(firstLetter.toUpperCase());
      }
    }
    const acronym = letters.join('');
    if (acronym.length >= 2) return acronym;
  }

  // Truncate with ellipsis, avoiding cutting in the middle of a word
  if (name.length > 8) {
    // Try to find a good break point
    const truncated = name.substring(0, 7);
    const lastSpace = truncated.lastIndexOf(' ');
    if (lastSpace > 3) {
      return name.substring(0, lastSpace) + '..';
    }
    return truncated + '..';
  }

  return name.substring(0, 6) + '..';
}

// Generate consistent color based on portfolio ID
function getPortfolioColor(portfolioId: string): { bg: string; text: string; darkBg: string; darkText: string } {
  const colors = [
    { bg: 'bg-blue-100', text: 'text-blue-700', darkBg: 'dark:bg-blue-900/30', darkText: 'dark:text-blue-300' },
    { bg: 'bg-green-100', text: 'text-green-700', darkBg: 'dark:bg-green-900/30', darkText: 'dark:text-green-300' },
    { bg: 'bg-purple-100', text: 'text-purple-700', darkBg: 'dark:bg-purple-900/30', darkText: 'dark:text-purple-300' },
    { bg: 'bg-orange-100', text: 'text-orange-700', darkBg: 'dark:bg-orange-900/30', darkText: 'dark:text-orange-300' },
    { bg: 'bg-pink-100', text: 'text-pink-700', darkBg: 'dark:bg-pink-900/30', darkText: 'dark:text-pink-300' },
    { bg: 'bg-teal-100', text: 'text-teal-700', darkBg: 'dark:bg-teal-900/30', darkText: 'dark:text-teal-300' },
    { bg: 'bg-indigo-100', text: 'text-indigo-700', darkBg: 'dark:bg-indigo-900/30', darkText: 'dark:text-indigo-300' },
    { bg: 'bg-rose-100', text: 'text-rose-700', darkBg: 'dark:bg-rose-900/30', darkText: 'dark:text-rose-300' },
    { bg: 'bg-cyan-100', text: 'text-cyan-700', darkBg: 'dark:bg-cyan-900/30', darkText: 'dark:text-cyan-300' },
    { bg: 'bg-amber-100', text: 'text-amber-700', darkBg: 'dark:bg-amber-900/30', darkText: 'dark:text-amber-300' },
  ];

  // Generate a hash from the portfolio ID
  let hash = 0;
  for (let i = 0; i < portfolioId.length; i++) {
    hash = ((hash << 5) - hash) + portfolioId.charCodeAt(i);
    hash = hash & hash; // Convert to 32bit integer
  }

  // Use absolute value and modulo to get color index
  const colorIndex = Math.abs(hash) % colors.length;
  return colors[colorIndex];
}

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
  name?: string;
  quantity: number;
  avgCost: number;
  currentPrice?: number;
  marketValue?: number;
  unrealizedPnl?: number;
  currency: string;
  source: "MANUAL" | "BROKER_SYNC" | "IMPORT";
  lastSyncedAt?: string;
  // Today's P&L fields from API
  todayPnl?: number;
  todayPnlPercent?: number;
  previousClosePrice?: number;
  // Multi-portfolio fields
  portfolioName?: string;
  portfolioId?: string;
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
  todayPnl?: number;
  todayPnlPercent?: number;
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

type SortField = "symbol" | "marketValue" | "currentPrice" | "holdingsPct" | "todayPnl" | "unrealizedPnl" | "portfolioName";
type SortOrder = "asc" | "desc";

const PORTFOLIO_API = process.env.NEXT_PUBLIC_PORTFOLIO_API_URL || "http://localhost:3007/api";
const MARKET_DATA_API = process.env.NEXT_PUBLIC_MARKET_DATA_API_URL || "http://localhost:3002/api";

const ITEMS_PER_PAGE = 100;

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
  const hasInitialized = useRef(false);
  const ratesLoadedRef = useRef(false);
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  // Multi-portfolio selection state
  const [selectedPortfolioIds, setSelectedPortfolioIds] = useState<string[]>([]);
  const [selectedPortfolios, setSelectedPortfolios] = useState<PortfolioWithPositions[]>([]);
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
  const [syncFeedback, setSyncFeedback] = useState<'idle' | 'success' | 'error'>('idle');
  const [syncMessage, setSyncMessage] = useState<string>('');
  const [quotes, setQuotes] = useState<Map<string, Quote>>(new Map());

  // Exchange rates for currency conversion
  const { convert, selectedCurrency, setSelectedCurrency, lastSync, isLoading: ratesLoading } = useExchangeRates();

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

  // Load saved preferences for portfolio (use first selected portfolio for single-portfolio mode preferences)
  useEffect(() => {
    if (selectedPortfolioIds.length > 0) {
      const firstPortfolioId = selectedPortfolioIds[0];
      const savedFilter = localStorage.getItem(`portfolio-filter-${firstPortfolioId}`);
      setHideSmallAssets(savedFilter === 'true');

      const savedWalletCollapsed = localStorage.getItem(`wallet-collapsed-${firstPortfolioId}`);
      setWalletCollapsed(savedWalletCollapsed === 'true');
    }
  }, [selectedPortfolioIds]);

  // Save filter preference when changed
  useEffect(() => {
    if (selectedPortfolioIds.length > 0) {
      const firstPortfolioId = selectedPortfolioIds[0];
      localStorage.setItem(`portfolio-filter-${firstPortfolioId}`, String(hideSmallAssets));
    }
  }, [hideSmallAssets, selectedPortfolioIds]);

  // Save wallet collapsed preference when changed
  useEffect(() => {
    if (selectedPortfolioIds.length > 0) {
      const firstPortfolioId = selectedPortfolioIds[0];
      localStorage.setItem(`wallet-collapsed-${firstPortfolioId}`, String(walletCollapsed));
    }
  }, [walletCollapsed, selectedPortfolioIds]);

  // Load selected currency from localStorage on mount
  useEffect(() => {
    const savedCurrency = localStorage.getItem('selected-currency');
    if (savedCurrency && selectedCurrency !== savedCurrency) {
      setSelectedCurrency(savedCurrency);
    }
  }, []);

  // Save selected currency to localStorage when changed
  useEffect(() => {
    localStorage.setItem('selected-currency', selectedCurrency);
  }, [selectedCurrency]);

  // Load sorting preference from localStorage on mount
  const sortLoadedRef = useRef(false);

  useEffect(() => {
    if (sortLoadedRef.current) return;
    sortLoadedRef.current = true;

    const savedSortField = localStorage.getItem('portfolio-sort-field') as SortField;
    const savedSortOrder = localStorage.getItem('portfolio-sort-order') as SortOrder;

    if (savedSortField && savedSortOrder) {
      setSortField(savedSortField);
      setSortOrder(savedSortOrder);
    }
  }, []);

  // Save sorting preference to localStorage when changed (but not on initial load)
  useEffect(() => {
    if (!sortLoadedRef.current) return; // Don't save until after we've loaded

    localStorage.setItem('portfolio-sort-field', sortField);
    localStorage.setItem('portfolio-sort-order', sortOrder);
  }, [sortField, sortOrder]);

  // Save selected portfolio IDs to localStorage when changed (backup for direct changes)
  useEffect(() => {
    // Only save if we have actual selections (don't clear on initial load)
    if (selectedPortfolioIds.length > 0) {
      localStorage.setItem('selected-portfolio-ids', JSON.stringify(selectedPortfolioIds));
    }
    // Don't remove localStorage when empty - that happens only in fetchSelectedPortfolios when explicitly clearing
  }, [selectedPortfolioIds]);

  useEffect(() => {
    // Prevent double initialization in React StrictMode
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    fetchPortfolios();
  }, []);

  useEffect(() => {
    if (selectedPortfolios.length > 0) {
      // For multi-portfolio, we don't need separate fetchSummary/fetchSyncStatus
      // as they're already calculated in fetchSelectedPortfolios
      const allSymbols = [...new Set(selectedPortfolios.flatMap(p => p.positions.map(pos => pos.symbol)))];
      fetchQuotes(allSymbols);
    }
  }, [selectedPortfolios]);

  // Reset pagination when portfolio selection or filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedPortfolioIds, hideSmallAssets]);

  // Auto-sort by portfolio when multiple portfolios selected (only on initial load, not when user has saved preference)
  useEffect(() => {
    // Check if user has a saved sorting preference
    const hasSavedSortPreference = localStorage.getItem('portfolio-sort-field') !== null;

    // Only auto-sort if user doesn't have a saved preference
    if (!hasSavedSortPreference) {
      if (selectedPortfolioIds.length > 1 && sortField !== "portfolioName") {
        setSortField("portfolioName");
        setSortOrder("asc");
      } else if (selectedPortfolioIds.length === 1 && sortField === "portfolioName") {
        setSortField("symbol");
        setSortOrder("asc");
      }
    }
  }, [selectedPortfolioIds.length]); // Only trigger on count change

  // Update quotes every 30 seconds
  useEffect(() => {
    if (selectedPortfolios.length === 0) return;
    const interval = setInterval(() => {
      const allSymbols = [...new Set(selectedPortfolios.flatMap(p => p.positions.map(pos => pos.symbol)))];
      fetchQuotes(allSymbols);
    }, 30000);
    return () => clearInterval(interval);
  }, [selectedPortfolios]);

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

  // Recalculate summary when currency changes
  useEffect(() => {
    if (selectedPortfolios.length > 0) {
      calculateSummary(selectedPortfolios);
    }
  }, [selectedCurrency]);

  // Recalculate summary when exchange rates finish loading (for initial load)
  useEffect(() => {
    // Reset the ref when rates start loading
    if (ratesLoading) {
      ratesLoadedRef.current = false;
    }
    // Only recalculate when rates transition from loading to loaded
    if (!ratesLoading && !ratesLoadedRef.current && selectedPortfolios.length > 0) {
      ratesLoadedRef.current = true;
      calculateSummary(selectedPortfolios);
    }
  }, [ratesLoading, selectedPortfolios]);

  // Calculate aggregated summary across selected portfolios
  function calculateSummary(portfolios: PortfolioWithPositions[]) {
    if (portfolios.length === 0) {
      setSummary(null);
      return;
    }

    let totalValue = 0;
    let totalPnL = 0;
    let totalPnLPercent = 0;
    let positionCount = 0;
    let totalTodayPnl = 0;
    let totalInvestedValue = 0; // Total invested value for today's P&L calculation

    portfolios.forEach((portfolio) => {
      portfolio.positions.forEach((position) => {
        const marketValue = position.marketValue || 0;
        const pnl = position.unrealizedPnl || 0;
        const todayPnl = position.todayPnl || 0;
        const currency = position.currency || 'USD';

        // Convert to selected currency
        const convertedValue = convert(marketValue, currency);
        const convertedPnL = convert(pnl, currency);
        const convertedTodayPnl = convert(todayPnl, currency);

        totalValue += convertedValue;
        totalPnL += convertedPnL;
        totalTodayPnl += convertedTodayPnl;

        // Calculate invested value (marketValue - unrealizedPnL)
        const investedValue = marketValue - pnl;
        totalInvestedValue += convert(investedValue, currency);

        positionCount++;
      });
    });

    // Calculate overall P&L percentage
    totalPnLPercent = totalValue > 0 ? (totalPnL / (totalValue - totalPnL)) * 100 : 0;

    // Calculate today's P&L percentage based on invested value
    const todayPnlPercent = totalInvestedValue > 0 ? (totalTodayPnl / totalInvestedValue) * 100 : 0;

    setSummary({
      totalValue,
      totalPnL,
      totalPnLPercent,
      positionCount,
      todayPnl: totalTodayPnl,
      todayPnlPercent,
    });
  }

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

        // Check if there are saved portfolio IDs in localStorage
        const savedPortfolioIds = localStorage.getItem('selected-portfolio-ids');

        let idsToFetch: string[] = [];

        if (savedPortfolioIds) {
          try {
            const savedIds = JSON.parse(savedPortfolioIds);

            if (Array.isArray(savedIds) && savedIds.length > 0) {
              // Validate that the saved IDs still exist
              const validIds = savedIds.filter((id: string) => data.some((p: Portfolio) => p.id === id));

              if (validIds.length > 0) {
                idsToFetch = validIds;
              }
            }
          } catch (e) {
            console.error('Failed to parse saved portfolio IDs:', e);
          }
        }

        // If no valid saved IDs, auto-select default portfolio
        if (idsToFetch.length === 0 && data.length > 0) {
          const defaultPortfolio = data.find((p: Portfolio) => p.isDefault) || data[0];
          idsToFetch = [defaultPortfolio.id];
        }

        // Fetch the portfolios
        if (idsToFetch.length > 0) {
          await fetchSelectedPortfolios(idsToFetch);
        }
      }
    } catch (error) {
      console.error("Failed to fetch portfolios:", error);
    } finally {
      setLoading(false);
    }
  }

  // Fetch multiple portfolios using bulk endpoint
  async function fetchSelectedPortfolios(ids: string[]) {
    if (ids.length === 0) {
      setSelectedPortfolios([]);
      setSelectedPortfolioIds([]);
      setSummary(null);
      setSyncStatus(null);
      localStorage.removeItem('selected-portfolio-ids');
      return;
    }

    try {
      const token = getAccessToken();
      if (!token) return;

      setLoading(true);
      const res = await fetch(`${PORTFOLIO_API}/portfolios/bulk?ids=${ids.join(",")}`, {
        credentials: "include",
        headers: {
          "Authorization": `Bearer ${token}`,
        },
      });

      if (res.ok) {
        const data = await res.json();
        setSelectedPortfolios(data);
        setSelectedPortfolioIds(ids);

        // Save to localStorage immediately
        localStorage.setItem('selected-portfolio-ids', JSON.stringify(ids));

        // Calculate summary immediately (without waiting for quotes)
        calculateSummary(data);

        // Set loading to false early so UI shows faster
        setLoading(false);

        // Fetch quotes in background (non-blocking)
        const allSymbols = [...new Set(data.flatMap((p: PortfolioWithPositions) => p.positions.map((pos) => pos.symbol)))] as string[];

        if (allSymbols.length > 0) {
          // Don't await - fetch in background
          fetchQuotes(allSymbols).catch(err => {
            console.error('Failed to fetch quotes:', err);
          });
        }
      }
    } catch (error) {
      console.error("Failed to fetch portfolio details:", error);
    } finally {
      setLoading(false);
    }
  }

  // Legacy function for single portfolio (kept for backwards compatibility)
  async function fetchPortfolioDetails(portfolioId: string) {
    await fetchSelectedPortfolios([portfolioId]);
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

    // Filter out symbols we already have recent quotes for (cache for 30 seconds)
    const now = Date.now();
    const staleSymbols = symbols.filter(symbol => {
      const existingQuote = quotes.get(symbol);
      if (!existingQuote) return true;
      // Quote is stale if older than 30 seconds
      const quoteAge = now - new Date(existingQuote.timestamp).getTime();
      return quoteAge > 30000;
    });

    if (staleSymbols.length === 0) {
      return;
    }

    try {
      const res = await fetch(`${MARKET_DATA_API}/market-data/quotes?symbols=${staleSymbols.join(",")}`);
      if (res.ok) {
        const data = await res.json();
        // Update quotes map with new data
        setQuotes(prev => {
          const newMap = new Map(prev);
          data.forEach((quote: Quote) => {
            newMap.set(quote.symbol, quote);
          });
          return newMap;
        });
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
    // Support syncing multiple portfolios
    if (selectedPortfolioIds.length === 0) {
      setSyncFeedback('error');
      setSyncMessage('Please select at least one portfolio to sync');
      setTimeout(() => setSyncFeedback('idle'), 3000);
      return;
    }

    setSyncing(true);
    setSyncFeedback('idle');
    try {
      const token = getAccessToken();
      if (!token) {
        setSyncFeedback('error');
        setSyncMessage('Please log in to sync portfolios');
        setTimeout(() => setSyncFeedback('idle'), 3000);
        setSyncing(false);
        return;
      }

      // Sync all selected portfolios in parallel
      const syncPromises = selectedPortfolioIds.map(async (portfolioId) => {
        try {
          const res = await fetch(`${PORTFOLIO_API}/portfolios/${portfolioId}/sync`, {
            method: "POST",
            credentials: "include",
            headers: {
              "Authorization": `Bearer ${token}`,
            },
          });

          if (res.ok) {
            return { portfolioId, success: true };
          } else {
            const error = await res.json();
            return { portfolioId, success: false, error: error.message || 'Unknown error' };
          }
        } catch (error) {
          return { portfolioId, success: false, error: 'Network error' };
        }
      });

      const results = await Promise.all(syncPromises);

      // Count successes and failures
      const successCount = results.filter(r => r.success).length;
      const failureCount = results.filter(r => !r.success).length;

      // Refresh all portfolios
      await fetchSelectedPortfolios(selectedPortfolioIds);

      // Show result message
      if (failureCount === 0) {
        setSyncFeedback('success');
        setSyncMessage(`${successCount} portfolio${successCount > 1 ? 's' : ''} synced`);
      } else if (successCount === 0) {
        setSyncFeedback('error');
        setSyncMessage(`Failed to sync ${failureCount} portfolio${failureCount > 1 ? 's' : ''}`);
      } else {
        setSyncFeedback('error');
        setSyncMessage(`${successCount} synced, ${failureCount} failed`);
      }

      // Reset status after 3 seconds
      setTimeout(() => setSyncFeedback('idle'), 3000);
    } catch (error) {
      console.error("Failed to sync portfolios:", error);
      setSyncFeedback('error');
      setSyncMessage('Failed to sync portfolios');
      setTimeout(() => setSyncFeedback('idle'), 3000);
    } finally {
      setSyncing(false);
    }
  }

  async function deletePortfolio() {
    // Only allow delete for single portfolio selection
    if (selectedPortfolioIds.length !== 1) return;

    const portfolioId = selectedPortfolioIds[0];
    const portfolio = selectedPortfolios[0];

    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }

      const res = await fetch(`${PORTFOLIO_API}/portfolios/${portfolioId}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`,
        },
        credentials: "include",
      });

      if (res.ok) {
        setShowDeletePortfolioModal(false);
        setSelectedPortfolioIds([]);
        setSelectedPortfolios([]);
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
    if (selectedPortfolioIds.length === 0) return false;

    const portfolioId = selectedPortfolioIds[0]; // Use first selected portfolio

    try {
      const token = getAccessToken();
      if (!token) return;
      const res = await fetch(`${PORTFOLIO_API}/portfolios/${portfolioId}/positions/${positionId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        credentials: "include",
        body: JSON.stringify(updates),
      });

      if (res.ok) {
        await fetchSelectedPortfolios(selectedPortfolioIds);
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
    const allPositions = getAllPositions;
    if (allPositions.length === 0) return;
    const filteredPositions = getPaginatedPositions(getSortedPositions(getFilteredPositions(allPositions)));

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
    const allPositions = getAllPositions;
    if (allPositions.length === 0) return false;
    const filteredPositions = getPaginatedPositions(getSortedPositions(getFilteredPositions(allPositions)));
    if (filteredPositions.length === 0) return false;
    return filteredPositions.every(p => selectedPositions.has(p.id));
  };

  const isSomeSelected = () => {
    const allPositions = getAllPositions;
    if (allPositions.length === 0) return false;
    const filteredPositions = getPaginatedPositions(getSortedPositions(getFilteredPositions(allPositions)));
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
        await fetchSelectedPortfolios(selectedPortfolioIds);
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

  // Flatten positions from all selected portfolios and add portfolio name
  // Memoize to avoid repeated calculations (called 17x per render!)
  const getAllPositions = useMemo((): Position[] => {
    const allPositions: Position[] = [];

    selectedPortfolios.forEach((portfolio) => {
      portfolio.positions.forEach((position) => {
        allPositions.push({
          ...position,
          portfolioName: portfolio.name,
          portfolioId: portfolio.id,
        });
      });
    });

    return allPositions;
  }, [selectedPortfolios]);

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
        case "portfolioName":
          aValue = (a.portfolioName || '').toLowerCase();
          bValue = (b.portfolioName || '').toLowerCase();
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
          // Convert both values to selected currency before comparing
          const aCurrency = a.currency || 'USD';
          const bCurrency = b.currency || 'USD';
          aValue = convert(a.unrealizedPnl ?? 0, aCurrency);
          bValue = convert(b.unrealizedPnl ?? 0, bCurrency);
          break;
        case "holdingsPct":
          aValue = ((a.marketValue ?? 0) / (summary?.totalValue ?? 1)) * 100;
          bValue = ((b.marketValue ?? 0) / (summary?.totalValue ?? 1)) * 100;
          break;
        case "todayPnl":
          // Convert today's PnL to selected currency before comparing
          const aTodayCurrency = a.currency || 'USD';
          const bTodayCurrency = b.currency || 'USD';
          aValue = convert(a.todayPnl ?? 0, aTodayCurrency);
          bValue = convert(b.todayPnl ?? 0, bTodayCurrency);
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
          <MultiPortfolioSelect
            portfolios={portfolios}
            selectedIds={selectedPortfolioIds}
            onSelectionChange={(ids) => fetchSelectedPortfolios(ids)}
          />
          <CurrencySelector
            selectedCurrency={selectedCurrency}
            onCurrencyChange={setSelectedCurrency}
            lastSync={lastSync}
          />
          {selectedPortfolioIds.length === 1 && (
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
            disabled={syncing || selectedPortfolioIds.length === 0}
            className={`flex items-center gap-2 rounded-lg border px-4 py-2 transition-all ${
              syncFeedback === 'success'
                ? 'border-green-500 bg-green-50 text-green-700 dark:border-green-600 dark:bg-green-900/20 dark:text-green-400'
                : syncFeedback === 'error'
                ? 'border-red-500 bg-red-50 text-red-700 dark:border-red-600 dark:bg-red-900/20 dark:text-red-400'
                : 'border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
            title={selectedPortfolioIds.length === 0
              ? "Select a portfolio to sync"
              : syncFeedback === 'success'
              ? syncMessage
              : syncFeedback === 'error'
              ? syncMessage
              : `Sync ${selectedPortfolioIds.length} portfolio${selectedPortfolioIds.length > 1 ? 's' : ''} with broker`}
          >
            {syncing ? (
              <>
                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                Syncing...
              </>
            ) : syncFeedback === 'success' ? (
              <>
                <CheckCircle className="w-4 h-4" />
                {syncMessage || 'Synced!'}
              </>
            ) : syncFeedback === 'error' ? (
              <>
                <XCircle className="w-4 h-4" />
                {syncMessage || 'Failed'}
              </>
            ) : (
              <>
                Sync
                {selectedPortfolioIds.length > 1 && (
                  <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">
                    {selectedPortfolioIds.length}
                  </span>
                )}
              </>
            )}
          </button>
          {selectedPortfolioIds.length === 1 && (
            <button
              onClick={() => setShowSyncSettings(true)}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              title="Sync Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
          {selectedPortfolioIds.length === 1 && (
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
                      const hiddenCount = getAllPositions.filter(p => {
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

      {summary && selectedPortfolioIds.length > 0 && (
        <div className="mb-8 grid gap-4 md:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-400">Total Value ({selectedCurrency})</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              {getCurrencySymbol(selectedCurrency)}{summary.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-400">Total P&L ({selectedCurrency})</p>
            <p className={"text-2xl font-bold " + (summary.totalPnL >= 0 ? "text-green-600" : "text-red-600")}>
              {summary.totalPnL >= 0 ? "+" : ""}{getCurrencySymbol(selectedCurrency)}{summary.totalPnL.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className={"text-sm mt-1 " + (summary.totalPnLPercent >= 0 ? "text-green-600" : "text-red-600")}>
              {summary.totalPnLPercent >= 0 ? "+" : ""}{summary.totalPnLPercent.toFixed(2)}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-400">Daily P&L ({selectedCurrency})</p>
            <p className={"text-2xl font-bold " + ((summary.todayPnl || 0) >= 0 ? "text-green-600" : "text-red-600")}>
              {(summary.todayPnl || 0) >= 0 ? "+" : ""}{getCurrencySymbol(selectedCurrency)}{(summary.todayPnl || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            {summary.todayPnlPercent !== undefined && (
              <p className={"text-sm mt-1 " + (summary.todayPnlPercent >= 0 ? "text-green-600" : "text-red-600")}>
                {summary.todayPnlPercent >= 0 ? "+" : ""}{summary.todayPnlPercent.toFixed(2)}%
              </p>
            )}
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

      {selectedPortfolioIds.length === 1 && (
        <div className="mb-4 flex justify-end">
          <button
            onClick={() => setShowAddPositionModal(true)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
          >
            + Add Position
          </button>
        </div>
      )}

      {selectedPortfolioIds.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {selectedPortfolioIds.length === 1
                  ? `${selectedPortfolios[0].name} - ${getAllPositions.some(p => p.source === "BROKER_SYNC") ? "Synced" : "Manual"}`
                  : `${selectedPortfolioIds.length} Portfolios - ${getAllPositions.some(p => p.source === "BROKER_SYNC") ? "Synced" : "Manual"}`
                }
              </h2>
              {hideSmallAssets && (() => {
                const hiddenCount = getAllPositions.filter(p => {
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
              {getFilteredPositions(getAllPositions).length} position{getFilteredPositions(getAllPositions).length !== 1 ? "s" : ""}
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
                  {selectedPortfolioIds.length > 1 && (
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                      <button
                        onClick={() => handleSort("portfolioName")}
                        className="group flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300"
                      >
                        Portfolio
                        <SortIndicator field="portfolioName" currentField={sortField} order={sortOrder} />
                      </button>
                    </th>
                  )}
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
              <tbody key={`sort-${sortField}-${sortOrder}`} className="divide-y divide-slate-200 dark:divide-slate-800">
                {(() => {
                  const allPositions = getAllPositions;
                  const filteredPositions = getFilteredPositions(allPositions);
                  const sortedPositions = getSortedPositions(filteredPositions);
                  const paginatedPositions = getPaginatedPositions(sortedPositions);


                  const filteredTotalValue = filteredPositions.reduce((sum, p) => {
                    const quote = quotes.get(p.symbol);
                    const price = quote?.price || p.currentPrice;
                    const value = price ? p.quantity * price : (p.marketValue || 0);
                    const positionCurrency = p.currency || 'USD';
                    return sum + convert(value, positionCurrency);
                  }, 0);

                  return paginatedPositions.map((position) => {
                    const quote = quotes.get(position.symbol);
                    const currentPrice = quote?.price || position.currentPrice;
                    const marketValue = currentPrice ? position.quantity * currentPrice : position.marketValue;
                    const holdingsPct = filteredTotalValue > 0 ? ((marketValue || 0) / filteredTotalValue) * 100 : 0;

                    // Get position's currency and convert all values to selected currency
                    const positionCurrency = position.currency || 'USD';
                    const convertedMarketValue = convert(marketValue || 0, positionCurrency);
                    const convertedCurrentPrice = convert(currentPrice || 0, positionCurrency);
                    const convertedAvgCost = convert(position.avgCost, positionCurrency);
                    const convertedTodayPnl = convert(position.todayPnl || 0, positionCurrency);
                    const convertedUnrealizedPnl = convert(position.unrealizedPnl || 0, positionCurrency);

                    const todayPnlPercent = position.todayPnlPercent ?? 0;
                    const unrealizedPnlPercent = position.avgCost > 0
                      ? ((convertedUnrealizedPnl / (convertedAvgCost * position.quantity)) * 100)
                      : 0;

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
                      {selectedPortfolioIds.length > 1 && (
                        <td className="px-4 py-3">
                          {position.portfolioId && (
                            <span
                              className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${getPortfolioColor(position.portfolioId).bg} ${getPortfolioColor(position.portfolioId).text} ${getPortfolioColor(position.portfolioId).darkBg} ${getPortfolioColor(position.portfolioId).darkText}`}
                              title={position.portfolioName || 'Unknown'}
                            >
                              {getPortfolioShortName(position.portfolioName || 'Unknown')}
                            </span>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {position.name || position.symbol}
                          </span>
                          {position.name && (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {position.symbol}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-col items-end">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {convertedMarketValue > 0 ? getCurrencySymbol(selectedCurrency) + convertedMarketValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-"}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {position.quantity.toLocaleString()} shares
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-col items-end">
                          <span className="text-slate-900 dark:text-white">
                            {convertedCurrentPrice > 0 ? getCurrencySymbol(selectedCurrency) + convertedCurrentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-"}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Avg {getCurrencySymbol(selectedCurrency)}{convertedAvgCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                        {holdingsPct > 0 ? holdingsPct.toFixed(2) + "%" : "-"}
                      </td>
                      <td className={"px-4 py-3 text-right font-medium " + (convertedTodayPnl >= 0 ? "text-green-600" : "text-red-600")}>
                        <div className="flex flex-col items-end">
                          <span>{convertedTodayPnl >= 0 ? "+" : ""}{getCurrencySymbol(selectedCurrency)}{convertedTodayPnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          <span className="text-xs opacity-75">{todayPnlPercent >= 0 ? "+" : ""}{todayPnlPercent.toFixed(2)}%</span>
                        </div>
                      </td>
                      <td className={"px-4 py-3 text-right font-medium " + (convertedUnrealizedPnl >= 0 ? "text-green-600" : "text-red-600")}>
                        {convertedUnrealizedPnl !== 0 ? (
                          <div className="flex flex-col items-end">
                            <span>{convertedUnrealizedPnl >= 0 ? "+" : ""}{getCurrencySymbol(selectedCurrency)}{convertedUnrealizedPnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            {position.avgCost > 0 ? (
                              <span className="text-xs opacity-75">{unrealizedPnlPercent >= 0 ? "+" : ""}{unrealizedPnlPercent.toFixed(2)}%</span>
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
                {getFilteredPositions(getAllPositions).length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      {hideSmallAssets
                        ? `No positions with market value ≥ $1. ${getAllPositions.length > 0 ? 'Uncheck "Hide assets &lt; $1" to see all positions.' : ''}`
                        : 'No positions yet. Click "Add Position" to get started.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {getFilteredPositions(getAllPositions).length > ITEMS_PER_PAGE && (() => {
            const filteredPositions = getFilteredPositions(getAllPositions);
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

      {showAddPositionModal && selectedPortfolioIds.length === 1 && (
        <AddPositionModal
          portfolioId={selectedPortfolioIds[0]}
          onClose={() => setShowAddPositionModal(false)}
          onAdded={() => {
            setShowAddPositionModal(false);
            fetchSelectedPortfolios(selectedPortfolioIds);
          }}
        />
      )}

      {showSyncSettings && selectedPortfolioIds.length === 1 && (
        <PortfolioSyncSettings
          portfolioId={selectedPortfolioIds[0]}
          portfolioName={selectedPortfolios[0].name}
          onClose={() => {
            setShowSyncSettings(false);
            fetchSelectedPortfolios(selectedPortfolioIds);
            fetchSummary(selectedPortfolioIds[0]);
            fetchSyncStatus(selectedPortfolioIds[0]);
          }}
        />
      )}

      {showDeletePortfolioModal && selectedPortfolioIds.length === 1 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
            <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-white">Delete Portfolio</h2>
            <p className="mb-6 text-slate-600 dark:text-slate-400">
              Are you sure you want to delete <span className="font-semibold text-slate-900 dark:text-white">{selectedPortfolios[0].name}</span>? This action cannot be undone and all positions will be permanently deleted.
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

      {showEditPositionModal && positionToEdit && selectedPortfolioIds.length === 1 && (
        <EditPositionModal
          position={positionToEdit}
          portfolioId={selectedPortfolioIds[0]}
          onClose={() => {
            setShowEditPositionModal(false);
            setPositionToEdit(null);
          }}
          onUpdated={() => {
            setShowEditPositionModal(false);
            setPositionToEdit(null);
            fetchSelectedPortfolios(selectedPortfolioIds);
            fetchSummary(selectedPortfolioIds[0]);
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

  const INSTRUMENT_API = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || "http://localhost:3009/api/v1";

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
          {position.name && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {position.name}
            </p>
          )}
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

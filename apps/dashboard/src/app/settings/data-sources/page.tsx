"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Settings, Key, RefreshCw, CheckCircle, XCircle, Loader2, DollarSign, AlertCircle, Info } from "lucide-react";

// Toast Notification Component
interface Toast {
  id: string;
  type: "success" | "error" | "info" | "warning";
  title: string;
  message?: string;
  duration?: number;
}

function ToastNotification({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, toast.duration || 5000);
    return () => clearTimeout(timer);
  }, [toast.id, toast.duration, onClose]);

  const icons = {
    success: <CheckCircle className="h-5 w-5 text-green-500" />,
    error: <XCircle className="h-5 w-5 text-red-500" />,
    info: <Info className="h-5 w-5 text-blue-500" />,
    warning: <AlertCircle className="h-5 w-5 text-yellow-500" />,
  };

  const colors = {
    success: "border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20",
    error: "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20",
    info: "border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-900/20",
    warning: "border-yellow-200 bg-yellow-50 dark:border-yellow-800 dark:bg-yellow-900/20",
  };

  return (
    <div className={`fixed top-4 right-4 z-50 max-w-md rounded-lg border p-4 shadow-lg animate-in slide-in-from-right ${colors[toast.type]}`}>
      <div className="flex items-start gap-3">
        {icons[toast.type]}
        <div className="flex-1">
          <p className="font-semibold text-slate-900 dark:text-white">{toast.title}</p>
          {toast.message && (
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{toast.message}</p>
          )}
        </div>
        <button
          onClick={onClose}
          className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

// Confirmation Modal Component
interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  details?: string[];
  confirmText?: string;
  cancelText?: string;
  type?: "danger" | "info" | "warning";
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmModal({
  isOpen,
  title,
  message,
  details,
  confirmText = "Confirm",
  cancelText = "Cancel",
  type = "info",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!isOpen) return null;

  const typeStyles = {
    danger: {
      confirmBtn: "bg-red-600 hover:bg-red-700",
      icon: <AlertCircle className="h-6 w-6 text-red-500" />,
    },
    info: {
      confirmBtn: "bg-blue-600 hover:bg-blue-700",
      icon: <Info className="h-6 w-6 text-blue-500" />,
    },
    warning: {
      confirmBtn: "bg-yellow-600 hover:bg-yellow-700",
      icon: <AlertCircle className="h-6 w-6 text-yellow-500" />,
    },
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl dark:bg-slate-900">
        <div className="flex items-start gap-4 mb-4">
          {typeStyles[type].icon}
          <div className="flex-1">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{message}</p>
            {details && details.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                {details.map((detail, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <span className="text-slate-400">•</span>
                    <span>{detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white ${typeStyles[type].confirmBtn}`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

// Unified Data Sync Section Component
interface UnifiedDataSyncSectionProps {
  sectorStats: { total: number; withSector: number };
  fetchSectorStats: () => void;
  onFetchSectors: () => void;
  fetchingSectors: boolean;
  addToast: (toast: Omit<Toast, "id">) => void;
}

function UnifiedDataSyncSection({
  sectorStats,
  fetchSectorStats,
  onFetchSectors,
  fetchingSectors,
  addToast,
}: UnifiedDataSyncSectionProps) {
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{
    instruments: boolean;
    sectors: boolean;
    marketCaps: boolean;
  }>({
    instruments: false,
    sectors: false,
    marketCaps: false,
  });
  const [syncResults, setSyncResults] = useState<{
    instruments?: { created: number; updated: number };
    sectors?: { updated: number; total: number };
    marketCaps?: { updated: number; total: number };
  } | null>(null);
  const [showSyncConfirm, setShowSyncConfirm] = useState(false);

  const INSTRUMENT_API_URL = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || "http://localhost:3010/api/v1";
  const MARKET_DATA_API = process.env.NEXT_PUBLIC_MARKET_DATA_API_URL || 'http://localhost:3002/api/market-data';

  const handleSyncAll = async () => {
    setShowSyncConfirm(false);
    setSyncing(true);
    setSyncProgress({ instruments: false, sectors: false, marketCaps: false });
    setSyncResults(null);

    try {
      // Step 1: Sync Instruments (optional - only if needed)
      const providersResponse = await fetch(`${INSTRUMENT_API_URL}/data-source-providers`);
      const providers = await providersResponse.json();
      const providersWithKeys = providers.filter((p: any) => p.authConfig?.apiKey && p.isActive);

      if (providersWithKeys.length > 0) {
        setSyncProgress(prev => ({ ...prev, instruments: true }));
        const syncResponse = await fetch(`${INSTRUMENT_API_URL}/sync`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            providers: providersWithKeys.map((p: any) => p.name),
            mode: "full",
          }),
        });

        if (syncResponse.ok) {
          const syncResult = await syncResponse.json();
          setSyncResults(prev => ({
            ...prev,
            instruments: {
              created: syncResult.total.created,
              updated: syncResult.total.updated,
            },
          }));
        }
        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      // Step 2: Fetch Sector Data
      setSyncProgress(prev => ({ ...prev, sectors: true, instruments: false }));
      await onFetchSectors();
      await fetchSectorStats();

      // Step 3: Update Market Caps
      setSyncProgress(prev => ({ ...prev, marketCaps: true, sectors: false }));
      const marketCapResponse = await fetch(`${MARKET_DATA_API}/v1/market-caps/all`, {
        method: 'POST',
      });

      if (marketCapResponse.ok) {
        const marketCapResult = await marketCapResponse.json();
        setSyncResults(prev => ({
          ...prev,
          marketCaps: {
            updated: marketCapResult.updated,
            total: marketCapResult.total,
          },
        }));
      }

      setSyncProgress(prev => ({ ...prev, marketCaps: false }));

      addToast({
        type: "success",
        title: "All data synced successfully!",
        message: `${syncResults?.instruments?.updated || 0} instruments updated, sectors fetched, ${syncResults?.marketCaps?.updated || 0} market caps updated`,
      });
    } catch (error) {
      console.error('Sync failed:', error);
      addToast({
        type: "error",
        title: "Sync failed",
        message: "Please try again or check the service logs",
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <>
      <div className="mb-8 rounded-lg border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-6 dark:border-blue-800 dark:from-slate-800 dark:to-slate-900">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-1">
              🔄 Sync All Instrument Data
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              One-click sync for instruments, sectors, and market caps
            </p>
          </div>
          <button
            onClick={() => setShowSyncConfirm(true)}
            disabled={syncing}
            className="rounded-lg bg-blue-600 px-8 py-3 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 font-medium text-lg transition-transform hover:scale-105"
          >
            {syncing ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Syncing...
              </>
            ) : (
              <>
                <RefreshCw className="h-5 w-5" />
                Sync All Data
              </>
            )}
          </button>
        </div>

        {/* Progress Indicators */}
        {syncing && (
          <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className={`flex items-center gap-3 p-3 rounded-lg transition-all ${syncProgress.instruments ? 'bg-blue-100 dark:bg-blue-900/30' : 'bg-slate-100 dark:bg-slate-800'}`}>
              {syncProgress.instruments ? (
                <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
              ) : syncResults?.instruments ? (
                <CheckCircle className="h-5 w-5 text-green-600" />
              ) : (
                <Key className="h-5 w-5 text-slate-400" />
              )}
              <div className="text-sm">
                <p className="font-medium text-slate-900 dark:text-white">Sync Instruments</p>
                {syncResults?.instruments && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    +{syncResults.instruments.created} new, {syncResults.instruments.updated} updated
                  </p>
                )}
              </div>
            </div>

            <div className={`flex items-center gap-3 p-3 rounded-lg transition-all ${syncProgress.sectors ? 'bg-purple-100 dark:bg-purple-900/30' : 'bg-slate-100 dark:bg-slate-800'}`}>
              {syncProgress.sectors ? (
                <Loader2 className="h-5 w-5 animate-spin text-purple-600" />
              ) : syncResults?.sectors || sectorStats.withSector > 0 ? (
                <CheckCircle className="h-5 w-5 text-green-600" />
              ) : (
                <Settings className="h-5 w-5 text-slate-400" />
              )}
              <div className="text-sm">
                <p className="font-medium text-slate-900 dark:text-white">Fetch Sectors</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {sectorStats.withSector}/{sectorStats.total} have data
                </p>
              </div>
            </div>

            <div className={`flex items-center gap-3 p-3 rounded-lg transition-all ${syncProgress.marketCaps ? 'bg-green-100 dark:bg-green-900/30' : 'bg-slate-100 dark:bg-slate-800'}`}>
              {syncProgress.marketCaps ? (
                <Loader2 className="h-5 w-5 animate-spin text-green-600" />
              ) : syncResults?.marketCaps ? (
                <CheckCircle className="h-5 w-5 text-green-600" />
              ) : (
                <DollarSign className="h-5 w-5 text-slate-400" />
              )}
              <div className="text-sm">
                <p className="font-medium text-slate-900 dark:text-white">Update Market Caps</p>
                {syncResults?.marketCaps && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {syncResults.marketCaps.updated}/{syncResults.marketCaps.total} updated
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Data Status */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 mb-4">
          <div className="rounded-lg border border-blue-200 bg-white p-4 dark:border-blue-800 dark:bg-slate-900 transition-shadow hover:shadow-md">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600 dark:text-slate-400">Total Instruments</span>
              <Key className="h-4 w-4 text-blue-400" />
            </div>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">466</p>
            <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
              Stocks, crypto, ETFs
            </p>
          </div>

          <div className="rounded-lg border border-purple-200 bg-white p-4 dark:border-purple-800 dark:bg-slate-900 transition-shadow hover:shadow-md">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600 dark:text-slate-400">With Sector Data</span>
              <CheckCircle className="h-4 w-4 text-purple-400" />
            </div>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              {sectorStats.withSector} ({sectorStats.total > 0 ? Math.round((sectorStats.withSector / sectorStats.total) * 100) : 0}%)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
              {sectorStats.total - sectorStats.withSector} need sectors
            </p>
          </div>

          <div className="rounded-lg border border-green-200 bg-white p-4 dark:border-green-800 dark:bg-slate-900 transition-shadow hover:shadow-md">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600 dark:text-slate-400">Market Caps</span>
              <DollarSign className="h-4 w-4 text-green-400" />
            </div>
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              {syncResults?.marketCaps ? `${syncResults.marketCaps.updated} updated` : 'Ready'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
              From Polygon/Finnhub/Yahoo
            </p>
          </div>
        </div>

        {/* Info Box */}
        {!syncing && (
          <div className="rounded-lg bg-blue-100 dark:bg-blue-900/30 p-4 text-sm text-blue-800 dark:text-blue-200">
            <p className="font-medium mb-2">📋 What gets synced:</p>
            <ul className="space-y-1 text-xs">
              <li>• <strong>Instruments:</strong> New stocks, crypto pairs, ETFs from providers</li>
              <li>• <strong>Sectors:</strong> Industry classifications (Technology, Healthcare, etc.)</li>
              <li>• <strong>Market Caps:</strong> Company values for filtering by size</li>
            </ul>
            <p className="mt-2 text-xs">
              💡 <strong>Tip:</strong> Run this sync monthly to keep data current. Uses Polygon & Finnhub if API keys are configured.
            </p>
          </div>
        )}
      </div>

      {/* Sync Confirmation Modal */}
      <ConfirmModal
        isOpen={showSyncConfirm}
        type="info"
        title="🔄 Sync All Instrument Data"
        message="This will run the following operations in order:"
        details={[
          "1. Sync Instruments (newly listed assets)",
          "2. Fetch Sector Data (if API keys configured)",
          "3. Update Market Caps (uses Polygon/Finnhub)",
          "",
          `Estimated time: 2-5 minutes`,
          "You can leave this page - sync will continue in background.",
        ]}
        confirmText="Start Sync"
        onConfirm={handleSyncAll}
        onCancel={() => setShowSyncConfirm(false)}
      />
    </>
  );
}

interface DataProvider {
  id: string;
  name: string;
  displayName: string;
  type: string;
  authConfig: {
    apiKey?: string;
    apiSecret?: string;
    endpoint?: string;
  };
  isActive: boolean;
  rateLimitRpm?: number;
  metadata?: any;
  createdAt: Date;
  updatedAt: Date;
}

interface SyncStatus {
  provider: string;
  status: 'success' | 'failed' | 'syncing';
  created: number;
  updated: number;
  duration: number;
  lastSync?: Date;
}

const INSTRUMENT_API_URL = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || "http://localhost:3010/api/v1";

// Predefined provider templates
const PROVIDER_TEMPLATES = [
  {
    name: "polygon",
    displayName: "Polygon.io",
    type: "stocks",
    description: "US Stocks data (requires API key)"
  },
  {
    name: "finnhub",
    displayName: "Finnhub",
    type: "stocks",
    description: "Sector & industry data (60 calls/min)"
  },
  {
    name: "binance",
    displayName: "Binance",
    type: "crypto",
    description: "Crypto exchange (USDT pairs)"
  },
  {
    name: "yahoo_finance",
    displayName: "Yahoo Finance",
    type: "stocks",
    description: "Free stocks and ETFs data"
  },
  {
    name: "forex",
    displayName: "Exchange Rate API",
    type: "forex",
    description: "Major currency pairs"
  },
];

export default function DataSourcesPage() {
  const [providers, setProviders] = useState<DataProvider[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [editingProvider, setEditingProvider] = useState<DataProvider | null>(null);
  const [fetchingSectors, setFetchingSectors] = useState(false);
  const [sectorStats, setSectorStats] = useState({ total: 0, withSector: 0 });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [providerToDelete, setProviderToDelete] = useState<string | null>(null);
  const [showSectorConfirm, setShowSectorConfirm] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    displayName: "",
    type: "stocks",
    apiKey: "",
    isActive: true,
  });

  const addToast = (toast: Omit<Toast, "id">) => {
    const id = Math.random().toString(36).substr(2, 9);
    setToasts(prev => [...prev, { ...toast, id }]);
  };

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  useEffect(() => {
    fetchProviders();
    fetchSyncStatus();
    fetchSectorStats();
    initializeDefaults();
  }, []);

  const fetchSectorStats = async () => {
    try {
      const response = await fetch(`${INSTRUMENT_API_URL}/instruments/sector-stats`);
      if (response.ok) {
        const data = await response.json();
        setSectorStats(data);
      }
    } catch (error) {
      console.error("Failed to fetch sector stats:", error);
    }
  };

  const handleFetchSectors = async () => {
    // Check if any data provider with API key is configured
    const availableProviders = providers.filter(p => p.authConfig.apiKey && p.isActive);

    if (availableProviders.length === 0) {
      addToast({
        type: "warning",
        title: "No API keys configured",
        message: "Please configure at least one data provider first (Finnhub, FMP, or Polygon)",
        duration: 7000,
      });
      return;
    }

    setShowSectorConfirm(true);
  };

  const confirmFetchSectors = async () => {
    setShowSectorConfirm(false);
    setFetchingSectors(true);

    try {
      const response = await fetch(`${INSTRUMENT_API_URL}/instruments/fetch-sectors`, {
        method: "POST",
      });

      if (response.ok) {
        const result = await response.json();
        addToast({
          type: "success",
          title: "Sector data fetching started!",
          message: result.message,
          duration: 7000,
        });

        // Poll for updates every 10 seconds
        const pollInterval = setInterval(async () => {
          try {
            const statsResponse = await fetch(`${INSTRUMENT_API_URL}/instruments/sector-stats`);
            if (statsResponse.ok) {
              const stats = await statsResponse.json();
              setSectorStats(stats);

              // Stop polling if all instruments have sector data
              if (stats.withSector >= stats.total) {
                clearInterval(pollInterval);
                setFetchingSectors(false);
                addToast({
                  type: "success",
                  title: "Sector data fetching completed!",
                  message: `${stats.withSector} of ${stats.total} instruments now have sector data`,
                });
              }
            }
          } catch (error) {
            console.error("Failed to poll sector stats:", error);
          }
        }, 10000);

        // Stop polling after 60 minutes (conservative estimate)
        setTimeout(() => {
          clearInterval(pollInterval);
          setFetchingSectors(false);
        }, 60 * 60 * 1000);
      } else {
        const error = await response.json();
        addToast({
          type: "error",
          title: "Failed to start sector fetching",
          message: error.message || "Unknown error",
        });
        setFetchingSectors(false);
      }
    } catch (error: any) {
      addToast({
        type: "error",
        title: "Failed to start sector fetching",
        message: error.message,
      });
      setFetchingSectors(false);
    }
  };

  const initializeDefaults = async () => {
    try {
      await fetch(`${INSTRUMENT_API_URL}/data-source-providers/initialize`, {
        method: "POST",
      });
    } catch (error) {
      console.error("Failed to initialize defaults:", error);
    }
  };

  const fetchProviders = async () => {
    try {
      const response = await fetch(`${INSTRUMENT_API_URL}/data-source-providers`);
      if (response.ok) {
        const data = await response.json();
        setProviders(data);
      }
    } catch (error) {
      console.error("Failed to fetch providers:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchSyncStatus = async () => {
    try {
      const response = await fetch(`${INSTRUMENT_API_URL}/sync/status`);
      if (response.ok) {
        const data = await response.json();
        // Transform the response data
        setSyncStatus(data.results || []);
      }
    } catch (error) {
      console.error("Failed to fetch sync status:", error);
    }
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      const providerData = {
        name: formData.name,
        displayName: formData.displayName || formData.name,
        type: formData.type,
        apiKey: formData.apiKey,
        isActive: formData.isActive,
      };

      const url = editingProvider
        ? `${INSTRUMENT_API_URL}/data-source-providers/${editingProvider.id}`
        : `${INSTRUMENT_API_URL}/data-source-providers`;

      const method = editingProvider ? "PUT" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(providerData),
      });

      if (response.ok) {
        await fetchProviders();
        setShowAddModal(false);
        setEditingProvider(null);
        setFormData({ name: "", displayName: "", type: "stocks", apiKey: "", isActive: true });
        addToast({
          type: "success",
          title: editingProvider ? "Provider updated successfully!" : "Provider added successfully!",
        });
      } else {
        const error = await response.json();
        addToast({
          type: "error",
          title: "Failed to save provider",
          message: error.message || "Unknown error",
        });
      }
    } catch (error: any) {
      addToast({
        type: "error",
        title: "Failed to save provider",
        message: error.message,
      });
    }
  };

  const handleSync = async (providerId: string) => {
    setSyncing(providerId);

    try {
      const response = await fetch(`${INSTRUMENT_API_URL}/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providers: [providerId],
          mode: "full",
        }),
      });

      const result = await response.json();

      if (result.success) {
        addToast({
          type: "success",
          title: "Sync successful!",
          message: `Created: ${result.total.created} instruments, Updated: ${result.total.updated} instruments`,
        });
        fetchSyncStatus();
      } else {
        addToast({
          type: "error",
          title: "Sync failed",
          message: JSON.stringify(result.results),
        });
      }
    } catch (error: any) {
      addToast({
        type: "error",
        title: "Sync failed",
        message: error.message,
      });
    } finally {
      setSyncing(null);
    }
  };

  const confirmDelete = (providerId: string) => {
    setProviderToDelete(providerId);
    setShowDeleteConfirm(true);
  };

  const handleDelete = async () => {
    if (!providerToDelete) return;

    setShowDeleteConfirm(false);
    const idToDelete = providerToDelete;
    setProviderToDelete(null);

    try {
      const response = await fetch(`${INSTRUMENT_API_URL}/data-source-providers/${idToDelete}`, {
        method: "DELETE",
      });

      if (response.ok) {
        await fetchProviders();
        addToast({
          type: "success",
          title: "Provider deleted successfully!",
        });
      } else {
        addToast({
          type: "error",
          title: "Failed to delete provider",
        });
      }
    } catch (error: any) {
      addToast({
        type: "error",
        title: "Failed to delete provider",
        message: error.message,
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
        <Header />
        <main className="max-w-7xl mx-auto px-4 py-8">
          <div className="text-center">
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-600" />
            <p className="mt-2 text-slate-600 dark:text-slate-400">Loading...</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      {/* Toast Notifications */}
      {toasts.map(toast => (
        <ToastNotification key={toast.id} toast={toast} onClose={() => removeToast(toast.id)} />
      ))}

      <Header />
      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* Settings Navigation */}
        <div className="mb-6 flex items-center gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <Link
            href="/settings"
            className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            ← Settings
          </Link>
          <div className="flex gap-4">
            <Link
              href="/settings/brokers"
              className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Brokers
            </Link>
            <Link
              href="/settings/providers"
              className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              AI Providers
            </Link>
            <Link
              href="/settings/data-sources"
              className="text-sm font-medium text-blue-600 dark:text-blue-400"
            >
              Data Sources
            </Link>
          </div>
        </div>

        <div className="mb-6">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
            Data Sources & Instruments
          </h1>
          <p className="text-slate-600 dark:text-slate-400">
            Manage API keys for data providers and sync instrument data
          </p>
        </div>

        {/* Quick Stats */}
        <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600 dark:text-slate-400">Total Instruments</span>
              <Key className="h-4 w-4 text-slate-400" />
            </div>
            <p className="text-3xl font-bold text-slate-900 dark:text-white" id="total-instruments">
              466
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
              Click "Sync" to update
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600 dark:text-slate-400">Active Providers</span>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </div>
            <p className="text-3xl font-bold text-slate-900 dark:text-white">
              {providers.filter((p) => p.isActive).length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
              of {providers.length} configured
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600 dark:text-slate-400">Last Sync</span>
              <RefreshCw className="h-4 w-4 text-slate-400" />
            </div>
            <p className="text-3xl font-bold text-slate-900 dark:text-white">
              {syncStatus.length > 0
                ? new Date(syncStatus[0]?.lastSync || Date.now()).toLocaleDateString()
                : "Never"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
              {syncStatus.find((s) => s.status === "success")
                ? "Last sync successful"
                : "Sync pending"}
            </p>
          </div>
        </div>

        {/* Unified Data Sync Section */}
        <UnifiedDataSyncSection
          sectorStats={sectorStats}
          fetchSectorStats={fetchSectorStats}
          onFetchSectors={handleFetchSectors}
          fetchingSectors={fetchingSectors}
          addToast={addToast}
        />

        {/* Data Providers Section */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
              Data Providers
            </h2>
            <button
              onClick={() => setShowAddModal(true)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 flex items-center gap-2 transition-transform hover:scale-105"
            >
              <Key className="h-4 w-4" />
              Add Provider
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {providers.map((provider) => (
              <div
                key={provider.id}
                className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 transition-shadow hover:shadow-md"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {provider.displayName || provider.name}
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {provider.type.toUpperCase()}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-1 text-xs font-medium ${
                      provider.isActive
                        ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                        : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300"
                    }`}
                  >
                    {provider.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="mb-4 text-sm">
                  <div className="flex justify-between mb-2">
                    <span className="text-slate-600 dark:text-slate-400">API Key:</span>
                    <span className="text-slate-900 dark:text-white font-mono text-xs">
                      {provider.authConfig.apiKey
                        ? `••••${provider.authConfig.apiKey.slice(-4)}`
                        : "Not set"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Last Synced:</span>
                    <span className="text-slate-900 dark:text-white text-xs">
                      {syncStatus.find((s) => s.provider === provider.name)
                        ? new Date(syncStatus.find((s) => s.provider === provider.name)!.lastSync || Date.now()).toLocaleDateString()
                        : provider.authConfig.apiKey
                        ? "Never"
                        : "N/A"}
                    </span>
                  </div>
                </div>

                {/* Info Message */}
                {provider.authConfig.apiKey ? (
                  <div className="mb-4 rounded-lg bg-green-50 border border-green-200 p-3 dark:bg-green-900/20 dark:border-green-800">
                    <div className="flex items-start gap-2">
                      <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-xs font-medium text-green-800 dark:text-green-200">
                          Configured & Ready
                        </p>
                        <p className="text-xs text-green-700 dark:text-green-300 mt-1">
                          Use "Sync All Data" button above to sync all providers
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mb-4 rounded-lg bg-slate-50 border border-slate-200 p-3 dark:bg-slate-800 dark:border-slate-700">
                    <div className="flex items-start gap-2">
                      <Key className="h-5 w-5 text-slate-400 dark:text-slate-500 flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          No API key configured
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                          Click "Edit" to add your {provider.displayName} API key
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Actions - Only Edit and Delete */}
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setEditingProvider(provider);
                      setFormData({
                        name: provider.name,
                        displayName: provider.displayName,
                        type: provider.type,
                        apiKey: provider.authConfig.apiKey || "",
                        isActive: provider.isActive,
                      });
                      setShowAddModal(true);
                    }}
                    className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => confirmDelete(provider.id)}
                    className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-900 dark:text-red-200 dark:hover:bg-red-800 transition-colors"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Instructions */}
        <div className="rounded-lg border border-blue-200 bg-gradient-to-r from-blue-50 to-purple-50 p-6 dark:border-blue-800 dark:from-slate-800 dark:to-slate-900">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-3">
            Getting Started with Data Providers
          </h3>
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
            <div className="flex items-start gap-2">
              <span className="font-bold text-blue-600 dark:text-blue-400">1.</span>
              <div>
                <strong>Add API Keys</strong> - Click "Edit" on a provider (like Polygon.io) and add your API key. Keys are stored securely in the database.
              </div>
            </div>
            <div className="flex items-start gap-2">
              <span className="font-bold text-blue-600 dark:text-blue-400">2.</span>
              <div>
                <strong>Sync Instruments</strong> - After adding an API key, click "Sync Instruments" to fetch the list of available tradable assets (stocks, crypto pairs, etc.) from the provider.
              </div>
            </div>
            <div className="flex items-start gap-2">
              <span className="font-bold text-blue-600 dark:text-blue-400">3.</span>
              <div>
                <strong>Use in Analysis</strong> - Once synced, instruments from this provider will be available when you run investment analysis and screeners.
              </div>
            </div>
            <div className="mt-4 p-3 bg-white/50 dark:bg-slate-900/50 rounded-lg border border-blue-200 dark:border-blue-800">
              <p className="font-medium mb-1">💡 <strong>When to sync again?</strong></p>
              <p className="text-xs">
                Sync again to update the instrument list with newly listed stocks or to refresh metadata. Most users sync once after setup, then occasionally (monthly) to keep data current.
              </p>
            </div>
          </div>
        </div>

        {/* Add/Edit Modal */}
        {showAddModal && (
          <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50 p-4">
            <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
              <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-white">
                {editingProvider ? "Edit Provider" : "Add Data Provider"}
              </h2>

              <form onSubmit={handleSaveProvider} className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Provider
                  </label>
                  <select
                    value={formData.name}
                    onChange={(e) => {
                      const template = PROVIDER_TEMPLATES.find(t => t.name === e.target.value);
                      if (template) {
                        setFormData({
                          ...formData,
                          name: template.name,
                          displayName: template.displayName,
                          type: template.type,
                        });
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    required
                    disabled={!!editingProvider}
                  >
                    <option value="">Select a provider...</option>
                    {PROVIDER_TEMPLATES.map((template) => (
                      <option key={template.name} value={template.name}>
                        {template.displayName} ({template.name})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {PROVIDER_TEMPLATES.find(t => t.name === formData.name)?.description || "Choose from predefined providers"}
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={formData.displayName}
                    onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    required
                  />
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Friendly name (auto-filled, can be customized)
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Provider Type
                  </label>
                  <select
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    required
                    disabled={!!editingProvider}
                  >
                    <option value="stocks">Stocks</option>
                    <option value="crypto">Crypto</option>
                    <option value="forex">Forex</option>
                    <option value="etf">ETF</option>
                  </select>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Data type (auto-filled based on provider)
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    API Key
                  </label>
                  <input
                    type="password"
                    value={formData.apiKey}
                    onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
                    placeholder="Enter your API key"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {formData.name === "polygon" && (
                      <>
                        Get free key from{" "}
                        <a
                          href="https://polygon.io/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline"
                        >
                          polygon.io
                        </a>
                      </>
                    )}
                    {formData.name === "finnhub" && (
                      <>
                        Get free API key from{" "}
                        <a
                          href="https://finnhub.io/register"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline"
                        >
                          finnhub.io/register
                        </a>
                        {" "} (60 calls/min, use for sector data)
                      </>
                    )}
                    {formData.name === "binance" && (
                      <>Optional - Binance public API works without key</>
                    )}
                  </p>
                </div>

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="isActive" className="ml-2 text-sm text-slate-700 dark:text-slate-300">
                    Active
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddModal(false);
                      setEditingProvider(null);
                      setFormData({ name: "", displayName: "", type: "polygon", apiKey: "", isActive: true });
                    }}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
                  >
                    Save
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        <ConfirmModal
          isOpen={showDeleteConfirm}
          type="danger"
          title="Delete Provider"
          message="Are you sure you want to remove this provider?"
          confirmText="Delete"
          onConfirm={handleDelete}
          onCancel={() => {
            setShowDeleteConfirm(false);
            setProviderToDelete(null);
          }}
        />

        {/* Sector Fetch Confirmation Modal */}
        <ConfirmModal
          isOpen={showSectorConfirm}
          type="info"
          title="Fetch Sector Data"
          message="This will fetch sector data for all instruments using your configured providers."
          details={[
            `Providers with API keys: ${providers.filter(p => p.authConfig.apiKey && p.isActive).map(p => p.displayName).join(', ') || 'None'}`,
            `Instruments to update: ${sectorStats.total - sectorStats.withSector}`,
            `Estimated time: ${providers.some(p => p.name === 'finnhub' && p.authConfig.apiKey) ? '5-10' : '30-60'} minutes`,
            "",
            "You can leave this page - the process will continue in the background.",
          ]}
          confirmText="Start Fetch"
          onConfirm={confirmFetchSectors}
          onCancel={() => setShowSectorConfirm(false)}
        />
      </main>
    </div>
  );
}

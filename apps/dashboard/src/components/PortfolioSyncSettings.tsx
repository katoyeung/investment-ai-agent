'use client';

import { useState, useEffect } from 'react';
import { X, Loader2, RefreshCw, Settings as SettingsIcon, Plus } from 'lucide-react';
import { AddBrokerModal } from './AddBrokerModal';
import { getAccessToken } from '@/lib/auth/tokens';

const PORTFOLIO_API = (process.env.NEXT_PUBLIC_PORTFOLIO_API_URL as string) || 'http://localhost:3007/api';

interface BrokerCredential {
  id: string;
  broker: string;
  name?: string | null;
  isActive: boolean;
  isTestnet: boolean;
  maskedKey: string;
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
  walletOverview?: Array<{
    walletName: string;
    balance: number;
    activate: boolean;
  }> | null;
}

interface SyncResult {
  status: string;
  syncedAt: string;
  summary: {
    added: number;
    updated: number;
    closed: number;
    unchanged: number;
    errors: number;
  };
  errors?: Array<{ symbol: string; message: string }>;
}

interface PortfolioSyncSettingsProps {
  portfolioId: string;
  portfolioName: string;
  onClose: () => void;
}

export function PortfolioSyncSettings({
  portfolioId,
  portfolioName,
  onClose
}: PortfolioSyncSettingsProps) {
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [autoSync, setAutoSync] = useState(false);
  const [syncInterval, setSyncInterval] = useState(3600);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [availableCredentials, setAvailableCredentials] = useState<BrokerCredential[]>([]);
  const [selectedCredentialId, setSelectedCredentialId] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [showAddBroker, setShowAddBroker] = useState(false);
  const [availableBrokers, setAvailableBrokers] = useState<string[]>([]);
  const [hasToken, setHasToken] = useState(false);

  useEffect(() => {
    const token = getAccessToken();
    setHasToken(!!token);

    if (!token) {
      setLoading(false);
      return;
    }

    fetchSyncStatus();
    fetchAvailableBrokers();
  }, [portfolioId]);

  useEffect(() => {
    const fetchCredentialsIfNeeded = async () => {
      if (!loading && !syncStatus?.isConfigured && hasToken) {
        await fetchAvailableCredentials();
      }
    };
    fetchCredentialsIfNeeded();
  }, [loading, syncStatus, hasToken]);

  const fetchSyncStatus = async () => {
    try {
      const token = getAccessToken();

      if (!token) {
        console.error('No authentication token found');
        setLoading(false);
        return;
      }

      const response = await fetch(
        `${PORTFOLIO_API}/portfolios/${portfolioId}/sync/status`,
        {
          headers: { 'Authorization': `Bearer ${token}` },
        }
      );

      if (response.ok) {
        const data = await response.json();
        console.log('Sync status fetched:', data);
        setSyncStatus(data);
        setAutoSync(data.autoSync || false);
        setSyncInterval(data.syncInterval || 3600);
      } else if (response.status === 401) {
        console.error('Unauthorized - token may be expired');
        // Token expired, need to re-login
        localStorage.removeItem('investment-ai-access-token');
        window.location.href = '/login';
      } else {
        console.error('Failed to fetch sync status:', response.status, response.statusText);
        const errorText = await response.text();
        console.error('Error response:', errorText);
      }
    } catch (error) {
      console.error('Failed to fetch sync status:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    setShowResults(false);

    try {
      const token = getAccessToken();

      if (!token) {
        alert('You need to log in first');
        window.location.href = '/login';
        return;
      }

      const response = await fetch(
        `${PORTFOLIO_API}/portfolios/${portfolioId}/sync`,
        {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
        }
      );

      if (response.ok) {
        const data = await response.json();
        setSyncResult(data);
        setShowResults(true);
        fetchSyncStatus();
      } else {
        alert('Failed to sync portfolio');
      }
    } catch (error) {
      console.error('Failed to sync:', error);
      alert('Failed to sync portfolio');
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateConfig = async () => {
    try {
      const token = getAccessToken();

      if (!token) {
        alert('You need to log in first');
        return;
      }

      const response = await fetch(
        `${PORTFOLIO_API}/portfolios/${portfolioId}/sync/config`,
        {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ autoSync, syncInterval }),
        }
      );

      if (response.ok) {
        alert('Sync configuration updated');
        fetchSyncStatus();
      } else {
        alert('Failed to update sync configuration');
      }
    } catch (error) {
      console.error('Failed to update config:', error);
      alert('Failed to update sync configuration');
    }
  };

  const formatSyncInterval = (seconds: number) => {
    if (seconds < 60) return `${seconds} seconds`;
    if (seconds < 3600) return `${seconds / 60} minute${seconds / 60 !== 1 ? 's' : ''}`;
    if (seconds < 86400) return `${seconds / 3600} hour${seconds / 3600 !== 1 ? 's' : ''}`;
    return `${seconds / 86400} day${seconds / 86400 !== 1 ? 's' : ''}`;
  };

  const fetchAvailableCredentials = async () => {
    try {
      const token = getAccessToken();

      if (!token) {
        console.error('No token found in fetchAvailableCredentials');
        return;
      }

      const response = await fetch(
        `${PORTFOLIO_API}/credentials`,
        {
          headers: { 'Authorization': `Bearer ${token}` },
        }
      );

      if (response.ok) {
        const data = await response.json();
        console.log('Available credentials fetched:', data);
        setAvailableCredentials(data);
        if (data.length > 0 && !selectedCredentialId) {
          setSelectedCredentialId(data[0].id);
        }
      } else if (response.status === 401) {
        localStorage.removeItem('investment-ai-access-token');
        window.location.href = '/login';
      } else {
        console.error('Failed to fetch credentials:', response.status, response.statusText);
      }
    } catch (error) {
      console.error('Failed to fetch credentials:', error);
    }
  };

  const fetchAvailableBrokers = async () => {
    try {
      // Don't send auth header - this is a public endpoint
      const response = await fetch(
        `${PORTFOLIO_API}/brokers/available`
      );

      if (response.ok) {
        const data = await response.json();
        setAvailableBrokers(data.brokers || []);
      }
    } catch (error) {
      console.error('Failed to fetch available brokers:', error);
    }
  };

  const handleConnectBroker = async () => {
    if (!selectedCredentialId) {
      alert('Please select a broker credential');
      return;
    }

    setConnecting(true);

    try {
      const token = getAccessToken();

      if (!token) {
        alert('You need to log in first');
        setConnecting(false);
        return;
      }

      const url = `${PORTFOLIO_API}/portfolios/${portfolioId}/sync/config`;
      console.log('=== DEBUG: Connecting broker ===');
      console.log('URL:', url);
      console.log('Environment variable:', PORTFOLIO_API);
      console.log('Portfolio ID:', portfolioId);
      console.log('Credential ID:', selectedCredentialId);

      // Decode JWT to see user ID
      try {
        const tokenPayload = JSON.parse(atob(token.split('.')[1]));
        console.log('JWT Token payload:', tokenPayload);
        console.log('User ID from token:', tokenPayload.userId || tokenPayload.sub);
      } catch (e) {
        console.log('Could not decode token:', e);
      }

      const response = await fetch(
        url,
        {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            brokerCredentialId: selectedCredentialId,
            autoSync: true,
            syncInterval: 3600,
          }),
        }
      );

      console.log('Response status:', response.status);
      console.log('Response ok:', response.ok);

      if (response.ok) {
        const result = await response.json();
        console.log('Connection successful:', result);
        alert('Broker connected successfully!');
        // Fetch the updated sync status to refresh the UI
        await fetchSyncStatus();
      } else {
        const errorData = await response.json();
        console.error('Error response:', errorData);
        alert(`Failed to connect broker: ${errorData.message || 'Unknown error'}`);
      }
    } catch (error) {
      console.error('Failed to connect broker:', error);
      alert('Failed to connect broker. Please try again.');
    } finally {
      setConnecting(false);
    }
  };

  const handleBrokerAdded = async () => {
    setShowAddBroker(false);
    await fetchAvailableCredentials();
    // Also refresh sync status in case a portfolio was already connected
    await fetchSyncStatus();
  };

  const getConnectedBrokers = () => {
    return availableCredentials.map(c => c.broker.toLowerCase());
  };

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-lg w-full p-6 text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto" />
        </div>
      </div>
    );
  }

  if (!hasToken) {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-lg w-full p-6 text-center">
          <h2 className="text-xl font-bold mb-4">Authentication Required</h2>
          <p className="text-gray-600 dark:text-gray-400 mb-6">
            You need to log in to access sync settings.
          </p>
          <button
            onClick={() => window.location.href = '/login'}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Go to Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto text-gray-900 dark:text-gray-100">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <SettingsIcon className="w-6 h-6" />
            <h2 className="text-2xl font-bold">Sync Settings</h2>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Portfolio Name */}
          <div>
            <label className="block text-sm font-medium text-muted-foreground mb-1">
              Portfolio
            </label>
            <div className="text-lg font-semibold">{portfolioName}</div>
          </div>

          {/* Sync Configuration */}
          {syncStatus?.isConfigured ? (
            <>
              <div className="p-4 bg-gray-100 dark:bg-gray-700 rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Broker</span>
                  <span className="text-sm capitalize">{syncStatus.broker?.name}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Status</span>
                  <span className={`text-sm ${syncStatus.isActive ? 'text-green-600' : 'text-red-600'}`}>
                    {syncStatus.isActive ? '✓ Connected' : '✗ Disconnected'}
                  </span>
                </div>

                {syncStatus.lastSyncAt && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Last Sync</span>
                    <span className="text-sm text-muted-foreground">
                      {new Date(syncStatus.lastSyncAt).toLocaleString()}
                    </span>
                  </div>
                )}

                {syncStatus.nextSyncAt && syncStatus.autoSync && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Next Sync</span>
                    <span className="text-sm text-muted-foreground">
                      {new Date(syncStatus.nextSyncAt).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              {/* Wallet Overview */}
              {syncStatus.walletOverview && syncStatus.walletOverview.length > 0 && (
                <div className="p-4 bg-gray-100 dark:bg-gray-700 rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Wallet Overview (Total Balance)</span>
                  </div>
                  {syncStatus.walletOverview
                    .filter(w => w.balance > 0)
                    .map((wallet, idx) => (
                      <div key={idx} className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{wallet.walletName}</span>
                        <span className="font-mono font-semibold">
                          {wallet.balance.toFixed(2)} USDT
                        </span>
                      </div>
                    ))}
                  <div className="flex items-center justify-between text-sm pt-2 border-t border-gray-300 dark:border-gray-600">
                    <span className="font-semibold">Total</span>
                    <span className="font-mono font-bold text-green-600 dark:text-green-400">
                      {syncStatus.walletOverview
                        .reduce((sum, w) => sum + w.balance, 0)
                        .toFixed(2)} USDT
                    </span>
                  </div>
                </div>
              )}

              {/* Auto-sync Controls */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-sm font-medium">Auto-sync</label>
                    <p className="text-xs text-muted-foreground">
                      Automatically sync portfolio at regular intervals
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoSync}
                    onChange={(e) => setAutoSync(e.target.checked)}
                    className="w-5 h-5 rounded"
                  />
                </div>

                {autoSync && (
                  <div>
                    <label className="text-sm font-medium mb-2 block">
                      Sync Interval
                    </label>
                    <select
                      value={syncInterval}
                      onChange={(e) => setSyncInterval(parseInt(e.target.value))}
                      className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg"
                    >
                      <option value="60">1 minute</option>
                      <option value="300">5 minutes</option>
                      <option value="600">10 minutes</option>
                      <option value="900">15 minutes</option>
                      <option value="1800">30 minutes</option>
                      <option value="3600">1 hour</option>
                      <option value="7200">2 hours</option>
                      <option value="21600">6 hours</option>
                      <option value="86400">24 hours</option>
                    </select>
                  </div>
                )}

                <button
                  onClick={handleUpdateConfig}
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Save Configuration
                </button>
              </div>

              {/* Manual Sync Button */}
              <button
                onClick={handleSync}
                disabled={syncing}
                className="w-full px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {syncing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Syncing...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    Sync Now
                  </>
                )}
              </button>

              {/* Sync Results */}
              {showResults && syncResult && (
                <div className={`p-4 rounded-lg border ${
                  syncResult.status === 'SUCCESS'
                    ? 'bg-green-500/10 border-green-500/20'
                    : 'bg-red-500/10 border-red-500/20'
                }`}>
                  <h3 className="font-semibold mb-2">
                    {syncResult.status === 'SUCCESS' ? '✓ Sync Successful' : '✗ Sync Failed'}
                  </h3>
                  <div className="grid grid-cols-2 gap-2 text-sm mb-3">
                    <div>Added: <span className="font-semibold">{syncResult.summary.added}</span></div>
                    <div>Updated: <span className="font-semibold">{syncResult.summary.updated}</span></div>
                    <div>Closed: <span className="font-semibold">{syncResult.summary.closed}</span></div>
                    <div>Errors: <span className="font-semibold">{syncResult.summary.errors}</span></div>
                  </div>
                  {syncResult.errors && syncResult.errors.length > 0 && (
                    <div className="text-sm">
                      <div className="font-medium mb-1">Errors:</div>
                      {syncResult.errors.map((err, i) => (
                        <div key={i} className="text-xs text-red-600">
                          {err.symbol}: {err.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-8">
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                This portfolio is not configured to sync from a broker.
              </p>

              {availableCredentials.length > 0 ? (
                <div className="space-y-4 max-w-md mx-auto">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    You have <strong>{availableCredentials.length}</strong> broker credential(s) available.
                    Select one to connect this portfolio:
                  </p>

                  <div className="text-left">
                    <label className="block text-sm font-medium mb-2">
                      Select Broker to Connect
                    </label>
                    <select
                      value={selectedCredentialId}
                      onChange={(e) => setSelectedCredentialId(e.target.value)}
                      className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg"
                    >
                      {availableCredentials.map((cred) => (
                        <option key={cred.id} value={cred.id}>
                          {cred.name || (cred.broker.charAt(0).toUpperCase() + cred.broker.slice(1))}
                          {cred.isTestnet ? ' (Testnet)' : ''} - {cred.maskedKey}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={handleConnectBroker}
                    disabled={connecting || !selectedCredentialId}
                    className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 mx-auto"
                  >
                    {connecting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Connecting...
                      </>
                    ) : (
                      'Connect Broker & Enable Sync'
                    )}
                  </button>

                  <div className="border-t border-gray-200 dark:border-gray-700 pt-4 mt-4">
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                      Want to add a different broker?
                    </p>
                    <button
                      onClick={() => setShowAddBroker(true)}
                      className="text-sm text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      + Add New Broker Credential
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-gray-600 dark:text-gray-400">
                    No broker credentials found. Add your broker credentials to get started.
                  </p>
                  <button
                    onClick={() => setShowAddBroker(true)}
                    className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 mx-auto"
                  >
                    <Plus className="w-4 h-4" />
                    Add Broker Credential
                  </button>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    You can also manage brokers in Settings
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add Broker Modal */}
      {showAddBroker && (
        <AddBrokerModal
          onClose={() => setShowAddBroker(false)}
          onSuccess={handleBrokerAdded}
          availableBrokers={availableBrokers}
          existingCredentials={availableCredentials}
        />
      )}
    </div>
  );
}

'use client';

import { useState, FormEvent } from 'react';
import { X, Loader2, Info } from 'lucide-react';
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

interface AddBrokerModalProps {
  onClose: () => void;
  onSuccess: () => void;
  availableBrokers: string[];
  existingCredentials?: BrokerCredential[];
}

// Futu market options
const FUTU_MARKETS = [
  { value: 1, label: 'Hong Kong (HK)' },
  { value: 2, label: 'United States (US)' },
  { value: 3, label: 'China (CN)' },
  { value: 4, label: 'Japan (JP)' },
  { value: 5, label: 'Singapore (SG)' },
];

export function AddBrokerModal({ onClose, onSuccess, availableBrokers, existingCredentials = [] }: AddBrokerModalProps) {
  const [selectedBroker, setSelectedBroker] = useState('');
  const [accountName, setAccountName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [isTestnet, setIsTestnet] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showNameHint, setShowNameHint] = useState(false);

  // Futu-specific state
  const [futuHost, setFutuHost] = useState('127.0.0.1');
  const [futuPort, setFutuPort] = useState('11111');
  const [futuMarkets, setFutuMarkets] = useState<number[]>([1]); // Default: HK market
  const [futuTrdEnv, setFutuTrdEnv] = useState<'0' | '1'>('1'); // Default: Simulate

  // Get existing credentials for the selected broker
  const existingForBroker = existingCredentials.filter(
    (cred) => cred.broker.toLowerCase() === selectedBroker.toLowerCase()
  );

  // Suggest a unique name if none provided
  const suggestedName = existingForBroker.length > 0
    ? `${selectedBroker.charAt(0).toUpperCase() + selectedBroker.slice(1)} Account ${existingForBroker.length + 1}`
    : '';

  // Check if selected broker is Futu
  const isFutu = selectedBroker.toLowerCase() === 'futu';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    // Check if name is unique (only if provided)
    if (accountName && existingForBroker.some(cred => cred.name === accountName)) {
      setError(`An account with the name "${accountName}" already exists. Please use a different name.`);
      return;
    }

    setLoading(true);

    try {
      const token = getAccessToken();
      if (!token) {
        setError('You must be logged in to add broker credentials');
        return;
      }
      const body: any = {
        broker: selectedBroker.toUpperCase(),
        name: accountName || undefined,
      };

      if (isFutu) {
        // Futu uses additionalConfig instead of apiKey/apiSecret
        body.additionalConfig = {
          host: futuHost,
          port: parseInt(futuPort),
          markets: futuMarkets,
          trdEnv: parseInt(futuTrdEnv),
        };
      } else {
        // Other brokers use API key/secret
        body.apiKey = apiKey;
        body.apiSecret = apiSecret;
        body.isTestnet = isTestnet;
      }

      const response = await fetch(`${PORTFOLIO_API}/credentials`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (response.ok) {
        onSuccess();
      } else {
        const errorData = await response.json();
        setError(errorData.message || 'Failed to add broker credentials');
      }
    } catch (err) {
      setError('Failed to connect to broker. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggleMarket = (marketValue: number) => {
    setFutuMarkets(prev =>
      prev.includes(marketValue)
        ? prev.filter(m => m !== marketValue)
        : [...prev, marketValue]
    );
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-md w-full p-6 text-gray-900 dark:text-gray-100 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold">Connect Your Broker Account</h2>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Explanation */}
        <div className="mb-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
          <p className="text-sm text-blue-900 dark:text-blue-100">
            <strong>Step 1:</strong> Choose which broker you want to connect<br/>
            <strong>Step 2:</strong> Enter your connection details<br/>
            <strong>Step 3:</strong> Give this connection a name to identify it
          </p>
        </div>

        {availableBrokers.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No brokers available.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Broker Selection */}
            <div>
              <label className="block text-sm font-medium mb-2">
                Which broker do you want to connect? *
              </label>
              <select
                value={selectedBroker}
                onChange={(e) => {
                  setSelectedBroker(e.target.value);
                  setAccountName(suggestedName);
                  // Reset fields when broker changes
                  setApiKey('');
                  setApiSecret('');
                  setIsTestnet(false);
                  if (e.target.value.toLowerCase() === 'futu') {
                    setFutuMarkets([1]);
                    setFutuTrdEnv('1');
                  }
                }}
                required
                className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">-- Select your broker --</option>
                {availableBrokers.map((broker) => {
                  const count = existingCredentials.filter(
                    (c) => c.broker.toLowerCase() === broker.toLowerCase()
                  ).length;
                  return (
                    <option key={broker} value={broker}>
                      {broker.charAt(0).toUpperCase() + broker.slice(1)}
                      {count > 0 && ` (${count} already connected)`}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Account Name (Optional but Recommended) */}
            <div>
              <label className="block text-sm font-medium mb-2">
                Account Name
                <button
                  type="button"
                  onClick={() => setShowNameHint(!showNameHint)}
                  className="ml-1 text-muted-foreground hover:text-foreground"
                >
                  <Info className="w-4 h-4 inline" />
                </button>
              </label>
              {showNameHint && (
                <div className="mb-2 p-2 bg-muted rounded text-xs text-muted-foreground">
                  Give this connection a name to identify it (e.g., &quot;Main Account&quot;, &quot;Trading Account&quot;).
                </div>
              )}
              <input
                type="text"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder={suggestedName || `e.g., Main Account, Trading Account`}
                className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {existingForBroker.length > 0 && (
                <div className="mt-2 text-xs text-muted-foreground">
                  Existing {selectedBroker} accounts:
                  <ul className="ml-4 list-disc">
                    {existingForBroker.map((cred) => (
                      <li key={cred.id}>
                        {cred.name || `Account (${cred.maskedKey})`}
                        {!cred.isActive && ' (inactive)'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Futu-specific configuration */}
            {isFutu ? (
              <>
                <div className="p-4 bg-orange-50 dark:bg-orange-900/20 rounded-lg border border-orange-200 dark:border-orange-800">
                  <h3 className="font-semibold text-orange-900 dark:text-orange-100 mb-2">Futu OpenD Configuration</h3>
                  <p className="text-xs text-orange-800 dark:text-orange-200">
                    Futu uses OpenD API connection. Make sure OpenD is running and accessible.
                  </p>
                </div>

                {/* OpenD Host */}
                <div>
                  <label className="block text-sm font-medium mb-2">OpenD Host *</label>
                  <input
                    type="text"
                    value={futuHost}
                    onChange={(e) => setFutuHost(e.target.value)}
                    required
                    placeholder="127.0.0.1"
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    IP address or hostname where OpenD is running
                  </p>
                </div>

                {/* OpenD Port */}
                <div>
                  <label className="block text-sm font-medium mb-2">OpenD Port *</label>
                  <input
                    type="number"
                    value={futuPort}
                    onChange={(e) => setFutuPort(e.target.value)}
                    required
                    placeholder="11111"
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Default OpenD port is 11111
                  </p>
                </div>

                {/* Trading Environment */}
                <div>
                  <label className="block text-sm font-medium mb-2">Trading Environment *</label>
                  <select
                    value={futuTrdEnv}
                    onChange={(e) => setFutuTrdEnv(e.target.value as '0' | '1')}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="1">Simulate (Paper Trading)</option>
                    <option value="0">Real (Live Trading)</option>
                  </select>
                  <p className="text-xs text-muted-foreground mt-1">
                    {futuTrdEnv === '1'
                      ? 'Using Simulate environment - no real money'
                      : '⚠️ Using Real environment - actual trades will be executed'}
                  </p>
                </div>

                {/* Markets */}
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Markets *
                  </label>

                  <div className="space-y-2 p-3 bg-gray-50 dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600">
                    {FUTU_MARKETS.map((market) => (
                      <label key={market.value} className="flex items-center gap-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 p-1 rounded">
                        <input
                          type="checkbox"
                          checked={futuMarkets.includes(market.value)}
                          onChange={() => toggleMarket(market.value)}
                          className="w-4 h-4 rounded border-input"
                        />
                        <span className="text-sm">{market.label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="mt-1 text-xs text-muted-foreground">
                    {futuMarkets.length === FUTU_MARKETS.length
                      ? 'All markets selected'
                      : `${futuMarkets.length} market(s) selected`}
                  </div>

                  {futuMarkets.length === 0 && (
                    <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                      Please select at least one market
                    </p>
                  )}
                </div>

                {/* Info Box */}
                <div className="p-3 bg-muted rounded-lg text-sm text-muted-foreground">
                  <p className="font-medium mb-1">ℹ️ Futu OpenD Requirements</p>
                  <p className="text-xs">
                    Make sure Futu OpenD is running and accessible. Download from{' '}
                    <a href="https://openapi.futunn.com/futu-openapi" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                      Futu OpenAPI
                    </a>
                  </p>
                </div>
              </>
            ) : (
              <>
                {/* API Key */}
                <div>
                  <label className="block text-sm font-medium mb-2">API Key *</label>
                  <input
                    type="text"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    required
                    placeholder="Enter your API key"
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* API Secret */}
                <div>
                  <label className="block text-sm font-medium mb-2">API Secret *</label>
                  <input
                    type="password"
                    value={apiSecret}
                    onChange={(e) => setApiSecret(e.target.value)}
                    required
                    placeholder="Enter your API secret"
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Testnet Checkbox */}
                {selectedBroker.toLowerCase() === 'binance' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="testnet"
                      checked={isTestnet}
                      onChange={(e) => setIsTestnet(e.target.checked)}
                      className="w-4 h-4 rounded border-input"
                    />
                    <label htmlFor="testnet" className="text-sm">
                      Use Testnet (for testing only)
                    </label>
                  </div>
                )}

                {/* Info Box */}
                <div className="p-3 bg-muted rounded-lg text-sm text-muted-foreground">
                  <p className="font-medium mb-1">🔒 Your credentials are encrypted</p>
                  <p className="text-xs">
                    API keys are encrypted using AES-256-GCM and stored securely.
                    Make sure your API key has &quot;Read&quot; permissions enabled.
                  </p>
                </div>
              </>
            )}

            {/* Error Message */}
            {error && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
                {error}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !selectedBroker || (isFutu ? futuMarkets.length === 0 : !apiKey || !apiSecret)}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Connecting...
                  </>
                ) : (
                  <>
                    Connect {selectedBroker ? selectedBroker.charAt(0).toUpperCase() + selectedBroker.slice(1) : 'Broker'}
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

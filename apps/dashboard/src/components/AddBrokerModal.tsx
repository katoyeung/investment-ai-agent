'use client';

import { useState, FormEvent } from 'react';
import { X, Loader2, Info } from 'lucide-react';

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

export function AddBrokerModal({ onClose, onSuccess, availableBrokers, existingCredentials = [] }: AddBrokerModalProps) {
  const [selectedBroker, setSelectedBroker] = useState('');
  const [accountName, setAccountName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [isTestnet, setIsTestnet] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showNameHint, setShowNameHint] = useState(false);

  // Get existing credentials for the selected broker
  const existingForBroker = existingCredentials.filter(
    (cred) => cred.broker.toLowerCase() === selectedBroker.toLowerCase()
  );

  // Suggest a unique name if none provided
  const suggestedName = existingForBroker.length > 0
    ? `${selectedBroker.charAt(0).toUpperCase() + selectedBroker.slice(1)} Account ${existingForBroker.length + 1}`
    : '';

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
      const token = localStorage.getItem('token');
      const response = await fetch(`${process.env.NEXT_PUBLIC_PORTFOLIO_API_URL}/credentials`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          broker: selectedBroker.toUpperCase(),
          name: accountName || undefined, // Only send if provided
          apiKey,
          apiSecret,
          isTestnet,
        }),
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
            <strong>Step 2:</strong> Enter your API credentials from that broker<br/>
            <strong>Step 3:</strong> Give this connection a name to identify it (e.g., "My Main Trading Account")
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
              <p className="text-xs text-muted-foreground mt-1">
                Different brokers use different API systems, so we need to know which one you're using
              </p>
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
                  Give this connection a name to identify it (e.g., &quot;Main Account&quot;, &quot;Trading Account&quot;). This helps you manage multiple connections to the same broker.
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

            {/* Error Message */}
            {error && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
                {error}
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
                disabled={loading || !selectedBroker || !apiKey || !apiSecret}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Connecting...
                  </>
                ) : (
                  <>
                    Connect My {selectedBroker ? selectedBroker.charAt(0).toUpperCase() + selectedBroker.slice(1) : 'Broker'} Account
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

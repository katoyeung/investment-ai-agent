'use client';

import { Trash2, CheckCircle, XCircle, Clock } from 'lucide-react';
import { getAccessToken } from '@/lib/auth/tokens';

const PORTFOLIO_API = (process.env.NEXT_PUBLIC_PORTFOLIO_API_URL as string) || 'http://localhost:3007/api';

interface Broker {
  id: string;
  broker: string;
  name?: string | null;
  isActive: boolean;
  isTestnet: boolean;
  maskedKey: string;
  createdAt: string;
}

interface BrokerListProps {
  credentials: Broker[];
  onUpdate: () => void;
}

export function BrokerList({ credentials, onUpdate }: BrokerListProps) {
  const handleDelete = async (id: string, broker: string, name?: string | null) => {
    const displayName = name ? `${name} (${broker})` : broker;
    if (!confirm(`Are you sure you want to remove ${displayName} credentials? This will stop syncing for all portfolios connected to this broker.`)) {
      return;
    }

    try {
      const token = getAccessToken();
      if (!token) {
        alert('You must be logged in to delete credentials');
        return;
      }
      const response = await fetch(`${PORTFOLIO_API}/credentials/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.ok) {
        onUpdate();
      } else {
        alert('Failed to remove broker credentials');
      }
    } catch (error) {
      console.error('Failed to delete credentials:', error);
      alert('Failed to remove broker credentials');
    }
  };

  const getBrokerIcon = (broker: string) => {
    const icons: Record<string, string> = {
      binance: '🟡',
      ibkr: '🔵',
      okx: '⚫',
      bitget: '🟢',
      futu: '🔴',
    };
    return icons[broker.toLowerCase()] || '💼';
  };

  return (
    <div className="space-y-4">
      {credentials.map((credential) => (
        <div
          key={credential.id}
          className="bg-card border border-border rounded-lg p-6 hover:border-primary/50 transition-colors"
        >
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-3">
                <span className="text-3xl">{getBrokerIcon(credential.broker)}</span>
                <div>
                  <h3 className="text-xl font-semibold capitalize flex items-center gap-2">
                    {credential.name || credential.broker}
                    {!credential.name && (
                      <span className="text-xs bg-muted text-muted-foreground px-2 py-1 rounded">
                        {credential.broker}
                      </span>
                    )}
                    {credential.isTestnet && (
                      <span className="text-xs bg-yellow-500/20 text-yellow-600 px-2 py-1 rounded">
                        Testnet
                      </span>
                    )}
                    {credential.isActive ? (
                      <span className="flex items-center gap-1 text-xs bg-green-500/20 text-green-600 px-2 py-1 rounded">
                        <CheckCircle className="w-3 h-3" />
                        Active
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs bg-red-500/20 text-red-600 px-2 py-1 rounded">
                        <XCircle className="w-3 h-3" />
                        Inactive
                      </span>
                    )}
                  </h3>
                  {credential.name && (
                    <p className="text-sm text-muted-foreground ml-1">
                      Account: {credential.broker}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span className="font-medium">API Key:</span>
                  <code className="px-2 py-1 bg-muted rounded text-xs">
                    {credential.maskedKey}
                  </code>
                </div>

                <div className="flex items-center gap-2 text-muted-foreground">
                  <span className="font-medium">Added:</span>
                  <span>{new Date(credential.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => handleDelete(credential.id, credential.broker, credential.name)}
              className="p-2 text-muted-foreground hover:text-destructive transition-colors"
              title="Remove broker"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

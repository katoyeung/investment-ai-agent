'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Plus, Settings } from 'lucide-react';
import { Header } from '@/components/Header';
import { BrokerList } from '@/components/BrokerList';
import { AddBrokerModal } from '@/components/AddBrokerModal';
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

interface AvailableBrokersResponse {
  brokers: string[];
}

export default function BrokersSettingsPage() {
  const [credentials, setCredentials] = useState<Broker[]>([]);
  const [availableBrokers, setAvailableBrokers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [debugInfo, setDebugInfo] = useState('Initial state');

  useEffect(() => {
    setDebugInfo('useEffect running - starting fetch');
    fetchCredentials();
    fetchAvailableBrokers();
  }, []);

  const fetchCredentials = async () => {
    try {
      const token = getAccessToken();
      if (!token) {
        setDebugInfo('No token found');
        return;
      }
      const response = await fetch(`${PORTFOLIO_API}/credentials`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (response.ok) {
        const data = await response.json();
        setCredentials(data);
      }
    } catch (error) {
      console.error('Failed to fetch credentials:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchAvailableBrokers = async () => {
    const apiUrl = `${PORTFOLIO_API}/brokers/available`;
    setDebugInfo(`Fetching from: ${apiUrl}`);
    console.log('Fetching brokers from:', apiUrl);
    try {
      const response = await fetch(apiUrl);
      console.log('Response status:', response.status, response.statusText);
      setDebugInfo(`Response status: ${response.status}`);

      const contentType = response.headers.get('content-type');
      console.log('Content-Type:', contentType);

      if (response.ok) {
        const data: AvailableBrokersResponse = await response.json();
        console.log('Available brokers response:', data);
        console.log('Brokers array:', data.brokers);
        setDebugInfo(`Success: ${JSON.stringify(data.brokers)}`);
        setAvailableBrokers(data.brokers || []);
      } else {
        console.error('Failed to fetch brokers, status:', response.status);
        const errorText = await response.text();
        console.error('Error response:', errorText);
        setDebugInfo(`Error: ${response.status} - ${errorText}`);
      }
    } catch (error) {
      console.error('Failed to fetch available brokers:', error);
      setDebugInfo(`Exception: ${error}`);
    }
  };

  const handleAddSuccess = () => {
    setShowAddModal(false);
    fetchCredentials();
  };

  return (
    <>
      <Header />
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        {/* Debug Info */}
        {process.env.NODE_ENV === 'development' && (
          <div className="max-w-7xl mx-auto mb-4 p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded text-xs">
            <p className="font-bold mb-2">DEBUG INFO:</p>
            <p>Debug Info State: {debugInfo}</p>
            <p>availableBrokers = {JSON.stringify(availableBrokers)}</p>
            <p>credentials = {credentials.length} items</p>
          </div>
        )}

        {/* Header */}
        <div className="max-w-7xl mx-auto px-4 py-8">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">Broker Settings</h1>
            <p className="text-slate-600 dark:text-slate-400">
              Manage your broker API credentials for portfolio synchronization
            </p>
          </div>

          {/* Connected Brokers Section */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Connected Brokers</h2>
              <button
                onClick={() => setShowAddModal(true)}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add Broker Connection
              </button>
            </div>

            {loading ? (
              <div className="text-center py-12 text-slate-600 dark:text-slate-400">
                Loading brokers...
              </div>
            ) : credentials.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                <Settings className="w-16 h-16 mx-auto mb-4 text-slate-400 dark:text-slate-600" />
                <p className="text-lg font-medium text-slate-900 dark:text-white mb-2">No brokers connected</p>
                <p className="text-slate-600 dark:text-slate-400 mb-4">
                  Connect your broker accounts to automatically sync your portfolio
                </p>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Add Your First Broker
                </button>
              </div>
            ) : (
              <BrokerList
                credentials={credentials}
                onUpdate={fetchCredentials}
              />
            )}
          </div>

          {/* Available Brokers Section */}
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white mb-4">Available Brokers</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {availableBrokers.map((broker) => {
                const connections = credentials.filter(
                  (cred) => cred.broker.toLowerCase() === broker.toLowerCase()
                );
                const hasConnection = connections.length > 0;

                return (
                  <button
                    key={broker}
                    onClick={() => setShowAddModal(true)}
                    className={`p-6 rounded-lg border-2 transition-all ${
                      hasConnection
                        ? 'border-green-500 bg-green-500/10'
                        : 'border-slate-300 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer'
                    }`}
                  >
                    <div className="text-center">
                      <div className="text-2xl font-bold mb-2 text-slate-900 dark:text-white capitalize">{broker}</div>
                      <div className={`text-sm ${
                        hasConnection ? 'text-green-600 dark:text-green-400' : 'text-slate-600 dark:text-slate-400'
                      }`}>
                        {hasConnection ? `${connections.length} connected` : 'Click to connect'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
      </div>

      {/* Add Broker Modal */}
      {showAddModal && (
        <AddBrokerModal
          onClose={() => setShowAddModal(false)}
          onSuccess={handleAddSuccess}
          availableBrokers={availableBrokers}
          existingCredentials={credentials}
        />
      )}
      </div>
    </>
  );
}

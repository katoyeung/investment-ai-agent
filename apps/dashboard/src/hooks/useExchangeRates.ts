'use client';

import { useState, useEffect, useCallback } from 'react';

interface ExchangeRates {
  [currencyCode: string]: number;
}

interface ExchangeRateResponse {
  rates: ExchangeRates;
  baseCurrency: string;
  lastSync: string | null;
  currencies: string[];
}

interface UseExchangeRatesResult {
  rates: ExchangeRates | null;
  selectedCurrency: string;
  setSelectedCurrency: (currency: string) => void;
  lastSync: Date | null;
  isLoading: boolean;
  error: string | null;
  convert: (amount: number, fromCurrency: string) => number;
  refreshRates: () => Promise<void>;
  isStale: boolean;
}

const PORTFOLIO_API_URL = process.env.NEXT_PUBLIC_PORTFOLIO_API_URL || 'http://localhost:3007/api';

export function useExchangeRates(initialCurrency: string = 'USD'): UseExchangeRatesResult {
  const [rates, setRates] = useState<ExchangeRates | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState<string>(initialCurrency);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch exchange rates from API
  const fetchRates = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      const response = await fetch(`${PORTFOLIO_API_URL}/exchange-rates`);
      if (!response.ok) {
        throw new Error(`Failed to fetch exchange rates: ${response.statusText}`);
      }

      const data: ExchangeRateResponse = await response.json();
      setRates(data.rates);
      setLastSync(data.lastSync ? new Date(data.lastSync) : null);
    } catch (err) {
      console.error('Error fetching exchange rates:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
      // Fallback to USD only
      setRates({ USD: 1, USDT: 1 });
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Manual refresh of rates
  const refreshRates = useCallback(async () => {
    try {
      setError(null);
      const response = await fetch(`${PORTFOLIO_API_URL}/exchange-rates/sync`, {
        method: 'POST',
      });
      if (!response.ok) {
        throw new Error(`Failed to sync exchange rates: ${response.statusText}`);
      }

      const data: { synced: boolean; message: string } = await response.json();
      if (data.synced) {
        // Fetch the updated rates
        await fetchRates();
      } else {
        throw new Error(data.message);
      }
    } catch (err) {
      console.error('Error refreshing exchange rates:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
      throw err;
    }
  }, [fetchRates]);

  // Convert amount from one currency to selected currency
  const convert = useCallback(
    (amount: number, fromCurrency: string): number => {
      if (!rates || fromCurrency === selectedCurrency) {
        return amount;
      }

      // Normalize currency codes to handle variations
      const normalizeCurrency = (code: string): string => {
        const currencyMap: Record<string, string> = {
          'HK': 'HKD',
          'US': 'USD',
          'CN': 'CNY',
          'EU': 'EUR',
          'JP': 'JPY',
          'GB': 'GBP',
          'SG': 'SGD',
          'AU': 'AUD',
          'CA': 'CAD',
          'CH': 'CHF',
        };
        return currencyMap[code] || code;
      };

      const normalizedFrom = normalizeCurrency(fromCurrency);
      const normalizedTo = normalizeCurrency(selectedCurrency);

      const fromRate = rates[normalizedFrom];
      const toRate = rates[normalizedTo];

      if (!fromRate || !toRate) {
        console.warn(`Exchange rate not found for ${normalizedFrom} or ${normalizedTo}, returning original amount`);
        return amount;
      }

      // Convert: amount in fromCurrency -> USD -> toCurrency
      // Rates are stored as X USD per 1 currency
      const amountInUSD = amount / fromRate;
      const convertedAmount = amountInUSD * toRate;

      return convertedAmount;
    },
    [rates, selectedCurrency]
  );

  // Check if rates are stale (> 1 hour old)
  const isStale = lastSync ? Date.now() - lastSync.getTime() > 60 * 60 * 1000 : true;

  // Fetch rates on mount and set up interval to check staleness
  useEffect(() => {
    fetchRates();

    // Check every minute if rates are stale
    const interval = setInterval(() => {
      if (isStale) {
        fetchRates();
      }
    }, 60000);

    return () => clearInterval(interval);
  }, []);

  return {
    rates,
    selectedCurrency,
    setSelectedCurrency,
    lastSync,
    isLoading,
    error,
    convert,
    refreshRates,
    isStale,
  };
}

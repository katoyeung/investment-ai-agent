export interface ScreenerFilter {
  // Price filters
  price?: {
    gt?: number;
    lt?: number;
  };
  // Market cap filters
  marketCap?: {
    gt?: number;
    lt?: number;
  };
  // Price change filters
  priceChangePercent?: {
    gt?: number;
    lt?: number;
  };
  // RSI filters
  rsi?: {
    gt?: number;
    lt?: number;
  };
  // Sector/Industry filters
  sector?: string[];
  industry?: string[];
  // Exchange filter
  exchange?: string[];
  // Type filter
  type?: string[];
}

export interface Instrument {
  id: string;
  symbol: string;
  name: string;
  type: string;
  exchange: string;
  currentPrice?: number;
  priceChangePercent?: number;
  marketCap?: number;
  sector?: string;
  industry?: string;
}

export interface ScreenerPreset {
  key: string;
  name: string;
  filters: ScreenerFilter;
}

export const SCREENER_PRESETS: ScreenerPreset[] = [
  { key: 'oversold', name: 'Oversold', filters: { rsi: { lt: 30 } } },
  { key: 'overbought', name: 'Overbought', filters: { rsi: { gt: 70 } } },
  { key: 'trending_up', name: 'Trending Up', filters: { priceChangePercent: { gt: 2 } } },
  { key: 'trending_down', name: 'Trending Down', filters: { priceChangePercent: { lt: -2 } } },
  { key: 'high_volatility', name: 'High Volatility', filters: { priceChangePercent: { gt: 3 } } },
];

export const ASSET_TYPES = [
  { value: 'CRYPTO', label: 'Crypto' },
  { value: 'STOCK', label: 'Stocks' },
  { value: 'ETF', label: 'ETFs' },
  { value: 'FOREX', label: 'Forex' },
];

export const SECTORS = [
  'Technology',
  'Consumer Cyclical',
  'Consumer Defensive',
  'Energy',
  'Financials',
  'Healthcare',
  'Industrials',
  'Materials',
  'Real Estate',
  'Utilities',
  'Communication Services',
];

export const EXCHANGES = [
  'NASDAQ',
  'NYSE',
  'NYSE Arca',
  'Binance',
  'Forex',
];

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
  name: string | null;
  type: string;
  exchange: string;
  currentPrice?: number;
  priceChangePercent?: number;
  priceChange24h?: number;
  volume24h?: number;
  marketCap?: number;
  sector?: string;
  industry?: string;
  bidPrice?: number;
  askPrice?: number;
  lastUpdate?: Date;
}

export interface ScreenerPreset {
  key: string;
  name: string;
  filters: ScreenerFilter;
}

export const SCREENER_PRESETS: ScreenerPreset[] = [
  { key: 'us_stocks', name: 'US Stocks', filters: { type: ['STOCK'], exchange: ['NASDAQ', 'NYSE'] } },
  { key: 'tech_stocks', name: 'Tech Stocks', filters: { type: ['STOCK'], sector: ['Technology'] } },
  { key: 'crypto', name: 'Crypto', filters: { type: ['CRYPTO'] } },
  { key: 'etfs', name: 'ETFs', filters: { type: ['ETF'] } },
  { key: 'large_cap', name: 'Large Cap', filters: { marketCap: { gt: 10_000_000_000 } } },
  { key: 'mega_cap', name: 'Mega Cap', filters: { marketCap: { gt: 200_000_000_000 } } },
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

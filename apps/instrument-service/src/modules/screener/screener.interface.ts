export enum ScreenerPreset {
  CUSTOM = 'custom',
  OVERSOLD = 'oversold',
  OVERBOUGHT = 'overbought',
  HIGH_VOLATILITY = 'high_volatility',
  TRENDING_UP = 'trending_up',
  TRENDING_DOWN = 'trending_down',
  LOW_PE = 'low_pe',
  HIGH_DIVIDEND = 'high_dividend',
}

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
  // Volume filters
  volume?: {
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

export interface Screener {
  id: string;
  userId: string;
  name: string;
  preset: ScreenerPreset;
  filters: ScreenerFilter;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateScreenerDto {
  name: string;
  preset?: ScreenerPreset;
  filters: ScreenerFilter;
}

export interface UpdateScreenerDto {
  name?: string;
  preset?: ScreenerPreset;
  filters?: ScreenerFilter;
}

export interface ScreenerResult {
  screenerId: string;
  instruments: Array<{
    id: string;
    symbol: string;
    name: string | null;
    type: string;
    exchange: string;
    currentPrice?: number;
    priceChangePercent?: number;
    marketCap?: number;
    sector?: string;
    industry?: string;
    priceChange24h?: number;
    volume24h?: number;
    bidPrice?: number;
    askPrice?: number;
    lastUpdate?: Date;
    isStale?: boolean;
  }>;
  total: number;
  timestamp: Date;
}

// Preset filter definitions
export const SCREENER_PRESETS: Record<
  ScreenerPreset,
  { name: string; filters: ScreenerFilter }
> = {
  [ScreenerPreset.CUSTOM]: {
    name: 'Custom',
    filters: {},
  },
  [ScreenerPreset.OVERSOLD]: {
    name: 'Oversold',
    filters: {
      rsi: { lt: 30 },
    },
  },
  [ScreenerPreset.OVERBOUGHT]: {
    name: 'Overbought',
    filters: {
      rsi: { gt: 70 },
    },
  },
  [ScreenerPreset.HIGH_VOLATILITY]: {
    name: 'High Volatility',
    filters: {
      priceChangePercent: { gt: 3, lt: -3 },
    },
  },
  [ScreenerPreset.TRENDING_UP]: {
    name: 'Trending Up',
    filters: {
      priceChangePercent: { gt: 2 },
    },
  },
  [ScreenerPreset.TRENDING_DOWN]: {
    name: 'Trending Down',
    filters: {
      priceChangePercent: { lt: -2 },
    },
  },
  [ScreenerPreset.LOW_PE]: {
    name: 'Low P/E',
    filters: {
      type: ['STOCK'],
    },
  },
  [ScreenerPreset.HIGH_DIVIDEND]: {
    name: 'High Dividend',
    filters: {
      type: ['STOCK', 'ETF'],
    },
  },
};

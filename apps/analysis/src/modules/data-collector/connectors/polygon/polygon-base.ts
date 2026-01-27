/**
 * Polygon.io Base Configuration and Utilities
 */

export const POLYGON_CONFIG = {
  baseUrl: 'https://api.polygon.io',
  apiKey: 'WOfPeW9aIFQc6gCYA0FrnAH8e5whCWBv',
  rateLimit: {
    requestsPerMinute: 5, // Free tier limit
    requestsPerDay: 5, // Actually it's 5 per minute
  },
  timeouts: {
    default: 10000,
    tickers: 10000,
    aggregates: 10000,
  },
};

export interface PolygonTicker {
  ticker: string;
  name: string;
  market: string;
  locale: string;
  currency: string;
  active: boolean;
  primaryExch: string;
  type: string;
  codes?: {
    [key: string]: string[];
  };
  updated?: string;
  url?: string;
  branding?: {
    logo_url?: string;
    icon_url?: string;
  };

  // Financial metrics (Polygon API uses snake_case)
  market_cap?: number;
  share_class_shares_outstanding?: number;
  weighted_shares_outstanding?: number;

  // Aliases for camelCase compatibility
  marketCap?: number;
  shareClassSharesOutstanding?: number;
  weightedSharesOutstanding?: number;

  // Price data (Polygon API uses snake_case)
  last_quote?: {
    p?: number;
    s?: number;
    b?: number;
    a?: number;
  };

  last_trade?: {
    p?: number;
    s?: number;
    e?: string;
  };

  prev_day?: {
    o?: number;
    h?: number;
    l?: number;
    c?: number;
    v?: number;
    vw?: number;
  };

  // 52-week high/low (Polygon API uses snake_case)
  week52_high?: number;
  week52_low?: number;
  week52_high_change?: number;
  week52_low_change?: number;
  week52_high_change_percent?: number;
  week52_low_change_percent?: number;
  week52_range?: string;

  // Aliases for camelCase compatibility
  lastQuote?: {
    p?: number;
    s?: number;
    b?: number;
    a?: number;
  };

  lastTrade?: {
    p?: number;
    s?: number;
    e?: string;
  };

  prevDay?: {
    o?: number;
    h?: number;
    l?: number;
    c?: number;
    v?: number;
    vw?: number;
  };

  week52High?: number;
  week52Low?: number;
  week52HighChange?: number;
  week52LowChange?: number;
  week52HighChangePercent?: number;
  week52LowChangePercent?: number;
  week52Range?: string;
}

export interface PolygonFinancial {
  ticker: string;
  financials: {
    balanceSheet?: any[];
    incomeStatement?: any[];
    cashFlowStatement?: any[];
  };
}

export interface PolygonAggregate {
  ticker: string;
  close: number;
  high: number;
  low: number;
  open: number;
  timestamp: number;
  volume: number;
  vwap?: number;
  transactions?: number;
  otc?: boolean;
}

export interface PolygonAnalyst {
  ticker: string;
  ratings?: {
    rating: string;
    date?: string;
    recommendations?: any[];
  };
}

export async function polygonFetch<T>(
  endpoint: string,
  params: Record<string, string> = {}
): Promise<T> {
  const url = new URL(`${POLYGON_CONFIG.baseUrl}${endpoint}`);
  url.searchParams.append('apiKey', POLYGON_CONFIG.apiKey);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) {
      url.searchParams.append(key, value);
    }
  });

  const response = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'Investment AI Agent/1.0',
    },
  });

  if (!response.ok) {
    throw new Error(`Polygon API error: ${response.status} ${response.statusText}`);
  }

  const result = await response.json() as any;

  if (result.status === 'ERROR' || result.error) {
    throw new Error(result.error || 'Polygon API error');
  }

  return result as T;
}

export function polygonTimestampToDate(timestamp: number): Date {
  return new Date(timestamp);
}

export function polygonDateToTimestamp(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

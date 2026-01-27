/**
 * Data Source Architecture - Flexible Multi-Source Data Providers
 *
 * This architecture allows:
 * 1. Multiple data sources per data type
 * 2. Easy switching between sources
 * 3. Combining data from multiple sources
 * 4. Fallback mechanisms
 */

// ============================================================================
// BASE INTERFACES
// ============================================================================

export interface DataSourceConfig {
  name: string;
  enabled: boolean;
  priority: number; // Lower = higher priority (1 is highest)
  rateLimit?: number; // Requests per minute
  apiKey?: string;
  baseUrl?: string;
  timeout?: number; // milliseconds
}

export interface DataSourceResponse<T> {
  success: boolean;
  data?: T;
  source: string;
  timestamp: Date;
  error?: string;
  cached?: boolean;
  correlationId?: string; // For tracking requests across services
}

// ============================================================================
// FINANCIAL DATA TYPES
// ============================================================================

export interface FinancialData {
  symbol: string;
  // Valuation Metrics
  peRatio?: number; // Price to Earnings
  pegRatio?: number; // PEG Ratio
  pbRatio?: number; // Price to Book
  psRatio?: number; // Price to Sales
  evToEbitda?: number; // EV/EBITDA

  // Earnings
  eps?: number; // Earnings Per Share (TTM)
  epsChange?: number; // EPS growth %
  revenue?: number; // Total Revenue (TTM)
  revenueGrowth?: number; // Revenue growth %

  // Profitability
  profitMargin?: number; // Net Profit Margin %
  operatingMargin?: number; // Operating Margin %
  returnOnEquity?: number; // ROE %
  returnOnAssets?: number; // ROA %

  // Financial Health
  debtToEquity?: number; // D/E Ratio
  currentRatio?: number; // Current Assets / Current Liabilities
  quickRatio?: number; // Quick Assets / Current Liabilities
  totalDebt?: number;
  totalCash?: number;

  // Dividends
  dividendYield?: number; // Annual dividend yield %
  dividendRate?: number; // Annual dividend per share
  payoutRatio?: number; // Dividend payout ratio %

  // Market Cap
  marketCap?: number; // Market capitalization
  sharesOutstanding?: number;
  float?: number; // Float shares

  // Price targets
  targetHigh?: number;
  targetMean?: number;
  targetLow?: number;

  // Recommendations
  recommendation?: string; // BUY/SELL/HOLD
  numberOfAnalysts?: number;

  timestamp?: Date;
}

export interface FinancialDataSource {
  name: string;
  getFinancialData(symbol: string): Promise<DataSourceResponse<FinancialData>>;
  getBatchFinancialData(symbols: string[]): Promise<DataSourceResponse<FinancialData[]>>;
}

// ============================================================================
// HISTORICAL TREND DATA TYPES
// ============================================================================

export interface TrendDirection {
  direction: 'UP' | 'DOWN' | 'SIDEWAYS';
  strength: number; // 0-100
  duration: string; // e.g., "2 weeks", "3 months"
}

export interface TrendAnalysisSupportResistance {
  level: number;
  type: 'SUPPORT' | 'RESISTANCE';
  strength: number; // 0-100
  touches: number; // Number of times tested
  lastTestDate?: Date;
}

export interface HistoricalTrendData {
  symbol: string;
  // Trend Analysis by timeframe
  trends: {
    timeframe: '1D' | '1W' | '1M' | '3M' | '6M' | '1Y';
    direction: TrendDirection;
    startPrice: number;
    endPrice: number;
    changePercent: number;
    volatility: number; // Standard deviation
  }[];

  // Support/Resistance
  supportLevels: TrendAnalysisSupportResistance[];
  resistanceLevels: TrendAnalysisSupportResistance[];

  // Pattern Recognition
  patterns?: Array<{
    name: string; // e.g., "Double Bottom", "Ascending Triangle"
    type: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    confidence: number; // 0-100
    timeframe: string;
  }>;

  // 52-week stats
  week52High: number;
  week52Low: number;
  distanceFrom52wHigh: number; // percentage
  distanceFrom52wLow: number; // percentage

  // Moving Average Trends
  maTrends: {
    ma5: 'ABOVE' | 'BELOW' | 'NEUTRAL';
    ma10: 'ABOVE' | 'BELOW' | 'NEUTRAL';
    ma20: 'ABOVE' | 'BELOW' | 'NEUTRAL';
    ma50: 'ABOVE' | 'BELOW' | 'NEUTRAL';
    ma200: 'ABOVE' | 'BELOW' | 'NEUTRAL';
  };

  // Fibonacci Analysis (optional)
  fibonacci?: {
    symbol: string;
    trend: 'UP' | 'DOWN';
    swingHigh: number;
    swingLow: number;
    swingHighDate?: string;
    swingLowDate?: string;
    retracements: Array<{
      level: string;
      price: number;
      type: 'retracement' | 'extension';
    }>;
    extensions: Array<{
      level: string;
      price: number;
      type: 'retracement' | 'extension';
    }>;
    currentPrice: number;
    currentLevel?: string;
    distanceFromCurrent?: number;
    nearestSupport?: number;
    nearestResistance?: number;
  };

  timestamp?: Date;
}

export interface HistoricalTrendDataSource {
  name: string;
  getTrendAnalysis(symbol: string, assetType: string): Promise<DataSourceResponse<HistoricalTrendData>>;
}

// ============================================================================
// ANALYST RATINGS DATA TYPES
// ============================================================================

export interface AnalystRating {
  firm: string;
  analyst: string;
  rating: 'STRONG_BUY' | 'BUY' | 'HOLD' | 'SELL' | 'STRONG_SELL';
  priceTarget?: number;
  date: Date;
}

export interface AnalystRatingsData {
  symbol: string;
  // Rating breakdown
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
  totalAnalysts: number;

  // Consensus
  consensus: 'STRONG_BUY' | 'BUY' | 'HOLD' | 'SELL' | 'STRONG_SELL';
  consensusScore: number; // -2 to +2 (strong sell to strong buy)

  // Price targets
  priceTargets: {
    low: number;
    mean: number;
    high: number;
    median: number;
    currentPrice: number;
    upsidePotential: number; // percentage
  };

  // Recent ratings
  recentRatings: AnalystRating[];
  recentRatingChanges?: Array<{
    firm: string;
    oldRating: string;
    newRating: string;
    date: Date;
  }>;

  // Trends
  ratingTrend?: 'IMPROVING' | 'DECLINING' | 'STABLE';

  timestamp?: Date;
}

export interface AnalystRatingsDataSource {
  name: string;
  getAnalystRatings(symbol: string): Promise<DataSourceResponse<AnalystRatingsData>>;
}

// ============================================================================
// FUND FLOW DATA TYPES
// ============================================================================

export interface FundFlowData {
  symbol: string;
  period: '1D' | '1W' | '1M' | '3M';

  // Overall flow
  netFlow: number; // Net money flow (positive = inflow)
  flowRate: number; // Flow per unit time

  // Breakdown
  institutionalFlow?: {
    netInflow: number;
    buyVolume: number;
    sellVolume: number;
    sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  };

  retailFlow?: {
    netInflow: number;
    buyVolume: number;
    sellVolume: number;
    sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  };

  // Smart money indicators
  smartMoneyIndex?: number; // 0-100, >50 = smart money buying
  smartMoneyFlow?: number;

  // Divergence
  priceVsFlowDivergence?: boolean; // True if price up but flow down (bearish signal)

  timestamp?: Date;
}

export interface FundFlowDataSource {
  name: string;
  getFundFlow(symbol: string, period: string): Promise<DataSourceResponse<FundFlowData>>;
}

// ============================================================================
// INSTITUTIONAL HOLDINGS DATA TYPES
// ============================================================================

export interface InstitutionalHolder {
  institution: string;
  shares: number;
  value: number; // USD
  percentage: number; // % of float
  change?: number; // Change from previous quarter (shares)
  changePercent?: number; // Change from previous quarter (%)
  dateReported?: Date;
}

export interface InsiderTrade {
  insider: string;
  relation: string; // e.g., "CEO", "CFO", "Director"
  action: 'BUY' | 'SELL';
  shares: number;
  price: number;
  value: number;
  date: Date;
}

export interface InstitutionalHoldingsData {
  symbol: string;
  // Total ownership
  totalInstitutionalOwnership: number; // % of shares outstanding
  totalInstitutions: number;
  totalSharesHeld: number;
  totalValue: number;

  // Top holders
  topHolders: InstitutionalHolder[];

  // Recent changes
  recentChanges?: Array<{
    institution: string;
    oldShares: number;
    newShares: number;
    change: number;
    changePercent: number;
  }>;

  // Insider trading
  insiderTrades?: InsiderTrade[];
  insiderSentiment?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';

  // Trends
  ownershipTrend?: 'INCREASING' | 'DECREASING' | 'STABLE';

  // Last updated
  lastUpdated?: Date;
  asOfDate?: Date; // As of which quarter
}

export interface InstitutionalHoldingsDataSource {
  name: string;
  getInstitutionalHoldings(symbol: string): Promise<DataSourceResponse<InstitutionalHoldingsData>>;
}

// ============================================================================
// DATA SOURCE AGGREGATOR
// ============================================================================

export interface AggregatorConfig<T> {
  sources: Array<{
    source: any; // The actual data source instance
    config: DataSourceConfig;
  }>;
  strategy: 'FIRST_SUCCESS' | 'PRIORITY' | 'COMBINE' | 'MAJORITY_VOTE';
  fallbackOnError?: boolean;
  combineStrategy?: 'AVERAGE' | 'WEIGHTED_AVERAGE' | 'MOST_RECENT' | 'MOST_COMPLETE';
}

export interface DataSourceAggregator<T> {
  addSource(source: any, config: DataSourceConfig): void;
  removeSource(name: string): void;
  getData(...args: any[]): Promise<DataSourceResponse<T>>;
  getCombinedData(...args: any[]): Promise<DataSourceResponse<T>>;
}

// ============================================================================
// DATA SOURCE REGISTRY
// ============================================================================

export interface DataSourceRegistry {
  // Financial data sources
  financialDataSources: Map<string, FinancialDataSource>;
  registerFinancialDataSource(source: FinancialDataSource, config: DataSourceConfig): void;

  // Trend analysis sources
  trendSources: Map<string, HistoricalTrendDataSource>;
  registerTrendSource(source: HistoricalTrendDataSource, config: DataSourceConfig): void;

  // Analyst ratings sources
  analystSources: Map<string, AnalystRatingsDataSource>;
  registerAnalystSource(source: AnalystRatingsDataSource, config: DataSourceConfig): void;

  // Fund flow sources
  fundFlowSources: Map<string, FundFlowDataSource>;
  registerFundFlowSource(source: FundFlowDataSource, config: DataSourceConfig): void;

  // Institutional holdings sources
  institutionalSources: Map<string, InstitutionalHoldingsDataSource>;
  registerInstitutionalSource(source: InstitutionalHoldingsDataSource, config: DataSourceConfig): void;
}

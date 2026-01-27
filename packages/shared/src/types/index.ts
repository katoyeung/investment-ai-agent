// =====================================================
// Common Types for Investment AI Agent
// =====================================================

// Asset Types
export enum AssetType {
  STOCK = "STOCK",
  ETF = "ETF",
  CRYPTO = "CRYPTO",
  OPTION = "OPTION",
  FUTURE = "FUTURE",
  CASH = "CASH",
  MARGIN = "MARGIN",
}

// Currency Types
export enum Currency {
  USD = "USD",
  HKD = "HKD",
  USDT = "USDT",
  EUR = "EUR",
  JPY = "JPY",
  SGD = "SGD",
}

// Broker/Exchange Types
export enum BrokerType {
  BINANCE = "BINANCE",
  OKX = "OKX",
  BITGET = "BITGET",
  IBKR = "IBKR",
  FUTU = "FUTU",
  POLYGON = "POLYGON",
}

// =====================================================
// Position Types
// =====================================================

export interface Position {
  id: string;
  broker: BrokerType;
  assetType: AssetType;
  symbol: string;
  quantity: number;
  avgCost?: number;
  currentPrice?: number;
  currency: Currency;
  marketValue?: number;
  unrealizedPnL?: number;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, string | number | boolean>;
}

export interface Balance {
  currency: Currency;
  available: number;
  locked: number;
  total: number;
}

// =====================================================
// Order Types
// =====================================================

export enum OrderSide {
  BUY = "BUY",
  SELL = "SELL",
}

export enum OrderType {
  MARKET = "MARKET",
  LIMIT = "LIMIT",
  STOP_LOSS = "STOP_LOSS",
  STOP_LIMIT = "STOP_LIMIT",
  TAKE_PROFIT = "TAKE_PROFIT",
}

export enum OrderStatus {
  PENDING = "PENDING",
  OPEN = "OPEN",
  FILLED = "FILLED",
  PARTIALLY_FILLED = "PARTIALLY_FILLED",
  CANCELLED = "CANCELLED",
  REJECTED = "REJECTED",
  EXPIRED = "EXPIRED",
}

export interface Order {
  id: string;
  broker: BrokerType;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  price?: number;
  stopPrice?: number;
  status: OrderStatus;
  filledQuantity?: number;
  avgFillPrice?: number;
  fee?: number;
  createdAt: Date;
  updatedAt: Date;
  filledAt?: Date;
}

export interface OrderRequest {
  broker: BrokerType;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  price?: number;
  stopPrice?: number;
  timeInForce?: "GTC" | "IOC" | "FOK" | "DAY";
}

export interface OrderResult {
  orderId: string;
  status: OrderStatus;
  filledQuantity?: number;
  avgFillPrice?: number;
  fee?: number;
  message?: string;
}

// =====================================================
// Market Data Types
// =====================================================

export interface OHLCV {
  time: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Quote {
  symbol: string;
  price: number;
  bid?: number;
  ask?: number;
  bidSize?: number;
  askSize?: number;
  volume?: number;
  change24h?: number;
  changePercent24h?: number;
  timestamp: Date;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
}

export interface OrderBook {
  symbol: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  timestamp: Date;
}

// =====================================================
// Portfolio Types
// =====================================================

export interface PortfolioSummary {
  totalValue: number;
  totalValueUSD: number;
  totalValueHKD: number;
  totalValueUSDT: number;
  totalPnL: number;
  totalPnLPercent: number;
  positions: Position[];
  balances: Balance[];
  cashValue: number;
  marginUsed?: number;
  buyingPower?: number;
  updatedAt: Date;
}

export interface PortfolioSnapshot {
  time: Date;
  totalValueUSD: number;
  totalValueHKD: number;
  totalValueUSDT: number;
  positionCount: number;
  riskMetrics: RiskMetrics;
}

// =====================================================
// Risk Types
// =====================================================

export interface RiskMetrics {
  var95: number; // Value at Risk at 95% confidence
  var99: number; // Value at Risk at 99% confidence
  cvar95: number; // Conditional VaR
  maxDrawdown: number;
  maxDrawdownPercent: number;
  volatility: number;
  beta?: number;
}

export interface CorrelationPair {
  assetA: string;
  assetB: string;
  correlation: number;
  calculatedAt: Date;
}

export interface RiskLimits {
  maxPositionPct: number;
  maxSectorExposure: number;
  maxSingleBrokerExposure: number;
  maxCorrelatedExposure: number;
  minLiquidityScore: number;
  maxDrawdownThreshold: number;
}

// =====================================================
// Investment Idea Types
// =====================================================

export enum IdeaType {
  NEW_POSITION = "NEW_POSITION",
  ADJUST_POSITION = "ADJUST_POSITION",
  TAKE_PROFIT = "TAKE_PROFIT",
  CUT_LOSS = "CUT_LOSS",
  REBALANCE = "REBALANCE",
}

export enum IdeaStatus {
  PENDING = "PENDING",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
  EXECUTED = "EXECUTED",
  EXPIRED = "EXPIRED",
}

export enum Urgency {
  HIGH = "HIGH",
  MEDIUM = "MEDIUM",
  LOW = "LOW",
}

export interface InvestmentIdea {
  id: string;
  agentVersion: string;
  ideaType: IdeaType;
  symbol: string;
  action: OrderSide;
  quantity: number;
  entryPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  reasoning: string;
  confidence: number; // 0-1
  riskRewardRatio?: number;
  urgency: Urgency;
  status: IdeaStatus;
  userDecision?: string;
  actualOutcome?: number; // P&L if executed
  createdAt: Date;
  expiresAt: Date;
  executedAt?: Date;
}

// =====================================================
// LLM Types
// =====================================================

export interface LLMProvider {
  id: string;
  name: string;
  type: "openai" | "anthropic" | "ollama" | "custom";
  apiEndpoint: string;
  authConfig: Record<string, string>;
  isActive: boolean;
  rateLimitRpm: number;
}

export interface LLMModel {
  id: string;
  providerId: string;
  modelName: string;
  contextWindow: number;
  inputCostPer1k: number;
  outputCostPer1k: number;
  capabilities: {
    streaming: boolean;
    functionCalling: boolean;
    vision: boolean;
  };
  isAvailable: boolean;
}

export interface LLMMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMRequest {
  model: string;
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  responseSchema?: Record<string, any>; // JSON schema for structured output
  // functions?: FunctionCall[];
}

export interface LLMResponse {
  content: string;
  functionCall?: {
    name: string;
    arguments: Record<string, unknown>;
  };
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

// =====================================================
// Notification Types
// =====================================================

export enum NotificationType {
  INVESTMENT_IDEA = "INVESTMENT_IDEA",
  RISK_ALERT = "RISK_ALERT",
  POSITION_UPDATE = "POSITION_UPDATE",
  DAILY_SUMMARY = "DAILY_SUMMARY",
  EXECUTION_CONFIRMATION = "EXECUTION_CONFIRMATION",
  SYSTEM_HEALTH = "SYSTEM_HEALTH",
}

export enum NotificationChannel {
  WEB = "WEB",
  TELEGRAM = "TELEGRAM",
  EMAIL = "EMAIL",
}

export interface Notification {
  id: string;
  type: NotificationType;
  channel: NotificationChannel;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  status: "PENDING" | "SENT" | "FAILED";
  sentAt?: Date;
  readAt?: Date;
  acknowledgedAt?: Date;
  createdAt: Date;
}

// =====================================================
// Backtesting Types
// =====================================================

export interface BacktestStrategy {
  id: string;
  name: string;
  description: string;
  entryConditions: Record<string, unknown>;
  exitConditions: Record<string, unknown>;
  positionSizingRules: Record<string, unknown>;
  stopLossPct?: number;
  takeProfitPct?: number;
  createdAt: Date;
}

export interface BacktestConfig {
  strategyId: string;
  symbols: string[];
  startDate: Date;
  endDate: Date;
  initialCapital: number;
  commissionRate: number;
  slippageModel: "fixed" | "percentage" | "realistic";
  slippageValue?: number;
}

export interface BacktestResult {
  id: string;
  strategyId: string;
  startDate: Date;
  endDate: Date;
  initialCapital: number;
  finalCapital: number;
  totalReturn: number;
  totalReturnPercent: number;
  maxDrawdown: number;
  maxDrawdownDuration: number; // days
  sharpeRatio: number;
  sortinoRatio: number;
  winRate: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  equityCurve: Array<{ date: Date; value: number }>;
  tradeHistory: Array<{
    symbol: string;
    entryDate: Date;
    exitDate: Date;
    entryPrice: number;
    exitPrice: number;
    quantity: number;
    pnl: number;
  }>;
  createdAt: Date;
}

// =====================================================
// Technical Analysis Types
// =====================================================

export interface TechnicalIndicator {
  symbol: string;
  timeframe: string;
  timestamp: Date;
  indicators: {
    rsi?: number;
    macd?: {
      value: number;
      signal: number;
      histogram: number;
    };
    sma?: Record<string, number>; // { "20": value, "50": value }
    ema?: Record<string, number>;
    bollingerBands?: {
      upper: number;
      middle: number;
      lower: number;
    };
    stoch?: {
      k: number;
      d: number;
    };
  };
}

// =====================================================
// Sentiment Types
// =====================================================

export interface SentimentSignal {
  time: Date;
  asset: string;
  source: "news" | "social" | "analyst" | "options";
  sentimentScore: number; // -1 to 1
  confidence: number; // 0 to 1
  volume?: number;
  trending: boolean;
}

// =====================================================
// On-Chain Metrics (Crypto)
// =====================================================

export interface OnChainMetric {
  time: Date;
  token: string;
  metricName: string;
  value: number;
}

export enum OnChainMetricType {
  NVT_RATIO = "NVT_RATIO",
  ACTIVE_ADDRESSES = "ACTIVE_ADDRESSES",
  EXCHANGE_FLOW = "EXCHANGE_FLOW",
  MVRV = "MVRV",
  HASH_RATE = "HASH_RATE",
  WHALE_ACTIVITY = "WHALE_ACTIVITY",
}

// =====================================================
// Options Flow Types
// =====================================================

export interface OptionsFlow {
  time: Date;
  symbol: string;
  tradeType: "call" | "put";
  direction: "buy" | "sell";
  volume: number;
  price: number;
  iv: number; // Implied volatility
  strike: number;
  expiration: Date;
  unusual: boolean;
}

// =====================================================
// Broker Connector Interface
// =====================================================

export interface BrokerConnector {
  // Authentication
  connect(credentials: Record<string, string>): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;

  // Account Data
  getAccountBalance(): Promise<Balance[]>;
  getOpenPositions(): Promise<Position[]>;
  getOrderHistory(options?: { limit?: number; symbol?: string }): Promise<Order[]>;

  // Trading
  placeOrder(order: OrderRequest): Promise<OrderResult>;
  cancelOrder(orderId: string): Promise<boolean>;
  modifyOrder(orderId: string, changes: Partial<OrderRequest>): Promise<OrderResult>;

  // Market Data
  subscribeToPrices(symbols: string[], callback: (quote: Quote) => void): void;
  unsubscribeFromPrices(symbols: string[]): void;
  getCurrentPrice(symbol: string): Promise<number>;

  // Historical Data
  getHistoricalData(
    symbol: string,
    timeframe: string,
    start: Date,
    end: Date
  ): Promise<OHLCV[]>;
}

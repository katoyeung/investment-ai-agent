// =====================================================
// Formatting Utilities
// =====================================================

/**
 * Format currency with symbol and decimals
 */
export function formatCurrency(
  amount: number,
  currency: string = "USD",
  decimals: number = 2
): string {
  const symbols: Record<string, string> = {
    USD: "$",
    HKD: "HK$",
    USDT: "₮",
    EUR: "€",
    JPY: "¥",
    SGD: "S$",
  };

  const symbol = symbols[currency] || currency;
  return `${symbol}${amount.toFixed(decimals)}`;
}

/**
 * Format percentage
 */
export function formatPercent(value: number, decimals: number = 2): string {
  const sign = value >= 0 ? "+" : "";
  return `${sign}${value.toFixed(decimals)}%`;
}

/**
 * Format number with thousands separator
 */
export function formatNumber(value: number, decimals: number = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

// =====================================================
// Date Utilities
// =====================================================

/**
 * Get start of day in UTC
 */
export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/**
 * Get end of day in UTC
 */
export function endOfDay(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

/**
 * Get timestamp in seconds
 */
export function toTimestamp(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

/**
 * Get timestamp in milliseconds
 */
export function toTimestampMs(date: Date): number {
  return date.getTime();
}

// =====================================================
// Calculation Utilities
// =====================================================

/**
 * Calculate percentage change
 */
export function percentChange(from: number, to: number): number {
  if (from === 0) return 0;
  return ((to - from) / from) * 100;
}

/**
 * Calculate weighted average
 */
export function weightedAverage(values: number[], weights: number[]): number {
  if (values.length !== weights.length) {
    throw new Error("Values and weights must have the same length");
  }
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight === 0) return 0;
  return values.reduce((sum, v, i) => sum + v * weights[i], 0) / totalWeight;
}

/**
 * Calculate standard deviation
 */
export function standardDeviation(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const squaredDiffs = values.map((v) => Math.pow(v - mean, 2));
  return Math.sqrt(squaredDiffs.reduce((sum, v) => sum + v, 0) / values.length);
}

/**
 * Calculate correlation coefficient (Pearson)
 */
export function correlation(x: number[], y: number[]): number {
  if (x.length !== y.length || x.length === 0) return 0;

  const n = x.length;
  const sumX = x.reduce((a, b) => a + b, 0);
  const sumY = y.reduce((a, b) => a + b, 0);
  const sumXY = x.reduce((sum, xi, i) => sum + xi * y[i], 0);
  const sumX2 = x.reduce((sum, xi) => sum + xi * xi, 0);
  const sumY2 = y.reduce((sum, yi) => sum + yi * yi, 0);

  const numerator = n * sumXY - sumX * sumY;
  const denominator = Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY));

  return denominator === 0 ? 0 : numerator / denominator;
}

/**
 * Calculate Sharpe Ratio
 */
export function sharpeRatio(
  returns: number[],
  riskFreeRate: number = 0
): number {
  const avgReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;
  const stdDev = standardDeviation(returns);
  if (stdDev === 0) return 0;
  return (avgReturn - riskFreeRate) / stdDev;
}

/**
 * Calculate Maximum Drawdown
 */
export function maxDrawdown(equityCurve: number[]): {
  maxDrawdown: number;
  maxDrawdownPercent: number;
  peakIndex: number;
  troughIndex: number;
} {
  if (equityCurve.length === 0) {
    return { maxDrawdown: 0, maxDrawdownPercent: 0, peakIndex: 0, troughIndex: 0 };
  }

  let peak = equityCurve[0];
  let maxDD = 0;
  let peakIdx = 0;
  let troughIdx = 0;

  for (let i = 1; i < equityCurve.length; i++) {
    if (equityCurve[i] > peak) {
      peak = equityCurve[i];
      peakIdx = i;
    }
    const drawdown = (peak - equityCurve[i]) / peak;
    if (drawdown > maxDD) {
      maxDD = drawdown;
      troughIdx = i;
    }
  }

  return {
    maxDrawdown: peak * maxDD,
    maxDrawdownPercent: maxDD * 100,
    peakIndex: peakIdx,
    troughIndex: troughIdx,
  };
}

// =====================================================
// Validation Utilities
// =====================================================

/**
 * Validate symbol format
 */
export function isValidSymbol(symbol: string): boolean {
  // Basic validation - adjust based on your needs
  return /^[A-Z0-9/\-_]+$/.test(symbol.toUpperCase());
}

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Sanitize string for logging
 */
export function sanitizeForLogging(str: string): string {
  // Remove potential sensitive data patterns
  return str
    .replace(/api[_-]?key["']?\s*[:=]\s*["']?[^"'\s]+/gi, "api_key=***")
    .replace(/secret["']?\s*[:=]\s*["']?[^"'\s]+/gi, "secret=***")
    .replace(/token["']?\s*[:=]\s*["']?[^"'\s]+/gi, "token=***")
    .replace(/password["']?\s*[:=]\s*["']?[^"'\s]+/gi, "password=***");
}

// =====================================================
// Array Utilities
// =====================================================

/**
 * Chunk array into smaller arrays
 */
export function chunk<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

/**
 * Remove duplicates from array
 */
export function unique<T>(array: T[]): T[] {
  return Array.from(new Set(array));
}

/**
 * Group array by key
 */
export function groupBy<T>(array: T[], keyFn: (item: T) => string): Record<string, T[]> {
  return array.reduce((groups, item) => {
    const key = keyFn(item);
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
    return groups;
  }, {} as Record<string, T[]>);
}

// =====================================================
// Retry Utilities
// =====================================================

/**
 * Sleep for specified milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry function with exponential backoff
 */
export async function retry<T>(
  fn: () => Promise<T>,
  options: {
    maxAttempts?: number;
    initialDelay?: number;
    maxDelay?: number;
    backoffMultiplier?: number;
    onRetry?: (attempt: number, error: Error) => void;
  } = {}
): Promise<T> {
  const {
    maxAttempts = 3,
    initialDelay = 1000,
    maxDelay = 30000,
    backoffMultiplier = 2,
    onRetry,
  } = options;

  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      if (attempt === maxAttempts) break;

      const delay = Math.min(initialDelay * Math.pow(backoffMultiplier, attempt - 1), maxDelay);
      onRetry?.(attempt, lastError);
      await sleep(delay);
    }
  }

  throw lastError;
}


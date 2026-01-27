// =====================================================
// Technical Analysis Indicators
// =====================================================

export interface IndicatorResult {
  time: Date;
  value: number;
}

export interface RSIResult extends IndicatorResult {
  overbought?: boolean;
  oversold?: boolean;
}

export interface MACDResult {
  time: Date;
  macd: number;
  signal: number;
  histogram: number;
}

export interface BollingerBandsResult {
  time: Date;
  upper: number;
  middle: number;
  lower: number;
  bandwidth?: number;
}

// =====================================================
// Simple Moving Average (SMA)
// =====================================================

export function SMA(values: number[], period: number): number[] {
  const result: number[] = [];

  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += values[i - j];
    }
    result.push(sum / period);
  }

  return result;
}

export function calculateSMA(prices: number[], period: number): IndicatorResult[] {
  const sma = SMA(prices, period);
  return sma.map((value, i) => ({
    time: new Date(),
    value,
  }));
}

// =====================================================
// Exponential Moving Average (EMA)
// =====================================================

export function EMA(values: number[], period: number): number[] {
  const result: number[] = [];
  const multiplier = 2 / (period + 1);

  // Start with SMA for first value
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result.push(ema);

  for (let i = period; i < values.length; i++) {
    ema = (values[i] - ema) * multiplier + ema;
    result.push(ema);
  }

  return result;
}

export function calculateEMA(prices: number[], period: number): IndicatorResult[] {
  const ema = EMA(prices, period);
  return ema.map((value) => ({
    time: new Date(),
    value,
  }));
}

// =====================================================
// Relative Strength Index (RSI)
// =====================================================

export function RSI(values: number[], period: number = 14): number[] {
  const result: number[] = [];

  if (values.length < period + 1) {
    return result;
  }

  let gains = 0;
  let losses = 0;

  // Calculate initial average gain/loss
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) {
      gains += change;
    } else {
      losses -= change;
    }
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  // Calculate RSI
  for (let i = period; i < values.length; i++) {
    const change = values[i] - values[i - 1];

    if (change > 0) {
      avgGain = (avgGain * (period - 1) + change) / period;
      avgLoss = (avgLoss * (period - 1)) / period;
    } else {
      avgGain = (avgGain * (period - 1)) / period;
      avgLoss = (avgLoss * (period - 1) - change) / period;
    }

    const rs = avgGain / avgLoss;
    const rsi = 100 - 100 / (1 + rs);
    result.push(rsi);
  }

  return result;
}

export function calculateRSI(prices: number[], period: number = 14): RSIResult[] {
  const rsi = RSI(prices, period);
  return rsi.map((value) => ({
    time: new Date(),
    value,
    overbought: value > 70,
    oversold: value < 30,
  }));
}

// =====================================================
// Moving Average Convergence Divergence (MACD)
// =====================================================

export interface MACDConfig {
  fastPeriod?: number;
  slowPeriod?: number;
  signalPeriod?: number;
}

export function MACD(values: number[], config: MACDConfig = {}): MACDResult[] {
  const { fastPeriod = 12, slowPeriod = 26, signalPeriod = 9 } = config;

  const emaFast = EMA(values, fastPeriod);
  const emaSlow = EMA(values, slowPeriod);

  const macdLine: number[] = [];
  const startIndex = slowPeriod - fastPeriod;

  for (let i = 0; i < emaSlow.length; i++) {
    macdLine.push(emaFast[i + startIndex] - emaSlow[i]);
  }

  const signalLine = EMA(macdLine, signalPeriod);

  const result: MACDResult[] = [];
  for (let i = 0; i < macdLine.length; i++) {
    result.push({
      time: new Date(),
      macd: macdLine[i],
      signal: signalLine[i] || 0,
      histogram: macdLine[i] - (signalLine[i] || 0),
    });
  }

  return result;
}

// =====================================================
// Bollinger Bands
// =====================================================

export interface BollingerBandsConfig {
  period?: number;
  stdDev?: number;
}

export function BollingerBands(values: number[], config: BollingerBandsConfig = {}): BollingerBandsResult[] {
  const { period = 20, stdDev = 2 } = config;

  const sma = SMA(values, period);
  const result: BollingerBandsResult[] = [];

  for (let i = 0; i < sma.length; i++) {
    const slice = values.slice(i, i + period);
    const mean = sma[i];
    const variance = slice.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / period;
    const std = Math.sqrt(variance);

    result.push({
      time: new Date(),
      upper: mean + stdDev * std,
      middle: mean,
      lower: mean - stdDev * std,
      bandwidth: (2 * stdDev * std) / mean,
    });
  }

  return result;
}

// =====================================================
// Stochastic Oscillator
// =====================================================

export interface StochasticResult {
  time: Date;
  k: number;
  d: number;
}

export function Stochastic(
  highs: number[],
  lows: number[],
  closes: number[],
  kPeriod: number = 14,
  dPeriod: number = 3
): StochasticResult[] {
  const result: StochasticResult[] = [];

  for (let i = kPeriod - 1; i < closes.length; i++) {
    const highSlice = highs.slice(i - kPeriod + 1, i + 1);
    const lowSlice = lows.slice(i - kPeriod + 1, i + 1);

    const highestHigh = Math.max(...highSlice);
    const lowestLow = Math.min(...lowSlice);

    const k =
      ((closes[i] - lowestLow) / (highestHigh - lowestLow)) * 100;
    result.push({ time: new Date(), k, d: 0 });
  }

  // Calculate %D (SMA of %K)
  for (let i = dPeriod - 1; i < result.length; i++) {
    let sum = 0;
    for (let j = 0; j < dPeriod; j++) {
      sum += result[i - j].k;
    }
    result[i].d = sum / dPeriod;
  }

  return result;
}

// =====================================================
// Average True Range (ATR)
// =====================================================

export function ATR(
  highs: number[],
  lows: number[],
  closes: number[],
  period: number = 14
): number[] {
  const trueRanges: number[] = [];

  for (let i = 1; i < highs.length; i++) {
    const tr = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1])
    );
    trueRanges.push(tr);
  }

  // Use RMA (Wilder's smoothing) for ATR
  const atr: number[] = [];
  let atrValue = trueRanges.slice(0, period).reduce((a, b) => a + b, 0) / period;
  atr.push(atrValue);

  for (let i = period; i < trueRanges.length; i++) {
    atrValue = (atrValue * (period - 1) + trueRanges[i]) / period;
    atr.push(atrValue);
  }

  return atr;
}

// =====================================================
// Volume Indicators
// =====================================================

export interface VWAPResult {
  time: Date;
  vwap: number;
}

export function VWAP(
  highs: number[],
  lows: number[],
  closes: number[],
  volumes: number[]
): VWAPResult[] {
  const result: VWAPResult[] = [];
  let cumVolume = 0;
  let cumVolumePrice = 0;

  for (let i = 0; i < closes.length; i++) {
    const typicalPrice = (highs[i] + lows[i] + closes[i]) / 3;
    cumVolumePrice += typicalPrice * volumes[i];
    cumVolume += volumes[i];

    result.push({
      time: new Date(),
      vwap: cumVolumePrice / cumVolume,
    });
  }

  return result;
}

export interface OBVResult {
  time: Date;
  obv: number;
}

export function OBV(closes: number[], volumes: number[]): OBVResult[] {
  const result: OBVResult[] = [];
  let obv = 0;

  for (let i = 0; i < closes.length; i++) {
    if (i > 0) {
      if (closes[i] > closes[i - 1]) {
        obv += volumes[i];
      } else if (closes[i] < closes[i - 1]) {
        obv -= volumes[i];
      }
    }

    result.push({ time: new Date(), obv });
  }

  return result;
}

// =====================================================
// Pivot Points
// =====================================================

export interface PivotPoints {
  pivot: number;
  r1: number;
  r2: number;
  r3: number;
  s1: number;
  s2: number;
  s3: number;
}

export function calculatePivotPoints(
  high: number,
  low: number,
  close: number
): PivotPoints {
  const pivot = (high + low + close) / 3;
  const r1 = 2 * pivot - low;
  const s1 = 2 * pivot - high;
  const r2 = pivot + (r1 - s1);
  const s2 = pivot - (r1 - s1);
  const r3 = high + 2 * (pivot - low);
  const s3 = low - 2 * (high - pivot);

  return { pivot, r1, r2, r3, s1, s2, s3 };
}

// =====================================================
// Fibonacci Retracements
// =====================================================

export interface FibonacciLevels {
  high: number;
  low: number;
  levels: {
    level: number;
    price: number;
    percent: string;
  }[];
}

export function calculateFibonacciRetracement(
  high: number,
  low: number
): FibonacciLevels {
  const diff = high - low;

  const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].map((level) => ({
    level: high - diff * level,
    price: high - diff * level,
    percent: (level * 100).toFixed(1) + "%",
  }));

  return { high, low, levels };
}

// =====================================================
// Support & Resistance
// =====================================================

export interface SupportResistanceLevel {
  price: number;
  strength: number;
  type: "support" | "resistance";
}

export function findSupportResistance(
  highs: number[],
  lows: number[],
  lookback: number = 20,
  tolerance: number = 0.005
): SupportResistanceLevel[] {
  const levels: SupportResistanceLevel[] = [];

  // Find potential resistance levels (local highs)
  for (let i = lookback; i < highs.length - lookback; i++) {
    const current = highs[i];
    let isHigh = true;

    for (let j = i - lookback; j <= i + lookback; j++) {
      if (j !== i && highs[j] >= current) {
        isHigh = false;
        break;
      }
    }

    if (isHigh) {
      levels.push({ price: current, strength: 1, type: "resistance" });
    }
  }

  // Find potential support levels (local lows)
  for (let i = lookback; i < lows.length - lookback; i++) {
    const current = lows[i];
    let isLow = true;

    for (let j = i - lookback; j <= i + lookback; j++) {
      if (j !== i && lows[j] <= current) {
        isLow = false;
        break;
      }
    }

    if (isLow) {
      levels.push({ price: current, strength: 1, type: "support" });
    }
  }

  // Cluster nearby levels
  const clustered = clusterLevels(levels, tolerance);

  return clustered;
}

function clusterLevels(
  levels: SupportResistanceLevel[],
  tolerance: number
): SupportResistanceLevel[] {
  if (levels.length === 0) return [];

  const sorted = [...levels].sort((a, b) => a.price - b.price);
  const clustered: SupportResistanceLevel[] = [];
  let current = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const diff = Math.abs(sorted[i].price - current.price) / current.price;

    if (diff <= tolerance) {
      current.strength++;
      current.price = (current.price + sorted[i].price) / 2;
    } else {
      clustered.push(current);
      current = sorted[i];
    }
  }

  clustered.push(current);

  return clustered.sort((a, b) => b.strength - a.strength);
}

// =====================================================
// Export all
// =====================================================

// export * from "./types";

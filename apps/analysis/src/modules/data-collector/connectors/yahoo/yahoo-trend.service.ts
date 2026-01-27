/**
 * Yahoo Finance Data Source - Historical Trend Analysis Implementation
 * Analyzes historical price data to identify trends, support/resistance, and patterns
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  HistoricalTrendData,
  HistoricalTrendDataSource,
  DataSourceResponse,
  TrendDirection,
  TrendAnalysisSupportResistance,
} from '@investment-ai/shared';
import { FibonacciCalculator } from '../polygon/fibonacci.service';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

const YAHOO_FINANCE_BASE_URL = 'https://query1.finance.yahoo.com';

interface Candle {
  date: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  adjClose?: number;
}

@Injectable()
export class YahooTrendDataSource implements HistoricalTrendDataSource {
  name = 'yahoo-trend';
  private readonly logger = new Logger(YahooTrendDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator
  ) {}

  async getTrendAnalysis(
    symbol: string,
    assetType: string = 'STOCK'
  ): Promise<DataSourceResponse<HistoricalTrendData>> {
    try {
      // Use retry orchestrator for resilient fetching
      const result = await this.retryOrchestrator.executeWithRetry(
        'yahoo',
        'getTrendAnalysis',
        () => this.fetchTrendAnalysis(symbol, assetType),
        { maxAttempts: 3, baseDelayMs: 2000 },
        symbol
      );

      return {
        success: true,
        data: result,
        source: this.name,
        timestamp: new Date(),
        cached: false,
      };
    } catch (error: any) {
      this.logger.error(`Failed to fetch trend analysis for ${symbol} from Yahoo: ${error.message}`);
      return {
        success: false,
        source: this.name,
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Actual implementation of fetching from Yahoo API
   * Extracted to be used with retry orchestrator
   */
  private async fetchTrendAnalysis(
    symbol: string,
    assetType: string
  ): Promise<HistoricalTrendData> {
    // Fetch historical data for different timeframes
    const [candles1M, candles3M, candles6M, candles1Y] = await Promise.all([
      this.fetchCandles(symbol, '1mo', 'daily'),
      this.fetchCandles(symbol, '3mo', 'daily'),
      this.fetchCandles(symbol, '6mo', 'daily'),
      this.fetchCandles(symbol, '1y', 'daily'),
    ]);

    if (candles1Y.length === 0) {
      throw new Error('No historical data available from Yahoo Finance');
    }

    return this.analyzeTrends(symbol, {
      '1M': candles1M,
      '3M': candles3M,
      '6M': candles6M,
      '1Y': candles1Y,
    });
  }

  private async fetchCandles(
    symbol: string,
    range: string,
    interval: string
  ): Promise<Candle[]> {
    try {
      const url = `${YAHOO_FINANCE_BASE_URL}/v8/finance/chart/${symbol}?interval=${interval}&range=${range}`;

      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });

      if (!response.ok) {
        return [];
      }

      const chartData = await response.json() as any;
      const result = chartData.chart?.result?.[0];

      if (!result) {
        return [];
      }

      const quotes = result.indicators?.quote?.[0];
      const timestamps = result.timestamp || [];

      return timestamps.map((ts: number, i: number) => ({
        date: new Date(ts * 1000),
        open: quotes.open?.[i] || 0,
        high: quotes.high?.[i] || 0,
        low: quotes.low?.[i] || 0,
        close: quotes.close?.[i] || 0,
        volume: quotes.volume?.[i] || 0,
        adjClose: quotes.adjClose?.[i],
      })).filter((c: Candle) => c.close > 0);
    } catch (error) {
      return [];
    }
  }

  private analyzeTrends(
    symbol: string,
    timeframeData: Record<string, Candle[]>
  ): HistoricalTrendData {
    const candles1Y = timeframeData['1Y'];

    // Calculate 52-week stats
    const allHighs = candles1Y.map((c) => c.high);
    const allLows = candles1Y.map((c) => c.low);
    const week52High = Math.max(...allHighs);
    const week52Low = Math.min(...allLows);
    const currentPrice = candles1Y[candles1Y.length - 1].close;
    const distanceFrom52wHigh = ((currentPrice - week52High) / week52High) * 100;
    const distanceFrom52wLow = ((currentPrice - week52Low) / week52Low) * 100;

    // Analyze trends by timeframe
    const trends = [
      this.calculateTrend(candles1Y, '1Y'),
      this.calculateTrend(timeframeData['6M'], '6M'),
      this.calculateTrend(timeframeData['3M'], '3M'),
      this.calculateTrend(timeframeData['1M'], '1M'),
    ];

    // Calculate support/resistance levels
    const { supportLevels, resistanceLevels } = this.calculateSupportResistance(candles1Y);

    // Detect patterns
    const patterns = this.detectPatterns(candles1Y);

    // Calculate MA trends
    const maTrends = this.calculateMATrends(candles1Y, currentPrice);

    // Calculate Fibonacci levels (if we have enough data)
    let fibonacci: any = undefined;
    try {
      if (candles1Y.length >= 20) {
        const closes = candles1Y.map((c) => c.close);
        const dates = candles1Y.map((c) => c.date);
        const fibAnalysis = FibonacciCalculator.analyze(symbol, closes, dates, currentPrice);
        fibonacci = fibAnalysis;
      }
    } catch (error) {
      // Fibonacci analysis failed, continue without it
      console.debug(`Fibonacci analysis failed for ${symbol}:`, error);
    }

    return {
      symbol,
      trends,
      supportLevels,
      resistanceLevels,
      patterns,
      week52High,
      week52Low,
      distanceFrom52wHigh,
      distanceFrom52wLow,
      maTrends,
      fibonacci,
      timestamp: new Date(),
    };
  }

  private calculateTrend(candles: Candle[], timeframe: string): HistoricalTrendData['trends'][0] {
    if (candles.length < 2) {
      return {
        timeframe: timeframe as any,
        direction: { direction: 'SIDEWAYS', strength: 0, duration: '0' },
        startPrice: 0,
        endPrice: 0,
        changePercent: 0,
        volatility: 0,
      };
    }

    const startPrice = candles[0].close;
    const endPrice = candles[candles.length - 1].close;
    const changePercent = ((endPrice - startPrice) / startPrice) * 100;

    // Calculate volatility (standard deviation of returns)
    const returns = [];
    for (let i = 1; i < candles.length; i++) {
      returns.push((candles[i].close - candles[i - 1].close) / candles[i - 1].close);
    }
    const meanReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - meanReturn, 2), 0) / returns.length;
    const volatility = Math.sqrt(variance) * 100; // As percentage

    // Determine trend direction
    let direction: 'UP' | 'DOWN' | 'SIDEWAYS' = 'SIDEWAYS';
    let strength = 50;

    // Use linear regression to determine trend
    const n = candles.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += candles[i].close;
      sumXY += i * candles[i].close;
      sumX2 += i * i;
    }
    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const slopePercent = (slope / startPrice) * 100;

    if (slopePercent > 0.5) {
      direction = 'UP';
      strength = Math.min(100, Math.abs(slopePercent) * 20);
    } else if (slopePercent < -0.5) {
      direction = 'DOWN';
      strength = Math.min(100, Math.abs(slopePercent) * 20);
    }

    // Calculate duration
    const daysDiff = Math.floor((candles[candles.length - 1].date.getTime() - candles[0].date.getTime()) / (1000 * 60 * 60 * 24));
    let duration = `${daysDiff} days`;
    if (daysDiff >= 30) duration = `${Math.floor(daysDiff / 30)} months`;
    if (daysDiff >= 365) duration = `${Math.floor(daysDiff / 365)} year`;

    return {
      timeframe: timeframe as any,
      direction: {
        direction,
        strength: Math.round(strength),
        duration,
      },
      startPrice,
      endPrice,
      changePercent: Math.round(changePercent * 100) / 100,
      volatility: Math.round(volatility * 100) / 100,
    };
  }

  private calculateSupportResistance(candles: Candle[]): {
    supportLevels: TrendAnalysisSupportResistance[];
    resistanceLevels: TrendAnalysisSupportResistance[];
  } {
    const lookback = 20; // Look at last 20 candles
    const recentCandles = candles.slice(-lookback);
    const allLows = recentCandles.map((c) => c.low);
    const allHighs = recentCandles.map((c) => c.high);

    // Find pivot points for support
    const supportLevels: TrendAnalysisSupportResistance[] = [];
    const resistanceLevels: TrendAnalysisSupportResistance[] = [];

    // Group similar prices
    const lowGroups = this.groupSimilarPrices(allLows, 0.02); // 2% tolerance
    const highGroups = this.groupSimilarPrices(allHighs, 0.02);

    // Calculate support levels
    for (const [price, touches] of Object.entries(lowGroups)) {
      const level = parseFloat(price);
      if (touches >= 2) {
        supportLevels.push({
          level,
          type: 'SUPPORT',
          strength: Math.min(100, touches * 15),
          touches,
        });
      }
    }

    // Calculate resistance levels
    for (const [price, touches] of Object.entries(highGroups)) {
      const level = parseFloat(price);
      if (touches >= 2) {
        resistanceLevels.push({
          level,
          type: 'RESISTANCE',
          strength: Math.min(100, touches * 15),
          touches,
        });
      }
    }

    // Sort by strength and take top 5
    supportLevels.sort((a, b) => b.strength - a.strength);
    resistanceLevels.sort((a, b) => b.strength - a.strength);

    return {
      supportLevels: supportLevels.slice(0, 5),
      resistanceLevels: resistanceLevels.slice(0, 5),
    };
  }

  private groupSimilarPrices(prices: number[], tolerance: number): Record<string, number> {
    const groups: Record<string, number> = {};
    const sortedPrices = [...prices].sort((a, b) => a - b);

    for (const price of sortedPrices) {
      let matched = false;
      for (const key of Object.keys(groups)) {
        const groupPrice = parseFloat(key);
        if (Math.abs(price - groupPrice) / groupPrice <= tolerance) {
          groups[key]++;
          matched = true;
          break;
        }
      }
      if (!matched) {
        groups[price.toFixed(2)] = 1;
      }
    }

    return groups;
  }

  private detectPatterns(candles: Candle[]): Array<{
    name: string;
    type: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    confidence: number;
    timeframe: string;
  }> {
    const patterns = [];
    const recent = candles.slice(-20);

    // Double Bottom Detection
    const lows = recent.map((c) => c.low);
    const minLow = Math.min(...lows);
    const minIndices = lows
      .map((low, i) => (low === minLow ? i : -1))
      .filter((i) => i >= 0);

    if (minIndices.length >= 2) {
      const firstLow = minIndices[0];
      const secondLow = minIndices[minIndices.length - 1];
      const priceBetween = recent.slice(firstLow + 1, secondLow);
      const highsBetween = priceBetween.map((c) => c.high);
      const highBetween = Math.max(...highsBetween);

      if (Math.abs(lows[firstLow] - lows[secondLow]) / lows[firstLow] < 0.02) {
        patterns.push({
          name: 'Double Bottom',
          type: 'BULLISH' as const,
          confidence: 75,
          timeframe: '1-3 months',
        });
      }
    }

    // Double Top Detection
    const highs = recent.map((c) => c.high);
    const maxHigh = Math.max(...highs);
    const maxIndices = highs
      .map((high, i) => (high === maxHigh ? i : -1))
      .filter((i) => i >= 0);

    if (maxIndices.length >= 2) {
      const firstHigh = maxIndices[0];
      const secondHigh = maxIndices[maxIndices.length - 1];
      const priceBetween = recent.slice(firstHigh + 1, secondHigh);
      const lowsBetween = priceBetween.map((c) => c.low);
      const lowBetween = Math.min(...lowsBetween);

      if (Math.abs(highs[firstHigh] - highs[secondHigh]) / highs[firstHigh] < 0.02) {
        patterns.push({
          name: 'Double Top',
          type: 'BEARISH' as const,
          confidence: 75,
          timeframe: '1-3 months',
        });
      }
    }

    // Ascending Triangle
    const lowerHighs = this.calculateSlope(highs.slice(-10));
    const higherLows = this.calculateSlope(lows.slice(-10));
    if (lowerHighs < 0 && higherLows > 0) {
      patterns.push({
        name: 'Ascending Triangle',
        type: 'BULLISH' as const,
        confidence: 70,
        timeframe: '1-2 months',
      });
    }

    return patterns.slice(0, 3);
  }

  private calculateSlope(values: number[]): number {
    const n = values.length;
    if (n < 2) return 0;

    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += values[i];
      sumXY += i * values[i];
      sumX2 += i * i;
    }

    return (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
  }

  private calculateMATrends(candles: Candle[], currentPrice: number): HistoricalTrendData['maTrends'] {
    // Simple MA calculation
    const getMA = (period: number): number | null => {
      if (candles.length < period) return null;
      const sum = candles.slice(-period).reduce((s, c) => s + c.close, 0);
      return sum / period;
    };

    const ma5 = getMA(5);
    const ma10 = getMA(10);
    const ma20 = getMA(20);
    const ma50 = getMA(50);
    const ma200 = getMA(200);

    const getTrend = (ma: number | null): 'ABOVE' | 'BELOW' | 'NEUTRAL' => {
      if (ma === null) return 'NEUTRAL';
      const diff = ((currentPrice - ma) / ma) * 100;
      if (diff > 1) return 'ABOVE';
      if (diff < -1) return 'BELOW';
      return 'NEUTRAL';
    };

    return {
      ma5: getTrend(ma5),
      ma10: getTrend(ma10),
      ma20: getTrend(ma20),
      ma50: getTrend(ma50),
      ma200: getTrend(ma200),
    };
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string, assetType?: string): Promise<DataSourceResponse<HistoricalTrendData>> {
    return this.getTrendAnalysis(symbol, assetType || 'STOCK');
  }
}

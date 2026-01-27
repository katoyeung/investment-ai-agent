/**
 * Polygon.io Historical Trend Data Source
 * Fetches historical price data and trend analysis from Polygon.io
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  HistoricalTrendData,
  HistoricalTrendDataSource,
  DataSourceResponse,
  TrendAnalysisSupportResistance,
  TrendDirection,
} from '@investment-ai/shared';
import { polygonFetch, PolygonAggregate, polygonTimestampToDate } from './polygon-base';
import { FibonacciCalculator, FibonacciAnalysis } from './fibonacci.service';
import { SMA, RSI, BollingerBands, MACD } from 'technicalindicators';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

interface Candle {
  date: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

@Injectable()
export class PolygonTrendDataSource implements HistoricalTrendDataSource {
  name = 'polygon-trend';
  private config: any;
  private readonly logger = new Logger(PolygonTrendDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator,
    config?: any
  ) {
    this.config = {
      name: this.name,
      enabled: true,
      priority: 0, // Higher priority than Yahoo (1)
      timeout: 10000,
      ...config,
    };
  }

  async getTrendAnalysis(symbol: string, assetType: string = 'STOCK'): Promise<DataSourceResponse<HistoricalTrendData>> {
    try {
      // Use retry orchestrator for resilient fetching
      const result = await this.retryOrchestrator.executeWithRetry(
        'polygon',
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
      this.logger.error(`Failed to fetch trend analysis for ${symbol} from Polygon: ${error.message}`);
      return {
        success: false,
        source: this.name,
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Actual implementation of fetching from Polygon API
   * Extracted to be used with retry orchestrator
   */
  private async fetchTrendAnalysis(symbol: string, assetType: string): Promise<HistoricalTrendData> {
    // Remove any suffixes for Polygon API
    const tickerSymbol = symbol.replace(/\.(US|HK)$/, '');

    // Fetch historical data for multiple timeframes
    const [candles1M, candles3M, candles6M, candles1Y] = await Promise.all([
      this.fetchCandles(tickerSymbol, 1, 'day'),
      this.fetchCandles(tickerSymbol, 3, 'day'),
      this.fetchCandles(tickerSymbol, 6, 'day'),
      this.fetchCandles(tickerSymbol, 12, 'month'),
    ]);

    const currentPrice = candles1M.length > 0 ? candles1M[candles1M.length - 1].close : 0;

    // Check if we have valid data
    if (candles1Y.length === 0) {
      throw new Error('No historical data available (rate limited or invalid symbol)');
    }

    // Calculate trends for each timeframe
    const trends = [
      this.calculateTrend(candles1M, '1D'),
      this.calculateTrend(candles3M, '1W'),
      this.calculateTrend(candles6M, '1M'),
      this.calculateTrend(candles1Y, '1Y'),
    ];

    // Calculate support and resistance levels (using 1Y data)
    const { supportLevels, resistanceLevels } = this.calculateSupportResistance(candles1Y);

    // Detect patterns
    const patterns = this.detectPatterns(candles1Y);

    // Calculate 52-week high and low
    const allCandlesHighs = candles1Y.map((c) => c.high);
    const allCandlesLows = candles1Y.map((c) => c.low);
    const week52High = Math.max(...allCandlesHighs);
    const week52Low = Math.min(...allCandlesLows);
    const distanceFrom52wHigh = ((currentPrice - week52High) / week52High) * 100;
    const distanceFrom52wLow = ((currentPrice - week52Low) / week52Low) * 100;

    // Calculate moving averages trends
    const maTrends = this.calculateMATrends(candles1Y);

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
      this.logger.debug(`Fibonacci analysis failed for ${symbol}:`, error);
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
    };
  }

  private async fetchCandles(symbol: string, timespan: number, unit: string, multiplier: number = 1): Promise<Candle[]> {
    try {
      // Calculate start date
      const now = new Date();
      const startDate = new Date(now.getTime() - timespan * 30 * 24 * 60 * 60 * 1000);

      const timespanMap: Record<string, string> = {
        'day': 'day',
        'hour': 'hour',
        'minute': 'minute',
        'week': 'week',
        'month': 'month',
      };

      const response = await polygonFetch<{
        results?: PolygonAggregate[];
        status?: string;
      }>(
        `/v2/aggs/ticker/${symbol}/range/${multiplier}/${timespanMap[unit]}/${startDate.toISOString().split('T')[0]}/${now.toISOString().split('T')[0]}`,
        {
          adjusted: 'true',
          sort: 'asc',
          limit: '30000',
        }
      );

      if (!response.results || response.results.length === 0) {
        return [];
      }

      return response.results.map((agg) => ({
        date: polygonTimestampToDate(agg.timestamp),
        open: agg.open,
        high: agg.high,
        low: agg.low,
        close: agg.close,
        volume: agg.volume,
      }));
    } catch (error) {
      console.error(`Error fetching candles for ${symbol}:`, error);
      return [];
    }
  }

  private calculateTrend(candles: Candle[], timeframe: '1D' | '1W' | '1M' | '3M' | '6M' | '1Y'): any {
    if (candles.length < 2) {
      return {
        timeframe,
        direction: { direction: 'NEUTRAL' as any, strength: 0, duration: '0 days' },
        startPrice: 0,
        endPrice: 0,
        changePercent: 0,
        volatility: 0,
      };
    }

    const startPrice = candles[0].close;
    const endPrice = candles[candles.length - 1].close;
    const changePercent = ((endPrice - startPrice) / startPrice) * 100;

    // Calculate direction
    let direction: any = 'NEUTRAL';
    let strength = 0;

    if (changePercent > 2) {
      direction = 'UP' as any;
      strength = Math.min(100, Math.abs(changePercent) * 10);
    } else if (changePercent < -2) {
      direction = 'DOWN' as any;
      strength = Math.min(100, Math.abs(changePercent) * 10);
    }

    // Calculate volatility (standard deviation of returns)
    const returns = [];
    for (let i = 1; i < candles.length; i++) {
      returns.push((candles[i].close - candles[i - 1].close) / candles[i - 1].close);
    }
    const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    const volatility = Math.sqrt(variance) * 100; // As percentage

    // Calculate duration
    const daysDiff = Math.floor((candles[candles.length - 1].date.getTime() - candles[0].date.getTime()) / (1000 * 60 * 60 * 24));
    let duration = `${daysDiff} days`;
    if (daysDiff >= 30) duration = `${Math.floor(daysDiff / 30)} months`;
    if (daysDiff >= 365) duration = `${Math.floor(daysDiff / 365)} year`;

    return {
      timeframe,
      direction: { direction, strength: Math.round(strength), duration },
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
    const lookback = Math.min(20, candles.length);
    const recentCandles = candles.slice(-lookback);

    const allLows = recentCandles.map((c) => c.low);
    const allHighs = recentCandles.map((c) => c.high);

    // Find support levels (local lows)
    const supportLevels: TrendAnalysisSupportResistance[] = this.findPivotPoints(
      allLows,
      'SUPPORT',
      candles[candles.length - 1].close
    );

    // Find resistance levels (local highs)
    const resistanceLevels: TrendAnalysisSupportResistance[] = this.findPivotPoints(
      allHighs,
      'RESISTANCE',
      candles[candles.length - 1].close
    );

    return { supportLevels, resistanceLevels };
  }

  private findPivotPoints(
    prices: number[],
    type: 'SUPPORT' | 'RESISTANCE',
    currentPrice: number
  ): TrendAnalysisSupportResistance[] {
    const levels: TrendAnalysisSupportResistance[] = [];
    const tolerance = 0.02;
    const groups = this.groupSimilarPrices(prices, tolerance);

    for (const group of groups.slice(0, 3)) {
      const avgPrice = group.reduce((sum, p) => sum + p, 0) / group.length;
      const touches = group.length;
      const strength = touches * 10;

      levels.push({
        level: Math.round(avgPrice * 100) / 100,
        type,
        strength: Math.min(100, strength),
        touches,
      });
    }

    return levels.sort((a, b) => b.strength - a.strength);
  }

  private groupSimilarPrices(prices: number[], tolerance: number): number[][] {
    const groups: number[][] = [];
    const used = new Set<number>();

    for (let i = 0; i < prices.length; i++) {
      if (used.has(i)) continue;

      const group = [prices[i]];
      used.add(i);

      for (let j = i + 1; j < prices.length; j++) {
        if (used.has(j)) continue;

        for (const groupPrice of group) {
          if (Math.abs((prices[j] - groupPrice) / groupPrice) <= tolerance) {
            group.push(prices[j]);
            used.add(j);
            break;
          }
        }
      }

      if (group.length >= 2) {
        groups.push(group);
      }
    }

    return groups;
  }

  private detectPatterns(candles: Candle[]): any[] {
    const patterns = [];
    const recentCandles = candles.slice(-10);

    // Simple pattern detection
    // Double bottom
    if (recentCandles.length >= 5) {
      const lows = recentCandles.slice(0, 5).map(c => c.low);
      const minLow = Math.min(...lows);
      const bottomCount = lows.filter(l => l <= minLow * 1.02).length;

      if (bottomCount >= 2) {
        patterns.push({
          name: 'Double Bottom',
          type: 'BULLISH',
          confidence: 0.6,
          timeframe: 'short-term',
        });
      }
    }

    // Double top
    if (recentCandles.length >= 5) {
      const highs = recentCandles.slice(0, 5).map(c => c.high);
      const maxHigh = Math.max(...highs);
      const topCount = highs.filter(h => h >= maxHigh * 0.98).length;

      if (topCount >= 2) {
        patterns.push({
          name: 'Double Top',
          type: 'BEARISH',
          confidence: 0.6,
          timeframe: 'short-term',
        });
      }
    }

    return patterns;
  }

  private calculateMovingAverages(candles: Candle[]): any {
    if (candles.length < 200) {
      return {};
    }

    const closes = candles.map(c => c.close);

    return {
      ma5: closes.slice(-5).reduce((sum, p) => sum + p, 0) / Math.min(5, closes.length),
      ma10: closes.slice(-10).reduce((sum, p) => sum + p, 0) / Math.min(10, closes.length),
      ma20: closes.slice(-20).reduce((sum, p) => sum + p, 0) / Math.min(20, closes.length),
      ma50: closes.slice(-50).reduce((sum, p) => sum + p, 0) / Math.min(50, closes.length),
      ma200: closes.slice(-200).reduce((sum, p) => sum + p, 0) / Math.min(200, closes.length),
    };
  }

  private calculateVolatility(candles: Candle[]): number {
    if (candles.length < 2) return 0;

    const returns = [];
    for (let i = 1; i < candles.length; i++) {
      returns.push((candles[i].close - candles[i - 1].close) / candles[i - 1].close);
    }

    const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;

    return Math.round(Math.sqrt(variance) * 10000) / 100; // As percentage
  }

  private calculateVolumeTrend(candles: Candle[]): 'increasing' | 'decreasing' | 'stable' {
    if (candles.length < 5) return 'stable';

    const recentVolumes = candles.slice(-5).map(c => c.volume);
    const earlierVolumes = candles.slice(-10, -5).map(c => c.volume);

    if (earlierVolumes.length === 0) return 'stable';

    const recentAvg = recentVolumes.reduce((sum, v) => sum + v, 0) / recentVolumes.length;
    const earlierAvg = earlierVolumes.reduce((sum, v) => sum + v, 0) / earlierVolumes.length;

    const change = (recentAvg - earlierAvg) / earlierAvg;

    if (change > 0.1) return 'increasing';
    if (change < -0.1) return 'decreasing';
    return 'stable';
  }

  private calculateMATrends(candles: Candle[]): any {
    if (candles.length < 50) {
      return [];
    }

    const closes = candles.map((c) => c.close);
    const currentPrice = closes[closes.length - 1];
    const maTrends = [];

    const periods = [5, 10, 20, 50, 200];
    for (const period of periods) {
      if (closes.length < period) continue;

      const ma =
        closes.slice(-period).reduce((sum, p) => sum + p, 0) /
        Math.min(period, closes.length);
      const distanceFromMA = ((currentPrice - ma) / ma) * 100;

      maTrends.push({
        period,
        value: Math.round(ma * 100) / 100,
        distanceFromMA: Math.round(distanceFromMA * 100) / 100,
      });
    }

    return maTrends;
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string, assetType?: string): Promise<DataSourceResponse<HistoricalTrendData>> {
    return this.getTrendAnalysis(symbol, assetType || 'STOCK');
  }
}

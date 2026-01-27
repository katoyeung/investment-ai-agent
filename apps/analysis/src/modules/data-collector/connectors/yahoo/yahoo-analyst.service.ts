/**
 * Yahoo Finance Data Source - Analyst Ratings Implementation
 * Free data source with basic analyst ratings
 */

import { Injectable, Logger } from '@nestjs/common';
import { AnalystRatingsData, AnalystRatingsDataSource, DataSourceResponse } from '@investment-ai/shared';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

const YAHOO_FINANCE_BASE_URL = 'https://query1.finance.yahoo.com';

@Injectable()
export class YahooAnalystRatingsDataSource implements AnalystRatingsDataSource {
  name = 'yahoo-analyst';
  private readonly logger = new Logger(YahooAnalystRatingsDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator
  ) {}

  async getAnalystRatings(symbol: string): Promise<DataSourceResponse<AnalystRatingsData>> {
    try {
      // Use retry orchestrator for resilient fetching
      const result = await this.retryOrchestrator.executeWithRetry(
        'yahoo',
        'getAnalystRatings',
        () => this.fetchAnalystRatings(symbol),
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
      this.logger.error(`Failed to fetch analyst ratings for ${symbol} from Yahoo: ${error.message}`);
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
  private async fetchAnalystRatings(symbol: string): Promise<AnalystRatingsData> {
    const url = `${YAHOO_FINANCE_BASE_URL}/v10/finance/quoteSummary/${symbol}?modules=upgradeDowngradeHistory,recommendationTrend,earningsTrend,financialsData`;

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!response.ok) {
      throw new Error(`Yahoo Finance API error: ${response.status}`);
    }

    const jsonData = await response.json() as any;
    const result = jsonData.quoteSummary?.result?.[0];

    if (!result) {
      throw new Error('No analyst data available from Yahoo Finance');
    }

    return this.parseYahooAnalystData(symbol, result);
  }

  private parseYahooAnalystData(symbol: string, yahooData: any): AnalystRatingsData {
    const recommendationTrend = yahooData.recommendationTrend || {};
    const upgradeDowngrade = yahooData.upgradeDowngradeHistory || {};
    const summaryDetail = yahooData.summaryDetail || {};
    const priceTargets = summaryDetail;

    // Count ratings from trend
    const trend = recommendationTrend.trend || [];
    const latestTrend = trend[trend.length - 1] || {};

    const strongBuy = this.getNumber(latestTrend.strongBuy) || 0;
    const buy = this.getNumber(latestTrend.buy) || 0;
    const hold = this.getNumber(latestTrend.hold) || 0;
    const sell = this.getNumber(latestTrend.sell) || 0;
    const strongSell = this.getNumber(latestTrend.strongSell) || 0;
    const totalAnalysts = strongBuy + buy + hold + sell + strongSell;

    // Calculate consensus
    let consensus: 'STRONG_BUY' | 'BUY' | 'HOLD' | 'SELL' | 'STRONG_SELL' = 'HOLD';
    const consensusScore = this.calculateConsensusScore(strongBuy, buy, hold, sell, strongSell);

    if (consensusScore >= 1.5) consensus = 'STRONG_BUY';
    else if (consensusScore >= 0.5) consensus = 'BUY';
    else if (consensusScore <= -1.5) consensus = 'STRONG_SELL';
    else if (consensusScore <= -0.5) consensus = 'SELL';

    // Price targets
    const currentPrice = this.getNumber(priceTargets.regularMarketPrice) || 0;
    const targetMean = this.getNumber(priceTargets.targetMeanPrice) || currentPrice;
    const targetHigh = this.getNumber(priceTargets.targetHighPrice) || currentPrice;
    const targetLow = this.getNumber(priceTargets.targetLowPrice) || currentPrice;
    const upsidePotential = currentPrice > 0 ? ((targetMean - currentPrice) / currentPrice) * 100 : 0;

    // Recent rating changes
    const recentRatings = this.extractRecentRatingChanges(upgradeDowngrade.history || []);

    // Rating trend
    const ratingTrend = this.calculateRatingTrend(trend);

    return {
      symbol,
      strongBuy,
      buy,
      hold,
      sell,
      strongSell,
      totalAnalysts,
      consensus,
      consensusScore,
      priceTargets: {
        low: targetLow,
        mean: targetMean,
        high: targetHigh,
        median: this.getNumber(priceTargets.targetMedianPrice) || targetMean,
        currentPrice,
        upsidePotential,
      },
      recentRatings,
      recentRatingChanges: recentRatings.slice(0, 5).map((r) => ({
        firm: r.firm,
        oldRating: 'HOLD',
        newRating: r.rating,
        date: r.date,
      })),
      ratingTrend,
      timestamp: new Date(),
    };
  }

  private calculateConsensusScore(
    strongBuy: number,
    buy: number,
    hold: number,
    sell: number,
    strongSell: number
  ): number {
    const total = strongBuy + buy + hold + sell + strongSell;
    if (total === 0) return 0;

    // Weighted score: strongBuy=+2, buy=+1, hold=0, sell=-1, strongSell=-2
    const score = (strongBuy * 2 + buy * 1 + hold * 0 + sell * -1 + strongSell * -2) / total;
    return Math.round(score * 100) / 100;
  }

  private extractRecentRatingChanges(history: any[]): Array<{
    firm: string;
    analyst: string;
    rating: 'STRONG_BUY' | 'BUY' | 'HOLD' | 'SELL' | 'STRONG_SELL';
    priceTarget?: number;
    date: Date;
  }> {
    return history.slice(0, 10).map((item) => {
      // Map action grade to rating
      let rating: 'STRONG_BUY' | 'BUY' | 'HOLD' | 'SELL' | 'STRONG_SELL' = 'HOLD';
      const action = (item.actionGrade || '').toUpperCase();
      if (action.includes('UPGRADE') || action.includes('BUY')) {
        rating = action.includes('STRONG') ? 'STRONG_BUY' : 'BUY';
      } else if (action.includes('DOWNGRADE') || action.includes('SELL')) {
        rating = action.includes('STRONG') ? 'STRONG_SELL' : 'SELL';
      }

      return {
        firm: item.firm || 'Unknown',
        analyst: item.analystName || 'N/A',
        rating,
        date: new Date(item.epochTimeEpoch * 1000),
      };
    });
  }

  private calculateRatingTrend(trend: any[]): 'IMPROVING' | 'DECLINING' | 'STABLE' {
    if (trend.length < 2) return 'STABLE';

    const oldest = trend[0] || {};
    const newest = trend[trend.length - 1] || {};

    const oldScore = this.calculateConsensusScore(
      this.getNumber(oldest.strongBuy) || 0,
      this.getNumber(oldest.buy) || 0,
      this.getNumber(oldest.hold) || 0,
      this.getNumber(oldest.sell) || 0,
      this.getNumber(oldest.strongSell) || 0
    );

    const newScore = this.calculateConsensusScore(
      this.getNumber(newest.strongBuy) || 0,
      this.getNumber(newest.buy) || 0,
      this.getNumber(newest.hold) || 0,
      this.getNumber(newest.sell) || 0,
      this.getNumber(newest.strongSell) || 0
    );

    const threshold = 0.3;
    if (newScore - oldScore > threshold) return 'IMPROVING';
    if (oldScore - newScore > threshold) return 'DECLINING';
    return 'STABLE';
  }

  private getNumber(value: any): number | undefined {
    if (typeof value === 'number' && !isNaN(value)) {
      return value;
    }
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string): Promise<DataSourceResponse<AnalystRatingsData>> {
    return this.getAnalystRatings(symbol);
  }
}

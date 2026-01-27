/**
 * Yahoo Finance Data Source - Fund Flow Implementation (Fallback)
 * Estimates fund flow from volume and price changes for stocks
 */

import { Injectable, Logger } from '@nestjs/common';
import { FundFlowData, FundFlowDataSource, DataSourceResponse } from '@investment-ai/shared';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

const YAHOO_FINANCE_BASE_URL = 'https://query1.finance.yahoo.com';

@Injectable()
export class YahooFundFlowDataSource implements FundFlowDataSource {
  name = 'yahoo-flow-estimate';
  private readonly logger = new Logger(YahooFundFlowDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator
  ) {}

  async getFundFlow(symbol: string, period: string = '1D'): Promise<DataSourceResponse<FundFlowData>> {
    try {
      // Use retry orchestrator for resilient fetching
      const result = await this.retryOrchestrator.executeWithRetry(
        'yahoo',
        'getFundFlow',
        () => this.fetchFundFlow(symbol, period),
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
      this.logger.error(`Failed to fetch fund flow for ${symbol} from Yahoo: ${error.message}`);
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
  private async fetchFundFlow(symbol: string, period: string): Promise<FundFlowData> {
    const url = `${YAHOO_FINANCE_BASE_URL}/v8/finance/chart/${symbol}?interval=1d&range=5d`;

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!response.ok) {
      throw new Error(`Yahoo Finance API error: ${response.status}`);
    }

    const jsonData = await response.json() as any;
    const result = jsonData.chart?.result?.[0];

    if (!result) {
      throw new Error('No data available for fund flow estimation');
    }

    const quotes = result.indicators?.quote?.[0];
    const timestamps = result.timestamp || [];

    if (!quotes || timestamps.length < 2) {
      throw new Error('Insufficient data for fund flow estimation');
    }

    // Get the most recent day's data
    const latestIndex = timestamps.length - 1;
    const previousIndex = timestamps.length - 2;

    const currentClose = quotes.close?.[latestIndex] || 0;
    const previousClose = quotes.close?.[previousIndex] || 0;
    const currentVolume = quotes.volume?.[latestIndex] || 0;
    const previousVolume = quotes.volume?.[previousIndex] || 0;

    const priceChange = currentClose - previousClose;
    const priceChangePercent = (priceChange / previousClose) * 100;
    const volumeChange = currentVolume - previousVolume;
    const avgVolume = (currentVolume + previousVolume) / 2;

    // Estimate fund flow using volume-price relationship
    // When price up + volume up = strong inflow
    // When price down + volume up = strong outflow
    const flowMultiplier = this.calculateFlowMultiplier(priceChangePercent, volumeChange, avgVolume);
    const estimatedFlow = avgVolume * currentClose * flowMultiplier;
    const flowRate = flowMultiplier;

    // Detect divergence
    const priceVsFlowDivergence = (priceChangePercent > 2 && flowRate < 0) || (priceChangePercent < -2 && flowRate > 0);

    return {
      symbol,
      period: period as any,
      netFlow: estimatedFlow,
      flowRate,
      institutionalFlow: {
          netInflow: estimatedFlow * 0.25, // Assume 25% institutional for stocks
          buyVolume: flowRate > 0 ? avgVolume * 0.25 : 0,
          sellVolume: flowRate < 0 ? avgVolume * 0.25 : 0,
          sentiment: estimatedFlow > 0 ? 'BULLISH' : estimatedFlow < 0 ? 'BEARISH' : 'NEUTRAL',
        },
        retailFlow: {
          netInflow: estimatedFlow * 0.75, // Assume 75% retail for stocks
          buyVolume: flowRate > 0 ? avgVolume * 0.75 : 0,
          sellVolume: flowRate < 0 ? avgVolume * 0.75 : 0,
          sentiment: estimatedFlow > 0 ? 'BULLISH' : estimatedFlow < 0 ? 'BEARISH' : 'NEUTRAL',
        },
        smartMoneyIndex: 50 + (flowMultiplier * 50), // 0-100 scale
        smartMoneyFlow: estimatedFlow * 0.25,
        priceVsFlowDivergence,
        timestamp: new Date(),
      };
  }

  private calculateFlowMultiplier(
    priceChangePercent: number,
    volumeChange: number,
    avgVolume: number
  ): number {
    // Normalize volume change
    const volumeChangePercent = avgVolume > 0 ? (volumeChange / avgVolume) : 0;

    // Flow multiplier combines price and volume signals
    let multiplier = 0;

    // Price momentum component
    if (priceChangePercent > 2) {
      multiplier += 0.05; // Strong price up = inflow
    } else if (priceChangePercent > 0) {
      multiplier += 0.02; // Moderate price up
    } else if (priceChangePercent < -2) {
      multiplier -= 0.05; // Strong price down = outflow
    } else if (priceChangePercent < 0) {
      multiplier -= 0.02; // Moderate price down
    }

    // Volume confirmation component
    if (volumeChangePercent > 0.2 && priceChangePercent > 0) {
      multiplier += 0.03; // Volume confirms uptrend
    } else if (volumeChangePercent > 0.2 && priceChangePercent < 0) {
      multiplier -= 0.02; // High volume on downtrend = stronger outflow
    } else if (volumeChangePercent < -0.2) {
      multiplier *= 0.5; // Low volume = weak signal
    }

    return Math.max(-0.2, Math.min(0.2, multiplier)); // Clamp between -20% and +20%
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string, ...args: any[]): Promise<DataSourceResponse<FundFlowData>> {
    const period = args[0] || '1D';
    return this.getFundFlow(symbol, period);
  }
}

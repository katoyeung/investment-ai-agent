/**
 * Binance Data Source - Fund Flow Implementation
 * For crypto assets with actual volume data
 * Falls back to estimation model
 */

import { Injectable, Logger } from '@nestjs/common';
import { FundFlowData, FundFlowDataSource, DataSourceResponse } from '@investment-ai/shared';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

const BINANCE_API = 'https://api.binance.com';

@Injectable()
export class BinanceFundFlowDataSource implements FundFlowDataSource {
  name = 'binance-flow';
  private readonly logger = new Logger(BinanceFundFlowDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator
  ) {}

  async getFundFlow(symbol: string, period: string = '1D'): Promise<DataSourceResponse<FundFlowData>> {
    try {
      // Use retry orchestrator for resilient fetching
      const result = await this.retryOrchestrator.executeWithRetry(
        'binance',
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
      this.logger.error(`Failed to fetch fund flow for ${symbol} from Binance: ${error.message}`);
      return {
        success: false,
        source: this.name,
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Actual implementation of fetching from Binance API
   * Extracted to be used with retry orchestrator
   */
  private async fetchFundFlow(symbol: string, period: string): Promise<FundFlowData> {
    // Fetch 24hr ticker data
    const response = await fetch(`${BINANCE_API}/api/v3/ticker/24hr?symbol=${symbol}`);

    if (!response.ok) {
      throw new Error(`Binance API error: ${response.status}`);
    }

    const ticker = await response.json();

    // Fetch recent trades for flow estimation
    const tradesResponse = await fetch(`${BINANCE_API}/api/v3/trades?symbol=${symbol}&limit=1000`);
    const trades = await tradesResponse.json() as any[];

    // Calculate flow from trades
    const { buyVolume, sellVolume, estimatedFlow } = this.calculateFlowFromTrades(trades);

    // Calculate smart money index (large trades)
    const smartMoneyData = this.calculateSmartMoney(trades);

    // Detect price-flow divergence
    const priceChange = parseFloat((ticker as any).priceChangePercent || '0');
    const flowRate = estimatedFlow / (parseFloat((ticker as any).quoteVolume || '1') || 1);
    const priceVsFlowDivergence = (priceChange > 0 && flowRate < 0) || (priceChange < 0 && flowRate > 0);

    return {
      symbol,
      period: period as any,
      netFlow: estimatedFlow,
      flowRate,
      institutionalFlow: {
        netInflow: estimatedFlow * 0.3, // Assume 30% institutional
        buyVolume: buyVolume * 0.3,
        sellVolume: sellVolume * 0.3,
        sentiment: estimatedFlow > 0 ? 'BULLISH' : estimatedFlow < 0 ? 'BEARISH' : 'NEUTRAL',
      },
      retailFlow: {
        netInflow: estimatedFlow * 0.7, // Assume 70% retail
        buyVolume: buyVolume * 0.7,
        sellVolume: sellVolume * 0.7,
        sentiment: estimatedFlow > 0 ? 'BULLISH' : estimatedFlow < 0 ? 'BEARISH' : 'NEUTRAL',
      },
      smartMoneyIndex: smartMoneyData.index,
      smartMoneyFlow: smartMoneyData.flow,
      priceVsFlowDivergence,
      timestamp: new Date(),
    };
  }

  private calculateFlowFromTrades(trades: any[]): {
    buyVolume: number;
    sellVolume: number;
    estimatedFlow: number;
  } {
    let buyVolume = 0;
    let sellVolume = 0;

    // Use buyer_is_maker flag to determine aggressor side
    // If buyer_is_maker is true, it's a sell (market maker buys)
    // If buyer_is_maker is false, it's a buy (market taker buys)
    for (const trade of trades) {
      const qty = parseFloat(trade.qty);
      const price = parseFloat(trade.price);
      const isBuy = !trade.buyerIsMaker;

      if (isBuy) {
        buyVolume += qty * price;
      } else {
        sellVolume += qty * price;
      }
    }

    const estimatedFlow = buyVolume - sellVolume;

    return { buyVolume, sellVolume, estimatedFlow };
  }

  private calculateSmartMoney(trades: any[]): { index: number; flow: number } {
    // Define "smart money" as large trades (top 10% by size)
    const tradeSizes = trades.map((t) => parseFloat(t.qty) * parseFloat(t.price));
    const threshold = this.percentile(tradeSizes, 90);

    let smartBuyVolume = 0;
    let smartSellVolume = 0;

    for (const trade of trades) {
      const value = parseFloat(trade.qty) * parseFloat(trade.price);
      if (value >= threshold) {
        const isBuy = !trade.buyerIsMaker;
        if (isBuy) {
          smartBuyVolume += value;
        } else {
          smartSellVolume += value;
        }
      }
    }

    const smartFlow = smartBuyVolume - smartSellVolume;
    const totalSmartVolume = smartBuyVolume + smartSellVolume;
    const index = totalSmartVolume > 0 ? ((smartBuyVolume / totalSmartVolume) * 100) : 50;

    return { index: Math.round(index), flow: smartFlow };
  }

  private percentile(arr: number[], p: number): number {
    const sorted = [...arr].sort((a, b) => a - b);
    const index = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[index];
  // Generic method for aggregator compatibility
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string, period?: string): Promise<DataSourceResponse<FundFlowData>> {
    return this.getFundFlow(symbol, period || '1D');
  }
}

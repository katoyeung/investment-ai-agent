/**
 * Yahoo Finance Data Source - Financial Data Implementation
 * Free data source with basic financial metrics
 */

import { Injectable, Logger } from '@nestjs/common';
import { FinancialData, FinancialDataSource, DataSourceResponse, DataSourceConfig } from '@investment-ai/shared';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

const YAHOO_FINANCE_BASE_URL = 'https://query1.finance.yahoo.com';

@Injectable()
export class YahooFinancialDataSource implements FinancialDataSource {
  name = 'yahoo-finance';
  private config: DataSourceConfig;
  private readonly logger = new Logger(YahooFinancialDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator,
    config?: Partial<DataSourceConfig>
  ) {
    this.config = {
      name: this.name,
      enabled: true,
      priority: 1,
      timeout: 10000,
      ...config,
    };
  }

  async getFinancialData(symbol: string): Promise<DataSourceResponse<FinancialData>> {
    try {
      // Use retry orchestrator for resilient fetching
      const result = await this.retryOrchestrator.executeWithRetry(
        'yahoo',
        'getFinancialData',
        () => this.fetchFinancialData(symbol),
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
      this.logger.error(`Failed to fetch financial data for ${symbol} from Yahoo: ${error.message}`);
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
  private async fetchFinancialData(symbol: string): Promise<FinancialData> {
    const url = `${YAHOO_FINANCE_BASE_URL}/v10/finance/quoteSummary/${symbol}?modules=summaryDetail,defaultKeyStatistics,financialData,earnings,earningsTrend,industryTrend,indexTrend,sectorTrend`;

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
      throw new Error('No data available from Yahoo Finance');
    }

    return this.parseYahooFinancialData(symbol, result);
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string): Promise<DataSourceResponse<FinancialData>> {
    return this.getFinancialData(symbol);
  }

  async getBatchFinancialData(symbols: string[]): Promise<DataSourceResponse<FinancialData[]>> {
    const results = await Promise.all(
      symbols.map((symbol) => this.getFinancialData(symbol))
    );

    const successful = results.filter((r) => r.success).map((r) => r.data!);

    return {
      success: successful.length > 0,
      data: successful,
      source: this.name,
      timestamp: new Date(),
    };
  }

  private parseYahooFinancialData(symbol: string, yahooData: any): FinancialData {
    const summaryDetail = yahooData.summaryDetail || {};
    const defaultKeyStats = yahooData.defaultKeyStatistics || {};
    const financialData = yahooData.financialData || {};
    const earnings = yahooData.earnings || {};

    return {
      symbol,

      // Valuation Metrics
      peRatio: this.getNumber(summaryDetail.trailingPE),
      pegRatio: this.getNumber(defaultKeyStats.pegRatio),
      pbRatio: this.getNumber(defaultKeyStats.priceToBook),
      psRatio: this.getNumber(defaultKeyStats.priceToSalesTrailing12Months),
      evToEbitda: this.getNumber(defaultKeyStats.enterpriseToEbitda),

      // Earnings
      eps: this.getNumber(earnings.earningsChart?.earnings?.[0]?.actual),
      epsChange: this.getNumber(defaultKeyStats.earningsQuarterlyGrowth),
      revenue: this.getNumber(financialData.totalRevenue),
      revenueGrowth: this.getNumber(financialData.revenueGrowth),

      // Profitability
      profitMargin: this.getNumber(defaultKeyStats.profitMargins),
      operatingMargin: this.getNumber(defaultKeyStats.operatingMargins),
      returnOnEquity: this.getNumber(defaultKeyStats.returnOnEquity),
      returnOnAssets: this.getNumber(defaultKeyStats.returnOnAssets),

      // Financial Health
      debtToEquity: this.getNumber(defaultKeyStats.debtToEquity),
      currentRatio: this.getNumber(financialData.currentRatio),
      quickRatio: this.getNumber(financialData.quickRatio),
      totalDebt: this.getNumber(financialData.totalDebt),
      totalCash: this.getNumber(financialData.totalCash),

      // Dividends
      dividendYield: this.getNumber(summaryDetail.dividendYield),
      dividendRate: this.getNumber(summaryDetail.dividendRate),
      payoutRatio: this.getNumber(summaryDetail.payoutRatio),

      // Market Cap
      marketCap: this.getNumber(summaryDetail.marketCap),
      sharesOutstanding: this.getNumber(defaultKeyStats.sharesOutstanding),

      // Price targets
      targetHigh: this.getNumber(summaryDetail.targetHighPrice),
      targetMean: this.getNumber(summaryDetail.targetMeanPrice),
      targetLow: this.getNumber(summaryDetail.targetLowPrice),

      // Recommendations
      recommendation: summaryDetail.recommendationKey,
      numberOfAnalysts: this.getNumber(summaryDetail.numberOfAnalystOpinions),

      timestamp: new Date(),
    };
  }

  private getNumber(value: any): number | undefined {
    if (typeof value === 'number' && !isNaN(value)) {
      return value;
    }
    return undefined;
  }
}

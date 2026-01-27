/**
 * Polygon.io Financial Data Source
 * Fetches fundamental financial metrics from Polygon.io
 */

import { Injectable, Logger } from '@nestjs/common';
import { FinancialData, FinancialDataSource, DataSourceResponse, DataSourceConfig } from '@investment-ai/shared';
import { polygonFetch, PolygonTicker, POLYGON_CONFIG } from './polygon-base';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

@Injectable()
export class PolygonFinancialDataSource implements FinancialDataSource {
  name = 'polygon-financial';
  private config: DataSourceConfig;
  private readonly logger = new Logger(PolygonFinancialDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator,
    config?: Partial<DataSourceConfig>
  ) {
    this.config = {
      name: this.name,
      enabled: true,
      priority: 0, // Higher priority than Yahoo (1)
      timeout: 10000,
      ...config,
    };
  }

  async getFinancialData(symbol: string): Promise<DataSourceResponse<FinancialData>> {
    try {
      // Use retry orchestrator for resilient fetching
      const result = await this.retryOrchestrator.executeWithRetry(
        'polygon',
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
      this.logger.error(`Failed to fetch ${symbol} from Polygon: ${error.message}`);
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
  private async fetchFinancialData(symbol: string): Promise<FinancialData> {
    // Remove any suffixes for Polygon API (e.g., .US, .HK)
    const tickerSymbol = symbol.replace(/\.(US|HK)$/, '');

    // Fetch ticker details with financials
    const tickerData = await polygonFetch<{ results?: PolygonTicker }>(
      `/v3/reference/tickers/${tickerSymbol}`,
      {
        fields: 'market_cap,share_class_shares_outstanding,weighted_shares_outstanding,prev_day,week52_high,week52_low,description,name,market,currency',
      }
    );

    const ticker = tickerData.results;
    if (!ticker) {
      throw new Error(`Ticker ${tickerSymbol} not found`);
    }

    // Extract data from Polygon response
    // Note: Polygon API uses snake_case for field names
    const prevDay = ticker.prev_day || {};
    const week52High = ticker.week52_high || prevDay.h || 0;
    const week52Low = ticker.week52_low || prevDay.l || 0;
    const currentPrice = prevDay.c || ticker.last_quote?.p || ticker.last_trade?.p || 0;

    // Fetch company fundamentals (more detailed financials)
    let peRatio: number | undefined;
    let eps: number | undefined;
    let revenueGrowth: number | undefined;
    let profitMargin: number | undefined;
    let debtToEquity: number | undefined;

    try {
      const fundamentals = await polygonFetch<any>(
        `/vX/reference/financials`,
        {
          ticker: tickerSymbol,
          timeframe: 'A', // Annual
          type: 'IC', // Income Statement
          limit: '1',
        }
      );

      if (fundamentals.results && fundamentals.results.length > 0) {
        const financial = fundamentals.results[0];
        eps = financial.eps_diluted?.value || financial.eps_basic?.value;
        revenueGrowth = financial.revenue_growth;

        // Calculate profit margin
        const revenue = financial.revenue?.value;
        const netIncome = financial.net_income?.value;
        if (revenue && netIncome) {
          profitMargin = (netIncome / revenue) * 100;
        }
      }
    } catch (error) {
      // Fundamentals not available, continue with basic data
      this.logger.debug(`Fundamentals not available for ${tickerSymbol}`);
    }

    // Calculate P/E ratio if we have both price and EPS
    if (currentPrice > 0 && eps && eps > 0) {
      peRatio = currentPrice / eps;
    }

    // Get market cap from ticker data (Polygon API uses snake_case)
    const marketCap = ticker.market_cap || (ticker.weighted_shares_outstanding || ticker.share_class_shares_outstanding || 0) * currentPrice;

    return {
      symbol: symbol,
      peRatio,
      eps,
      revenueGrowth,
      profitMargin,
      debtToEquity,
      marketCap,
      dividendYield: undefined, // Not available in basic ticker data
    };
  }

  async getBatchFinancialData(symbols: string[]): Promise<DataSourceResponse<FinancialData[]>> {
    const results = await Promise.all(
      symbols.map((symbol) => this.getFinancialData(symbol))
    );
    const successCount = results.filter((r) => r.success).length;

    return {
      success: successCount > 0,
      data: results.map((r) => r.data).filter((d): d is FinancialData => d !== undefined),
      source: this.name,
      timestamp: new Date(),
    };
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string): Promise<DataSourceResponse<FinancialData>> {
    return this.getFinancialData(symbol);
  }
}

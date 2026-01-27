/**
 * Polygon.io Institutional Holdings Data Source
 * Note: Polygon.io doesn't directly provide institutional holdings in free tier
 * This source provides basic company information that can be enhanced with SEC data
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  InstitutionalHoldingsData,
  InstitutionalHoldingsDataSource,
  DataSourceResponse,
  DataSourceConfig,
} from '@investment-ai/shared';
import { polygonFetch, PolygonTicker } from './polygon-base';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

@Injectable()
export class PolygonInstitutionalDataSource implements InstitutionalHoldingsDataSource {
  name = 'polygon-institutional';
  private config: DataSourceConfig;
  private readonly logger = new Logger(PolygonInstitutionalDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator,
    config?: Partial<DataSourceConfig>
  ) {
    this.config = {
      name: this.name,
      enabled: true,
      priority: 0,
      timeout: 10000,
      ...config,
    };
  }

  async getInstitutionalHoldings(symbol: string): Promise<DataSourceResponse<InstitutionalHoldingsData>> {
    try {
      // Use retry orchestrator for consistency (even though this currently returns error)
      const result = await this.retryOrchestrator.executeWithRetry(
        'polygon',
        'getInstitutionalHoldings',
        () => this.fetchInstitutionalHoldings(symbol),
        { maxAttempts: 1 }, // Only attempt once since this is a placeholder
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
      this.logger.error(`Failed to fetch institutional holdings for ${symbol} from Polygon: ${error.message}`);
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
  private async fetchInstitutionalHoldings(symbol: string): Promise<InstitutionalHoldingsData> {
    // Remove any suffixes for Polygon API
    const tickerSymbol = symbol.replace(/\.(US|HK)$/, '');

    // Fetch ticker details
    const tickerData = await polygonFetch<{ results?: PolygonTicker }>(
      `/v3/reference/tickers/${tickerSymbol}`
    );

    const ticker = tickerData.results;
    if (!ticker) {
      throw new Error(`Ticker ${tickerSymbol} not found`);
    }

    // Polygon doesn't provide institutional holdings in free tier
    // Return a placeholder with basic information
    throw new Error('Institutional holdings not available in Polygon.io free tier. Consider integrating SEC EDGAR or 13F data.');
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string): Promise<DataSourceResponse<InstitutionalHoldingsData>> {
    return this.getInstitutionalHoldings(symbol);
  }
}

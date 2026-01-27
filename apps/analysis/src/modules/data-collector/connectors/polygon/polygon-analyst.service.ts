/**
 * Polygon.io Analyst Ratings Data Source
 * Note: Polygon.io doesn't directly provide analyst ratings
 * This source provides a placeholder that can be enhanced with TipRanks or other data
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  AnalystRatingsData,
  AnalystRatingsDataSource,
  DataSourceResponse,
  DataSourceConfig,
} from '@investment-ai/shared';
import { polygonFetch } from './polygon-base';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

@Injectable()
export class PolygonAnalystRatingsDataSource implements AnalystRatingsDataSource {
  name = 'polygon-analyst';
  private config: DataSourceConfig;
  private readonly logger = new Logger(PolygonAnalystRatingsDataSource.name);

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

  async getAnalystRatings(symbol: string): Promise<DataSourceResponse<AnalystRatingsData>> {
    try {
      // Use retry orchestrator for consistency (even though this currently returns error)
      const result = await this.retryOrchestrator.executeWithRetry(
        'polygon',
        'getAnalystRatings',
        () => this.fetchAnalystRatings(symbol),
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
      this.logger.error(`Failed to fetch analyst ratings for ${symbol} from Polygon: ${error.message}`);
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
  private async fetchAnalystRatings(symbol: string): Promise<AnalystRatingsData> {
    // Remove any suffixes for Polygon API
    const tickerSymbol = symbol.replace(/\.(US|HK)$/, '');

    // Polygon doesn't have direct analyst ratings in their free tier
    // We'll provide a placeholder response indicating this limitation
    // In production, you would integrate with TipRanks, Bloomberg, or other sources
    throw new Error('Analyst ratings not available in Polygon.io free tier. Consider integrating TipRanks API.');
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string): Promise<DataSourceResponse<AnalystRatingsData>> {
    return this.getAnalystRatings(symbol);
  }
}

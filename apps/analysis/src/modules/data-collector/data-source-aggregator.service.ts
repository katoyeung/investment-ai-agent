/**
 * Data Source Aggregator
 * Combines data from multiple sources with various strategies
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  DataSourceConfig,
  DataSourceResponse,
  AggregatorConfig,
} from '@investment-ai/shared';
import { ErrorEscalationService } from './error-escalation.service';

// Simple UUID generator
function generateCorrelationId(): string {
  return `corr-${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
}

export interface CombineStrategy<T> {
  combine(responses: DataSourceResponse<T>[]): DataSourceResponse<T>;
}

@Injectable()
export class DataSourceAggregator<T> {
  private readonly logger = new Logger(DataSourceAggregator.name);
  private sources: Array<{ source: any; config: DataSourceConfig }> = [];

  constructor(
    private strategy: 'FIRST_SUCCESS' | 'PRIORITY' | 'COMBINE' | 'MAJORITY_VOTE' = 'PRIORITY',
    private combineStrategy?: 'AVERAGE' | 'WEIGHTED_AVERAGE' | 'MOST_RECENT' | 'MOST_COMPLETE',
    private readonly errorEscalationService?: ErrorEscalationService
  ) {
    this.strategy = strategy;
  }

  addSource(source: any, config: DataSourceConfig): void {
    this.sources.push({ source, config });
    // Sort by priority (lower = higher priority)
    this.sources.sort((a, b) => a.config.priority - b.config.priority);
    this.logger.log(`Added data source: ${config.name} (priority: ${config.priority})`);
  }

  removeSource(name: string): void {
    this.sources = this.sources.filter((s) => s.config.name !== name);
    this.logger.log(`Removed data source: ${name}`);
  }

  getSources(): Array<{ source: any; config: DataSourceConfig }> {
    return this.sources;
  }

  async getData(...args: any[]): Promise<DataSourceResponse<T>> {
    const enabledSources = this.sources.filter((s) => s.config.enabled);
    const correlationId = generateCorrelationId();
    const symbol = args[0] || 'UNKNOWN';

    if (enabledSources.length === 0) {
      const error = 'No enabled data sources';
      this.logger.error(`[${correlationId}] ${error} for ${symbol}`);
      if (this.errorEscalationService) {
        await this.errorEscalationService.reportFailure({
          source: 'aggregator',
          symbol,
          operation: 'getData',
          error,
          timestamp: new Date(),
          correlationId,
        });
      }
      return {
        success: false,
        source: 'aggregator',
        timestamp: new Date(),
        error,
        correlationId,
      };
    }

    switch (this.strategy) {
      case 'FIRST_SUCCESS':
        return await this.getFirstSuccess(enabledSources, args, correlationId, symbol);
      case 'PRIORITY':
        return await this.getByPriority(enabledSources, args, correlationId, symbol);
      case 'COMBINE':
        return await this.getCombined(enabledSources, args, correlationId, symbol);
      case 'MAJORITY_VOTE':
        return await this.getMajorityVote(enabledSources, args, correlationId, symbol);
      default:
        return await this.getByPriority(enabledSources, args, correlationId, symbol);
    }
  }

  async getCombined(...args: any[]): Promise<DataSourceResponse<T>> {
    const enabledSources = this.sources.filter((s) => s.config.enabled);
    const correlationId = generateCorrelationId();
    const symbol = args[0] || 'UNKNOWN';
    return await this.combineResultsFromAllSources(enabledSources, args, correlationId, symbol);
  }

  private async getFirstSuccess(
    sources: Array<{ source: any; config: DataSourceConfig }>,
    args: any[],
    correlationId: string,
    symbol: string
  ): Promise<DataSourceResponse<T>> {
    for (const { source, config } of sources) {
      try {
        const result = await this.fetchWithTimeout(source, config, args, correlationId);
        if (result.success) {
          this.logger.log(`[${correlationId}] Using source: ${config.name} for ${symbol}`);

          // Report success to error escalation service
          if (this.errorEscalationService) {
            await this.errorEscalationService.reportSuccess(config.name, symbol);
          }

          return { ...result, correlationId };
        }

        // Escalate failure
        this.logger.error(`[${correlationId}] Source ${config.name} failed for ${symbol}: ${result.error}`);
        if (this.errorEscalationService) {
          await this.errorEscalationService.reportFailure({
            source: config.name,
            symbol,
            operation: 'getData',
            error: result.error || 'Unknown error',
            timestamp: new Date(),
            correlationId,
          });
        }
      } catch (error: any) {
        // Escalate exception
        this.logger.error(`[${correlationId}] Source ${config.name} exception for ${symbol}: ${error.message}`);
        if (this.errorEscalationService) {
          await this.errorEscalationService.reportFailure({
            source: config.name,
            symbol,
            operation: 'getData',
            error: error.message,
            timestamp: new Date(),
            correlationId,
          });
        }
      }
    }

    const error = 'All data sources failed';
    this.logger.error(`[${correlationId}] ${error} for ${symbol}`);
    return {
      success: false,
      source: 'aggregator',
      timestamp: new Date(),
      error,
      correlationId,
    };
  }

  private async getByPriority(
    sources: Array<{ source: any; config: DataSourceConfig }>,
    args: any[],
    correlationId: string,
    symbol: string
  ): Promise<DataSourceResponse<T>> {
    // Already sorted by priority, use first success
    return await this.getFirstSuccess(sources, args, correlationId, symbol);
  }

  private async combineResultsFromAllSources(
    sources: Array<{ source: any; config: DataSourceConfig }>,
    args: any[],
    correlationId?: string,
    symbol?: string
  ): Promise<DataSourceResponse<T>> {
    const cid = correlationId || generateCorrelationId();
    const sym = symbol || args[0] || 'UNKNOWN';

    const promises = sources.map(({ source, config }) =>
      this.fetchWithTimeout(source, config, args, cid).catch((err) => {
        // Escalate failure
        this.logger.error(`[${cid}] Source ${config.name} failed for ${sym}: ${err.message}`);
        if (this.errorEscalationService) {
          this.errorEscalationService.reportFailure({
            source: config.name,
            symbol: sym,
            operation: 'getData',
            error: err.message,
            timestamp: new Date(),
            correlationId: cid,
          }).catch((escalationError) => {
            this.logger.error(`Failed to escalate error: ${escalationError.message}`);
          });
        }
        return {
          success: false,
          source: config.name,
          timestamp: new Date(),
          error: err.message,
          correlationId: cid,
        };
      })
    );

    const results = await Promise.all(promises);
    const successful = results.filter((r) => r.success);

    if (successful.length === 0) {
      const error = 'All data sources failed';
      this.logger.error(`[${cid}] ${error} for ${sym}`);
      return {
        success: false,
        source: 'aggregator',
        timestamp: new Date(),
        error,
        correlationId: cid,
      };
    }

    // Report success for successful sources
    if (this.errorEscalationService) {
      for (const result of successful) {
        await this.errorEscalationService.reportSuccess(result.source, sym);
      }
    }

    // Combine based on strategy
    return this.combineResults(successful, sources, cid);
  }

  private async getMajorityVote(
    sources: Array<{ source: any; config: DataSourceConfig }>,
    args: any[],
    correlationId: string,
    symbol: string
  ): Promise<DataSourceResponse<T>> {
    const results = await this.getCombined(sources, args, correlationId, symbol);

    if (!results.success) {
      return results;
    }

    // For majority vote, we'd need specific logic per data type
    // For now, return the combined result
    return results;
  }

  private combineResults(
    results: DataSourceResponse<T>[],
    sources: Array<{ source: any; config: DataSourceConfig }>,
    correlationId: string
  ): DataSourceResponse<T> {
    // Use the first successful result as base
    const baseResult = results[0];

    // Mark as combined
    baseResult.source = `aggregator (${results.map((r) => r.source).join(', ')})`;
    baseResult.correlationId = correlationId;

    return baseResult;
  }

  private async fetchWithTimeout(
    source: any,
    config: DataSourceConfig,
    args: any[],
    correlationId: string
  ): Promise<DataSourceResponse<T>> {
    const timeout = config.timeout || 10000;

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Timeout')), timeout);
    });

    const fetchPromise = source.getData(...args);

    return Promise.race([fetchPromise, timeoutPromise]);
  }

  getSourceStatus(): Array<{ name: string; enabled: boolean; priority: number }> {
    return this.sources.map((s) => ({
      name: s.config.name,
      enabled: s.config.enabled,
      priority: s.config.priority,
    }));
  }
}

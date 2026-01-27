/**
 * Enhanced Data Collector Service
 * Unified service that uses all data sources with flexible multi-source support
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FinancialData,
  HistoricalTrendData,
  AnalystRatingsData,
  FundFlowData,
  InstitutionalHoldingsData,
  DataSourceResponse,
  DataSourceConfig,
} from '@investment-ai/shared';

// Import data source implementations from local connectors directory
import { YahooFinancialDataSource } from './connectors/yahoo/yahoo-financial.service';
import { YahooAnalystRatingsDataSource } from './connectors/yahoo/yahoo-analyst.service';
import { YahooTrendDataSource } from './connectors/yahoo/yahoo-trend.service';
import { YahooFundFlowDataSource } from './connectors/yahoo/yahoo-flow.service';
import { BinanceFundFlowDataSource } from './connectors/binance/binance-flow.service';
import { YahooInstitutionalDataSource } from './connectors/sec/sec-institutional.service';

// Polygon.io imports
import { PolygonFinancialDataSource } from './connectors/polygon/polygon-financial.service';
import { PolygonTrendDataSource } from './connectors/polygon/polygon-trend.service';
import { PolygonAnalystRatingsDataSource } from './connectors/polygon/polygon-analyst.service';
import { PolygonInstitutionalDataSource } from './connectors/polygon/polygon-institutional.service';

// Import retry orchestrator for resilient API calls
import { RetryOrchestrator } from './retry-orchestrator.service';
import { ErrorEscalationService } from './error-escalation.service';
import { FinancialDataCacheService, CacheTier } from './financial-data-cache.service';

import { DataSourceAggregator } from './data-source-aggregator.service';

@Injectable()
export class EnhancedDataCollectorService {
  private readonly logger = new Logger(EnhancedDataCollectorService.name);

  // Aggregators for each data type
  private financialAggregator: DataSourceAggregator<FinancialData>;
  private trendAggregator: DataSourceAggregator<HistoricalTrendData>;
  private analystAggregator: DataSourceAggregator<AnalystRatingsData>;
  private fundFlowAggregator: DataSourceAggregator<FundFlowData>;
  private institutionalAggregator: DataSourceAggregator<InstitutionalHoldingsData>;

  constructor(
    private configService: ConfigService,
    private readonly retryOrchestrator: RetryOrchestrator,
    private readonly errorEscalationService: ErrorEscalationService,
    private readonly cacheService: FinancialDataCacheService
  ) {
    // Initialize aggregators with PRIORITY strategy (try highest priority first)
    // Inject error escalation service for tracking failures
    this.financialAggregator = new DataSourceAggregator<FinancialData>('PRIORITY', undefined, errorEscalationService);
    this.trendAggregator = new DataSourceAggregator<HistoricalTrendData>('PRIORITY', undefined, errorEscalationService);
    this.analystAggregator = new DataSourceAggregator<AnalystRatingsData>('PRIORITY', undefined, errorEscalationService);
    this.fundFlowAggregator = new DataSourceAggregator<FundFlowData>('PRIORITY', undefined, errorEscalationService);
    this.institutionalAggregator = new DataSourceAggregator<InstitutionalHoldingsData>('PRIORITY', undefined, errorEscalationService);

    this.initializeDataSources();
  }

  private initializeDataSources(): void {
    // ===== FINANCIAL DATA SOURCES =====
    // Polygon.io (priority 0 - highest)
    const polygonFinancial = new PolygonFinancialDataSource(
      this.retryOrchestrator,
      {
        name: 'polygon-financial',
        enabled: true,
        priority: 0,
        timeout: 10000,
      }
    );
    this.financialAggregator.addSource(polygonFinancial, polygonFinancial['config']);

    // Yahoo Finance (priority 1 - fallback)
    const yahooFinancial = new YahooFinancialDataSource(
      this.retryOrchestrator,
      {
        name: 'yahoo-finance',
        enabled: true,
        priority: 1,
        timeout: 10000,
      }
    );
    this.financialAggregator.addSource(yahooFinancial, yahooFinancial['config']);

    // ===== TREND ANALYSIS SOURCES =====
    // Polygon.io (priority 0 - highest)
    const polygonTrend = new PolygonTrendDataSource(this.retryOrchestrator);
    this.trendAggregator.addSource(polygonTrend, {
      name: 'polygon-trend',
      enabled: true,
      priority: 0,
      timeout: 10000,
    });

    // Yahoo Finance (priority 1 - fallback)
    const yahooTrend = new YahooTrendDataSource(this.retryOrchestrator);
    this.trendAggregator.addSource(yahooTrend, {
      name: 'yahoo-trend',
      enabled: true,
      priority: 1,
      timeout: 10000,
    });

    // ===== ANALYST RATINGS SOURCES =====
    // Polygon.io (priority 0 - but returns error, will fallback to Yahoo)
    const polygonAnalyst = new PolygonAnalystRatingsDataSource(this.retryOrchestrator);
    this.analystAggregator.addSource(polygonAnalyst, {
      name: 'polygon-analyst',
      enabled: true,
      priority: 0,
      timeout: 10000,
    });

    // Yahoo Finance (priority 1 - fallback)
    const yahooAnalyst = new YahooAnalystRatingsDataSource(this.retryOrchestrator);
    this.analystAggregator.addSource(yahooAnalyst, {
      name: 'yahoo-analyst',
      enabled: true,
      priority: 1,
      timeout: 10000,
    });

    // ===== FUND FLOW SOURCES =====
    // Binance (priority 1 - for crypto)
    const binanceFlow = new BinanceFundFlowDataSource(this.retryOrchestrator);
    this.fundFlowAggregator.addSource(binanceFlow, {
      name: 'binance-flow',
      enabled: true,
      priority: 1,
      timeout: 10000,
    });

    // Yahoo Finance (priority 2 - for stocks)
    const yahooFlow = new YahooFundFlowDataSource(this.retryOrchestrator);
    this.fundFlowAggregator.addSource(yahooFlow, {
      name: 'yahoo-flow-estimate',
      enabled: true,
      priority: 2,
      timeout: 10000,
    });

    // ===== INSTITUTIONAL HOLDINGS SOURCES =====
    // Polygon.io (priority 0 - but returns error, will fallback to Yahoo)
    const polygonInstitutional = new PolygonInstitutionalDataSource(this.retryOrchestrator);
    this.institutionalAggregator.addSource(polygonInstitutional, {
      name: 'polygon-institutional',
      enabled: true,
      priority: 0,
      timeout: 10000,
    });

    // Yahoo Finance (priority 1 - fallback)
    const yahooInstitutional = new YahooInstitutionalDataSource(this.retryOrchestrator);
    this.institutionalAggregator.addSource(yahooInstitutional, {
      name: 'yahoo-institutional',
      enabled: true,
      priority: 1,
      timeout: 10000,
    });

    this.logger.log('Enhanced data sources initialized (Polygon primary, Yahoo fallback)');
  }

  /**
   * Get financial data for a symbol
   * Uses multi-source approach with fallback
   * Checks cache first before making API calls
   */
  async getFinancialData(symbol: string): Promise<DataSourceResponse<FinancialData>> {
    try {
      // Check cache first (SHORT tier = 15 minutes)
      const cached = this.cacheService.getFinancialData(symbol, CacheTier.SHORT);
      if (cached) {
        this.logger.debug(`Cache HIT for ${symbol} financial data`);
        return {
          success: true,
          data: cached,
          source: 'cache',
          timestamp: new Date(),
          cached: true,
        };
      }

      // Cache miss - fetch from sources
      this.logger.debug(`Fetching financial data for ${symbol}`);
      const result = await this.financialAggregator.getData(symbol);

      // Store in cache if successful
      if (result.success && result.data) {
        this.cacheService.setFinancialData(symbol, result.data, CacheTier.SHORT, result.source);
        this.logger.debug(`Cached ${symbol} financial data from ${result.source}`);
      }

      return result;
    } catch (error: any) {
      this.logger.error(`Error fetching financial data for ${symbol}: ${error.message}`);
      return {
        success: false,
        source: 'enhanced-collector',
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Get historical trend analysis for a symbol
   * Checks cache first before making API calls
   */
  async getTrendAnalysis(
    symbol: string,
    assetType: string = 'STOCK'
  ): Promise<DataSourceResponse<HistoricalTrendData>> {
    try {
      // Check cache first (SHORT tier = 15 minutes)
      const cached = this.cacheService.getTrendData(symbol, CacheTier.SHORT);
      if (cached) {
        this.logger.debug(`Cache HIT for ${symbol} trend data`);
        return {
          success: true,
          data: cached,
          source: 'cache',
          timestamp: new Date(),
          cached: true,
        };
      }

      // Cache miss - fetch from sources
      this.logger.debug(`Fetching trend analysis for ${symbol}`);
      const result = await this.trendAggregator.getData(symbol, assetType);

      // Store in cache if successful
      if (result.success && result.data) {
        this.cacheService.setTrendData(symbol, result.data, CacheTier.SHORT, result.source);
        this.logger.debug(`Cached ${symbol} trend data from ${result.source}`);
      }

      return result;
    } catch (error: any) {
      this.logger.error(`Error fetching trend analysis for ${symbol}: ${error.message}`);
      return {
        success: false,
        source: 'enhanced-collector',
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Get Fibonacci analysis for a symbol
   * Tries all sources until one with Fibonacci data is found
   */
  async getFibonacciAnalysis(
    symbol: string,
    assetType: string = 'STOCK'
  ): Promise<DataSourceResponse<any>> {
    try {
      this.logger.debug(`Fetching Fibonacci analysis for ${symbol}`);

      // Try to get trend data with Fibonacci from all sources
      const trendSources = this.trendAggregator.getSources();
      const enabledSources = trendSources.filter((s) => s.config.enabled);

      for (const { source, config } of enabledSources) {
        try {
          this.logger.debug(`Trying ${config.name} for Fibonacci...`);
          const result = await source.getTrendAnalysis(symbol, assetType);

          // Check if this source has Fibonacci data
          if (result.success && result.data?.fibonacci) {
            this.logger.debug(`Using Fibonacci from source: ${config.name}`);
            return {
              success: true,
              data: result.data.fibonacci,
              source: config.name,
              timestamp: new Date(),
            };
          } else {
            this.logger.debug(`Source ${config.name} returned success=${result.success}, has Fibonacci=${!!result.data?.fibonacci}`);
          }
        } catch (error: any) {
          this.logger.debug(`Source ${config.name} failed: ${error.message}`);
        }
      }

      return {
        success: false,
        source: 'enhanced-collector',
        timestamp: new Date(),
        error: 'Fibonacci analysis not available from any source',
      };
    } catch (error: any) {
      this.logger.error(`Error fetching Fibonacci analysis for ${symbol}: ${error.message}`);
      return {
        success: false,
        source: 'enhanced-collector',
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Get analyst ratings for a symbol
   * Checks cache first before making API calls
   */
  async getAnalystRatings(symbol: string): Promise<DataSourceResponse<AnalystRatingsData>> {
    try {
      // Check cache first (MEDIUM tier = 24 hours - analyst ratings don't change frequently)
      const cached = this.cacheService.getAnalystRatings(symbol, CacheTier.MEDIUM);
      if (cached) {
        this.logger.debug(`Cache HIT for ${symbol} analyst ratings`);
        return {
          success: true,
          data: cached,
          source: 'cache',
          timestamp: new Date(),
          cached: true,
        };
      }

      // Cache miss - fetch from sources
      this.logger.debug(`Fetching analyst ratings for ${symbol}`);
      const result = await this.analystAggregator.getData(symbol);

      // Store in cache if successful
      if (result.success && result.data) {
        this.cacheService.setAnalystRatings(symbol, result.data, CacheTier.MEDIUM, result.source);
        this.logger.debug(`Cached ${symbol} analyst ratings from ${result.source}`);
      }

      return result;
    } catch (error: any) {
      this.logger.error(`Error fetching analyst ratings for ${symbol}: ${error.message}`);
      return {
        success: false,
        source: 'enhanced-collector',
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Get fund flow data for a symbol
   * Automatically selects Binance for crypto, Yahoo for stocks
   * Checks cache first before making API calls
   */
  async getFundFlow(symbol: string, assetType: string = 'STOCK', period: string = '1D'): Promise<DataSourceResponse<FundFlowData>> {
    try {
      this.logger.debug(`Fetching fund flow for ${symbol} (${assetType})`);

      // Check cache first (REALTIME tier = 5 minutes - fund flow changes frequently)
      const cached = this.cacheService.getFundFlow(symbol, CacheTier.REALTIME);
      if (cached) {
        this.logger.debug(`Cache HIT for ${symbol} fund flow`);
        return {
          success: true,
          data: cached,
          source: 'cache',
          timestamp: new Date(),
          cached: true,
        };
      }

      // Cache miss - fetch from sources
      // For crypto, Binance has priority (real data)
      // For stocks, Yahoo has priority (estimated data)
      const result = await this.fundFlowAggregator.getData(symbol, period);

      // Store in cache if successful
      if (result.success && result.data) {
        this.cacheService.setFundFlow(symbol, result.data, CacheTier.REALTIME, result.source);
        this.logger.debug(`Cached ${symbol} fund flow from ${result.source}`);
      }

      return result;
    } catch (error: any) {
      this.logger.error(`Error fetching fund flow for ${symbol}: ${error.message}`);
      return {
        success: false,
        source: 'enhanced-collector',
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Get institutional holdings for a symbol
   * Checks cache first before making API calls
   */
  async getInstitutionalHoldings(symbol: string): Promise<DataSourceResponse<InstitutionalHoldingsData>> {
    try {
      // Check cache first (LONG tier = 7 days - institutional data changes very slowly)
      const cached = this.cacheService.getInstitutionalHoldings(symbol, CacheTier.LONG);
      if (cached) {
        this.logger.debug(`Cache HIT for ${symbol} institutional holdings`);
        return {
          success: true,
          data: cached,
          source: 'cache',
          timestamp: new Date(),
          cached: true,
        };
      }

      // Cache miss - fetch from sources
      this.logger.debug(`Fetching institutional holdings for ${symbol}`);
      const result = await this.institutionalAggregator.getData(symbol);

      // Store in cache if successful
      if (result.success && result.data) {
        this.cacheService.setInstitutionalHoldings(symbol, result.data, CacheTier.LONG, result.source);
        this.logger.debug(`Cached ${symbol} institutional holdings from ${result.source}`);
      }

      return result;
    } catch (error: any) {
      this.logger.error(`Error fetching institutional holdings for ${symbol}: ${error.message}`);
      return {
        success: false,
        source: 'enhanced-collector',
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Get all enhanced data for a symbol in one call
   */
  async getAllEnhancedData(symbol: string, assetType: string = 'STOCK'): Promise<{
    financial: DataSourceResponse<FinancialData>;
    trend: DataSourceResponse<HistoricalTrendData>;
    analyst: DataSourceResponse<AnalystRatingsData>;
    fundFlow: DataSourceResponse<FundFlowData>;
    institutional: DataSourceResponse<InstitutionalHoldingsData>;
  }> {
    this.logger.log(`Fetching all enhanced data for ${symbol}`);

    const [financial, trend, analyst, fundFlow, institutional] = await Promise.all([
      this.getFinancialData(symbol),
      this.getTrendAnalysis(symbol, assetType),
      this.getAnalystRatings(symbol),
      this.getFundFlow(symbol, assetType),
      this.getInstitutionalHoldings(symbol),
    ]);

    return {
      financial,
      trend,
      analyst,
      fundFlow,
      institutional,
    };
  }

  /**
   * Get status of all data sources
   */
  getDataSourcesStatus(): {
    financial: any[];
    trend: any[];
    analyst: any[];
    fundFlow: any[];
    institutional: any[];
  } {
    return {
      financial: this.financialAggregator.getSourceStatus(),
      trend: this.trendAggregator.getSourceStatus(),
      analyst: this.analystAggregator.getSourceStatus(),
      fundFlow: this.fundFlowAggregator.getSourceStatus(),
      institutional: this.institutionalAggregator.getSourceStatus(),
    };
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): {
    stats: any;
    sizeInfo: any;
    warmSymbols: string[];
  } {
    return {
      stats: this.cacheService.getStats(),
      sizeInfo: this.cacheService.getSizeInfo(),
      warmSymbols: this.cacheService.getWarmSymbols(),
    };
  }

  /**
   * Clear cache for a specific symbol
   */
  invalidateCache(symbol: string): void {
    this.cacheService.invalidateSymbol(symbol);
    this.logger.log(`Cache invalidated for ${symbol}`);
  }

  /**
   * Clear all cache
   */
  clearAllCache(): void {
    this.cacheService.clear();
    this.logger.log('All cache cleared');
  }
}

import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Query,
  Param,
  Body,
  ParseIntPipe,
} from '@nestjs/common';
import { MarketDataService } from './market-data.service';
import { MarketDataCacheService } from './market-data-cache.service';
import { RateLimitTrackerService } from './rate-limit-tracker.service';
import { MonitoringListService } from './monitoring-list.service';
import { DataAggregationService, Quote } from './data-aggregation.service';
import { MarketDataQueueService } from './market-data-queue.service';
import { MonitoringService } from './monitoring.service';
import {
  CreateMonitoringItemDto,
  UpdateMonitoringItemDto,
  GetMonitoringListDto,
  MonitoringListItem,
} from './dto/monitoring-list.dto';
import { SourceStats } from './dto/rate-limit.dto';
import { MarketCapService } from './market-cap.service';

@Controller('market-data')
export class MarketDataController {
  constructor(
    private readonly marketDataService: MarketDataService,
    private readonly cacheService: MarketDataCacheService,
    private readonly rateLimitService: RateLimitTrackerService,
    private readonly monitoringService: MonitoringListService,
    private readonly dataAggregation: DataAggregationService,
    private readonly queueService: MarketDataQueueService,
    private readonly monitoring: MonitoringService,
    private readonly marketCapService: MarketCapService,
  ) {}

  // ========== Existing Endpoints ==========

  @Get('quote/:symbol')
  async getQuote(@Param('symbol') symbol: string) {
    return this.marketDataService.getPrice(symbol);
  }

  @Get('quotes')
  async getQuotes(
    @Query('symbols') symbols?: string,
    @Query('useCache') useCache?: string,
    @Query('maxCacheAge') maxAge?: string
  ) {
    const symbolArray = symbols ? symbols.split(',') : [];
    const shouldUseCache = useCache !== 'false';
    const maxAgeSeconds = maxAge ? parseInt(maxAge) : 60;

    if (shouldUseCache) {
      return this.marketDataService.getQuotesSmart(symbolArray, maxAgeSeconds);
    }

    return this.marketDataService.getLatestQuote(symbolArray);
  }

  @Get('historical/:symbol')
  async getHistorical(
    @Param('symbol') symbol: string,
    @Query('timeframe') timeframe: string,
    @Query('start') start: string,
    @Query('end') end: string
  ) {
    return this.marketDataService.getHistoricalData(
      symbol,
      timeframe,
      new Date(start),
      new Date(end)
    );
  }

  @Get('subscriptions')
  getSubscriptions() {
    return this.marketDataService.getSubscriptions();
  }

  // ========== Cache Endpoints ==========

  @Get('cache/:symbol')
  async getCachedPrice(
    @Param('symbol') symbol: string,
    @Query('maxAge') maxAge?: string
  ) {
    const maxAgeSeconds = maxAge ? parseInt(maxAge) : 60;
    return this.cacheService.getLatestCachedPrice(symbol, maxAgeSeconds);
  }

  @Get('cache/batch')
  async getBatchCachedPrices(
    @Query('symbols') symbols: string,
    @Query('maxAge') maxAge?: string
  ) {
    const symbolArray = symbols.split(',');
    const maxAgeSeconds = maxAge ? parseInt(maxAge) : 60;
    const prices = await this.cacheService.getLatestCachedPrices(
      symbolArray,
      maxAgeSeconds
    );

    return Array.from(prices.entries()).map(([symbol, data]) => ({
      ...data,
    }));
  }

  @Get('cache/history/:symbol')
  async getPriceHistory(
    @Param('symbol') symbol: string,
    @Query('start') start: string,
    @Query('end') end: string
  ) {
    return this.cacheService.getPriceHistory(
      symbol,
      new Date(start),
      new Date(end)
    );
  }

  @Get('cache/stats')
  getCacheStats() {
    return this.cacheService.getCacheStats();
  }

  // ========== Monitoring List Endpoints ==========

  @Get('monitoring')
  async getMonitoringList(
    @Query('assetType') assetType?: string,
    @Query('isActive') isActive?: string
  ) {
    const filters = {
      assetType,
      isActive: isActive ? isActive === 'true' : undefined,
    };

    return this.monitoringService.getActiveMonitoringList(filters);
  }

  @Get('monitoring/priority')
  async getMonitoringListByPriority() {
    return this.monitoringService.getSymbolsByPriority();
  }

  @Post('monitoring/sync')
  async syncMonitoringList() {
    return this.monitoringService.syncFromPortfolioPositions();
  }

  @Post('monitoring')
  async addToMonitoringList(@Body() dto: CreateMonitoringItemDto) {
    return this.monitoringService.addSymbol(dto);
  }

  @Patch('monitoring/:symbol')
  async updateMonitoringItem(
    @Param('symbol') symbol: string,
    @Query('exchange') exchange: string,
    @Body() updates: Partial<UpdateMonitoringItemDto>
  ) {
    return this.monitoringService.updateSymbol(symbol, exchange || 'binance', updates);
  }

  @Delete('monitoring/:symbol')
  async removeFromMonitoringList(
    @Param('symbol') symbol: string,
    @Query('exchange') exchange: string
  ) {
    await this.monitoringService.removeSymbol(symbol, exchange || 'binance');
    return { success: true };
  }

  // ========== Data Source Status Endpoints ==========

  @Get('sources/status')
  async getSourceStatus(@Query('source') source?: string) {
    if (source) {
      return this.rateLimitService.getStats(source);
    }
    return this.rateLimitService.getAllStats();
  }

  @Post('sources/:source/reset')
  async resetSourceLimit(@Param('source') source: string) {
    await this.rateLimitService.reset(source);
    return { success: true, message: `Rate limit reset for ${source}` };
  }

  // ========== Enterprise API v1 Endpoints (Smart Cache) ==========

  /**
   * Get single quote with smart caching
   * Cache-first approach: checks database cache, then external APIs
   */
  @Get('v1/quote/:symbol')
  async getQuoteV1(@Param('symbol') symbol: string) {
    const quote = await this.dataAggregation.getQuote(symbol);
    return {
      symbol: quote.symbol,
      price: quote.price,
      bid: quote.bid,
      ask: quote.ask,
      change24h: quote.change24h,
      changePercent24h: quote.changePercent24h,
      volume24h: quote.volume24h,
      timestamp: quote.timestamp,
    };
  }

  /**
   * Get batch quotes with smart caching
   * Returns cached data when fresh, fetches from external APIs when stale
   */
  @Get('v1/quotes')
  async getQuotesV1(@Query('symbols') symbols: string): Promise<{
    data: Quote[];
    count: number;
    timestamp: Date;
  }> {
    const symbolArray = symbols.split(',').map(s => s.trim());
    const quotes = await this.dataAggregation.getQuotes(symbolArray);
    return {
      data: quotes,
      count: quotes.length,
      timestamp: new Date(),
    };
  }

  /**
   * Get OHLCV bars with smart caching
   * Returns cached bars when fresh, fetches from external APIs when stale
   */
  @Get('v1/bars')
  async getBarsV1(
    @Query('symbol') symbol: string,
    @Query('timeframe') timeframe: string = '1h',
    @Query('limit') limit: string = '100',
  ) {
    const limitNum = parseInt(limit) || 100;
    const bars = await this.dataAggregation.getBars(symbol, timeframe, limitNum);
    return {
      symbol,
      timeframe,
      data: bars,
      count: bars.length,
    };
  }

  /**
   * Force refresh quote (bypass cache)
   */
  @Post('v1/refresh/:symbol')
  async refreshQuote(@Param('symbol') symbol: string) {
    // This bypasses cache and forces fetch from external APIs
    const quote = await this.dataAggregation.getQuote(symbol);
    return {
      symbol: quote.symbol,
      price: quote.price,
      bid: quote.bid,
      ask: quote.ask,
      change24h: quote.change24h,
      changePercent24h: quote.changePercent24h,
      volume24h: quote.volume24h,
      timestamp: quote.timestamp,
      refreshed: true,
    };
  }

  // ========== Queue Management Endpoints ==========

  /**
   * Add quote fetch job to queue
   * Called by portfolio service when position is created
   */
  @Post('queue/fetch-quote')
  async addFetchQuoteJob(@Body() body: {
    symbol: string;
    assetType?: string;
    exchange?: string;
    priority?: number;
    updateInterval?: number;
  }) {
    const job = await this.queueService.addFetchQuoteJob(body);
    return {
      success: true,
      jobId: job.id,
      symbol: body.symbol,
      message: 'Job queued for processing',
    };
  }

  /**
   * Add batch quote fetch job to queue
   */
  @Post('queue/fetch-batch')
  async addBatchFetchJob(@Body() body: { symbols: string[] }) {
    const job = await this.queueService.addBatchFetchJob(body.symbols);
    return {
      success: true,
      jobId: job.id,
      count: body.symbols.length,
      message: 'Batch job queued',
    };
  }

  /**
   * Get queue stats
   */
  @Get('queue/stats')
  async getQueueStats() {
    return await this.queueService.getQueueStats();
  }

  /**
   * Get job status
   */
  @Get('queue/job/:jobId')
  async getJobStatus(@Param('jobId') jobId: string) {
    return await this.queueService.getJobState(jobId);
  }

  /**
   * Get active jobs
   */
  @Get('queue/jobs/active')
  async getActiveJobs() {
    const jobs = await this.queueService.getActiveJobs();
    return {
      count: jobs.length,
      jobs: jobs.map(job => ({
        id: job.id,
        name: job.name,
        data: job.data,
        progress: job.progress(),
      })),
    };
  }

  /**
   * Get failed jobs
   */
  @Get('queue/jobs/failed')
  async getFailedJobs(@Query('limit') limit?: string) {
    const limitNum = limit ? parseInt(limit) : 50;
    const jobs = await this.queueService.getFailedJobs(limitNum);
    return {
      count: jobs.length,
      jobs: jobs.map(job => ({
        id: job.id,
        name: job.name,
        data: job.data,
        failedReason: job.failedReason,
        attemptsMade: job.attemptsMade,
      })),
    };
  }

  /**
   * Retry failed job
   */
  @Post('queue/job/:jobId/retry')
  async retryJob(@Param('jobId') jobId: string) {
    await this.queueService.retryJob(jobId);
    return {
      success: true,
      message: `Job ${jobId} queued for retry`,
    };
  }

  // ========== Health Check ==========

  @Get('health')
  async healthCheck() {
    const [cacheStats, monitoringList, sources, queueStats] = await Promise.all([
      this.cacheService.getCacheStats(),
      this.monitoringService.getActiveMonitoringList({ isActive: true }),
      this.rateLimitService.getAllStats(),
      this.queueService.getQueueStats(),
    ]);

    return {
      status: 'ok',
      timestamp: new Date(),
      cache: {
        ...cacheStats,
        size: monitoringList.length,
      },
      monitoring: {
        activeSymbols: monitoringList.length,
        lastSync: new Date(),
      },
      sources: sources.map((s) => ({
        source: s.source,
        isRateLimited: s.isRateLimited,
        requestsLastMinute: s.requestsLastMinute,
      })),
      queue: queueStats,
    };
  }

  // ========== Enhanced Monitoring Endpoints ==========

  /**
   * Get comprehensive monitoring dashboard
   * Shows health status for all data sources with success rates and latency
   */
  @Get('monitoring/health')
  async getMonitoringDashboard() {
    return this.monitoring.getMonitoringDashboard();
  }

  /**
   * Get health status for a specific source
   */
  @Get('monitoring/health/:source')
  async getSourceHealth(@Param('source') source: string) {
    const health = await this.monitoring.getSourceHealth(source);
    if (!health) {
      return {
        error: 'Source not found',
        message: `No health data available for source: ${source}`,
      };
    }
    return health;
  }

  /**
   * Manually trigger a health check
   * Useful for testing or on-demand status refresh
   */
  @Post('monitoring/health/trigger')
  async triggerHealthCheck() {
    await this.monitoring.triggerHealthCheck();
    return {
      success: true,
      message: 'Health check triggered',
      timestamp: new Date(),
    };
  }

  /**
   * Get rate limit statistics for all sources
   */
  @Get('monitoring/rate-limits')
  async getRateLimits() {
    return this.rateLimitService.getAllStats();
  }

  /**
   * Get rate limit statistics for a specific source
   */
  @Get('monitoring/rate-limits/:source')
  async getSourceRateLimit(@Param('source') source: string) {
    return this.rateLimitService.getStats(source);
  }

  /**
   * Get alerts from the database
   * @param activeOnly - Only return unresolved alerts
   * @param limit - Maximum number of alerts to return
   */
  @Get('monitoring/alerts')
  async getAlerts(
    @Query('activeOnly') activeOnly?: string,
    @Query('limit') limit?: string
  ) {
    const { PrismaClient } = require('@investment-ai/database');
    const prisma = new PrismaClient({
      datasources: {
        db: {
          url: process.env.DATABASE_URL
        }
      }
    });

    const where = activeOnly === 'true' ? { resolvedAt: null } : {};
    const limitNum = limit ? parseInt(limit) : 50;

    const alerts = await prisma.alertHistory.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limitNum,
    });

    await prisma.$disconnect();

    return {
      count: alerts.length,
      alerts,
    };
  }

  /**
   * Get monitoring statistics
   * Shows uptime, sources monitored, and last health check time
   */
  @Get('monitoring/stats')
  async getMonitoringStats() {
    return this.monitoring.getMonitoringStats();
  }

  /**
   * Get API call logs for a specific source
   * @param source - The data source name
   * @param hours - Number of hours to look back (default: 24)
   */
  @Get('monitoring/logs/:source')
  async getApiLogs(
    @Param('source') source: string,
    @Query('hours') hours?: string
  ) {
    const { PrismaClient } = require('@investment-ai/database');
    const prisma = new PrismaClient({
      datasources: {
        db: {
          url: process.env.DATABASE_URL
        }
      }
    });

    const hoursNum = hours ? parseInt(hours) : 24;
    const startTime = new Date(Date.now() - hoursNum * 60 * 60 * 1000);

    const logs = await prisma.apiCallLog.findMany({
      where: {
        source,
        timestamp: {
          gte: startTime
        }
      },
      orderBy: { timestamp: 'desc' },
      take: 100,
    });

    await prisma.$disconnect();

    // Calculate statistics
    const totalCalls = logs.length;
    const successfulCalls = logs.filter((log: any) => log.success).length;
    const failedCalls = totalCalls - successfulCalls;
    const successRate = totalCalls > 0 ? (successfulCalls / totalCalls) * 100 : 0;

    const latencies = logs
      .filter((log: any) => log.latencyMs != null)
      .map((log: any) => log.latencyMs!);
    const avgLatency = latencies.length > 0
      ? latencies.reduce((sum: number, lat: number) => sum + lat, 0) / latencies.length
      : 0;

    return {
      source,
      period: `Last ${hoursNum} hours`,
      statistics: {
        totalCalls,
        successfulCalls,
        failedCalls,
        successRate: parseFloat(successRate.toFixed(2)),
        averageLatency: parseFloat(avgLatency.toFixed(2)),
      },
      logs: logs.slice(0, 50), // Return up to 50 most recent logs
    };
  }

  // ========== Market Cap Refresh Endpoints ==========

  /**
   * Update market cap for a single symbol
   * Example: POST /api/market-data/v1/market-cap/NVDA
   */
  @Post('v1/market-cap/:symbol')
  async updateMarketCap(@Param('symbol') symbol: string) {
    const result = await this.marketCapService.updateMarketCap(symbol);
    return {
      success: result.success,
      symbol,
      marketCap: result.marketCap ? `$${(Number(result.marketCap) / 1e9).toFixed(0)}B` : null,
      message: result.success ? `Market cap updated for ${symbol}` : `Failed to update market cap for ${symbol}`,
    };
  }

  /**
   * Update market caps for specific symbols
   * Example: POST /api/market-data/v1/market-caps
   * Body: { "symbols": ["NVDA", "AAPL", "MSFT"] }
   */
  @Post('v1/market-caps')
  async updateSpecificMarketCaps(@Body() body: { symbols: string[] }) {
    const results = await this.marketCapService.updateSpecificMarketCaps(body.symbols);
    return {
      ...results,
      message: `Updated ${results.updated} market caps, ${results.failed} failed`,
    };
  }

  /**
   * Update market caps for all active STOCK instruments
   * Example: POST /api/market-data/v1/market-caps/all
   */
  @Post('v1/market-caps/all')
  async updateAllMarketCaps() {
    const results = await this.marketCapService.updateAllMarketCaps();
    return {
      ...results,
      message: `Updated ${results.updated} market caps, ${results.failed} failed out of ${results.total} total`,
    };
  }
}

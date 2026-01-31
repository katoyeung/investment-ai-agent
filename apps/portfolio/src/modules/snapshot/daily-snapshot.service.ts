import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '@investment-ai/database';
import { HttpService } from '@nestjs/axios';

/**
 * Daily position snapshot service for Today's P&L calculation
 * Snapshots positions at market close to track previous day values
 */
@Injectable()
export class DailySnapshotService {
  private readonly logger = new Logger(DailySnapshotService.name);
  private readonly MARKET_DATA_API = process.env.NEXT_PUBLIC_MARKET_DATA_API_URL || 'http://localhost:3002';

  constructor(
    private prisma: PrismaService,
    private httpService: HttpService,
  ) {}

  /**
   * Snapshot all active positions at market close
   * Should be scheduled to run at 4pm ET (8pm UTC)
   */
  async snapshotPositionsAtClose(): Promise<void> {
    this.logger.log('Starting daily position snapshot...');

    try {
      const positions = await this.prisma.position.findMany({
        where: {
          quantity: {
            gt: 0,
          },
          portfolioId: {
            not: null,
          },
        },
      });

      this.logger.log(`Found ${positions.length} active positions to snapshot`);

      for (const position of positions) {
        await this.snapshotPosition(position);
      }

      this.logger.log(`Successfully snapshot ${positions.length} positions`);
    } catch (error) {
      this.logger.error('Error during position snapshot:', error);
      throw error;
    }
  }

  /**
   * Snapshot a single position with current market data
   */
  async snapshotPosition(position: any): Promise<void> {
    try {
      // For FUTU positions, try to get quote from FUTU API first
      let quote;
      if (position.broker && position.broker.toUpperCase() === 'FUTU') {
        this.logger.log(`🔷 FUTU position detected: ${position.symbol} - Using FUTU native API`);
        quote = await this.getQuoteWithFutuFallback(position);
      } else {
        this.logger.debug(`Using market data service for ${position.symbol} (broker: ${position.broker || 'none'})`);
        quote = await this.getQuote(position.symbol);
      }

      const closePrice = quote.regularMarketPrice || quote.price || quote.close || 0;
      const previousClose = quote.previousClose || closePrice;
      const currentPrice = closePrice;

      const marketValue = position.quantity * currentPrice;
      const previousMarketValue = position.quantity * previousClose;

      // Create snapshot record
      await this.prisma.dailyPositionSnapshot.create({
        data: {
          positionId: position.id,
          symbol: position.symbol,
          quantity: position.quantity,
          avgCost: position.avgCost,
          closePrice: currentPrice,
          marketValue,
          unrealizedPnl: position.unrealizedPnl || 0,
          previousClose,
          openPrice: quote.regularMarketOpen || quote.open,
          highPrice: quote.regularMarketDayHigh || quote.high,
          lowPrice: quote.regularMarketDayLow || quote.low,
          volume: quote.regularMarketVolume || quote.volume,
        },
      });

      // Update position with previous close data
      await this.prisma.position.update({
        where: { id: position.id },
        data: {
          previousClosePrice: previousClose,
          previousDayMarketValue: previousMarketValue,
          previousDayUnrealizedPnl: position.unrealizedPnl || 0,
          lastSnapshottedAt: new Date(),
        },
      });

      this.logger.debug(`Snapshot created for position ${position.symbol}`);
    } catch (error) {
      this.logger.error(`Error snapshotting position ${position.symbol}:`, error);
      // Continue with other positions even if one fails
    }
  }

  /**
   * Calculate Today's P&L for a position
   * Priority: FUTU native todayPlVal > market data 24h change > snapshot calculation > fallback
   *
   * For crypto (24/7 markets): Uses 24h price change from market data
   * For traditional markets: Uses snapshot (previous close) or broker native values
   */
  calculateTodayPnl(
    position: {
      broker?: string | null;
      todayPlVal?: number | null;
      previousClosePrice?: number | null;
      previousDayUnrealizedPnl?: number | null;
      unrealizedPnl?: number | null;
      quantity: number;
    },
    currentPrice: number,
    quote?: {
      change24h?: number | null;
      previousClose?: number | null;
    },
  ): number {
    // PRIORITY 1: Use FUTU's native todayPlVal for FUTU positions (most accurate)
    // FUTU provides reliable Today's P&L for both US and HK markets
    if (position.broker && position.broker.toUpperCase() === 'FUTU' &&
        position.todayPlVal !== null &&
        position.todayPlVal !== undefined) {
      return position.todayPlVal;
    }

    // PRIORITY 2: Use market data 24h change for crypto positions
    // For 24/7 markets like crypto, use 24h price change * quantity
    // This is more logical than snapshot approach for crypto
    const isCrypto = position.broker && position.broker.toUpperCase() === 'BINANCE';
    if (isCrypto && quote?.change24h !== null && quote?.change24h !== undefined) {
      // Today's P&L = 24h price change * quantity
      const todayPnl = quote.change24h * position.quantity;
      return todayPnl;
    }

    // PRIORITY 3: Use snapshot calculation when we have previousDayUnrealizedPnl
    // This is for traditional markets with market open/close cycles
    if (position.previousDayUnrealizedPnl !== null && position.previousDayUnrealizedPnl !== undefined) {
      const previousDayUnrealized = position.previousDayUnrealizedPnl;
      const currentUnrealized = position.unrealizedPnl || 0;

      // Today's P&L = Change in unrealized P&L from yesterday
      return currentUnrealized - previousDayUnrealized;
    }

    // PRIORITY 4: Fallback to current unrealized P&L if no previous data
    // No previous data yet, return current unrealized P&L
    return position.unrealizedPnl || 0;
  }

  /**
   * Calculate Today's P&L percentage
   * For crypto: uses marketValue if previousDayMarketValue is not available
   * For traditional markets: uses previousDayMarketValue from snapshot
   */
  calculateTodayPnlPercent(
    todayPnl: number,
    previousDayMarketValue?: number | null,
    marketValue?: number | null,
  ): number {
    // For crypto/no snapshot: calculate percentage based on current market value
    // todayPnlPercent = (todayPnl / marketValue) * 100
    if (!previousDayMarketValue || previousDayMarketValue === 0) {
      if (marketValue && marketValue !== 0) {
        return (todayPnl / marketValue) * 100;
      }
      return 0;
    }
    // For traditional markets with snapshot: use previous day market value
    return (todayPnl / previousDayMarketValue) * 100;
  }

  /**
   * Get the latest snapshot for a position
   */
  async getLatestSnapshot(positionId: string) {
    return this.prisma.dailyPositionSnapshot.findFirst({
      where: { positionId },
      orderBy: { date: 'desc' },
    });
  }

  /**
   * Fetch quote from market data service
   */
  private async getQuote(symbol: string): Promise<any> {
    try {
      const response = await this.httpService.axiosRef.get(
        `${this.MARKET_DATA_API}/quotes/${encodeURIComponent(symbol)}`,
      );
      return response.data;
    } catch (error) {
      this.logger.error(`Error fetching quote for ${symbol}:`, error instanceof Error ? error.message : String(error));
      // Return default quote structure on error
      return {
        price: 0,
        regularMarketPrice: 0,
        previousClose: 0,
        regularMarketOpen: 0,
        regularMarketDayHigh: 0,
        regularMarketDayLow: 0,
        regularMarketVolume: 0,
      };
    }
  }

  /**
   * Get quote for FUTU position using FUTU API, with fallback to market data service
   */
  private async getQuoteWithFutuFallback(position: any): Promise<any> {
    try {
      this.logger.log(`🔷 Fetching FUTU quote for ${position.symbol}...`);

      // Get the portfolio's sync config to find FUTU credentials
      const syncConfig = await this.prisma.portfolioSync.findUnique({
        where: { portfolioId: position.portfolioId },
        include: {
          portfolio: true,
        },
      });

      if (!syncConfig || !syncConfig.brokerCredentialId) {
        this.logger.debug(`No FUTU credentials found for position ${position.symbol}, using market data service`);
        return await this.getQuote(position.symbol);
      }

      // Get FUTU credentials
      const credential = await this.prisma.brokerCredential.findUnique({
        where: { id: syncConfig.brokerCredentialId },
        include: { broker: true },
      });

      if (!credential || credential.broker.name.toUpperCase() !== 'FUTU') {
        return await this.getQuote(position.symbol);
      }

      // Parse FUTU symbol format (convert 00700.HK to market/code format)
      const futuSymbol = this.parseFutuSymbol(position.symbol);
      if (!futuSymbol) {
        this.logger.warn(`Could not parse FUTU symbol ${position.symbol}, using market data service`);
        return await this.getQuote(position.symbol);
      }

      // Get quote from FUTU API
      const futuQuote = await this.getFutuQuote(
        credential, // Pass full credential object
        futuSymbol.market,
        futuSymbol.code,
      );

      // Transform FUTU quote to market data format
      this.logger.log(`✅ FUTU quote received for ${position.symbol}: price=${futuQuote.curPrice}, prevClose=${futuQuote.lastClosePrice}`);
      return {
        price: futuQuote.curPrice,
        regularMarketPrice: futuQuote.curPrice,
        previousClose: futuQuote.lastClosePrice,
        regularMarketOpen: futuQuote.openPrice,
        regularMarketDayHigh: futuQuote.highPrice,
        regularMarketDayLow: futuQuote.lowPrice,
        regularMarketVolume: futuQuote.volume,
        close: futuQuote.curPrice,
      };
    } catch (error) {
      this.logger.error(`Error fetching FUTU quote for ${position.symbol}:`, error instanceof Error ? error.message : String(error));
      // Fallback to market data service
      this.logger.debug(`Falling back to market data service for ${position.symbol}`);
      return await this.getQuote(position.symbol);
    }
  }

  /**
   * Parse symbol to FUTU format (e.g., "00700.HK" -> {market: 1, code: "00700"})
   */
  private parseFutuSymbol(symbol: string): { market: number; code: string } | null {
    // FUTU market codes
    const marketMap: { [key: string]: number } = {
      'HK': 1,   // HK_Security
      'US': 10,  // US_Security
      'CN': 5,   // CN_Security
      'SG': 8,   // SG_Security
      'JP': 9,   // JP_Security
    };

    // Match symbol pattern (e.g., "00700.HK", "AAPL.US", "600519.CN")
    const match = symbol.match(/^(\w+)\.([A-Z]{2})$/);
    if (!match) {
      return null;
    }

    const [, code, market] = match;
    const marketCode = marketMap[market];

    if (marketCode === undefined) {
      return null;
    }

    return { market: marketCode, code };
  }

  /**
   * Get quote from FUTU API using GetSecuritySnapshot
   */
  private async getFutuQuote(
    credential: any,
    market: number,
    code: string,
  ): Promise<any> {
    const { FutuConnector, encodeMessage, decodeMessage, ProtoId } = await import('@investment-ai/connectors');

    let connector: any;
    try {
      // Extract config from credential
      const configWrapper = credential.additionalConfig || credential;
      const config = configWrapper.futu || configWrapper;

      const host = config.host || '127.0.0.1';
      const port = config.port || 11111;

      this.logger.debug(`Connecting to FUTU OpenD at ${host}:${port} for ${code}`);

      // Create connector
      connector = new FutuConnector({ host, port });

      // Connect and initialize
      await connector.connect();
      await connector.initConnect('snapshot-service', 106);

      // Encode GetSecuritySnapshot request
      const requestBody = await encodeMessage('Qot_GetSecuritySnapshot.Request', {
        c2s: {
          securityList: [{ market, code }],
        },
      });

      // Send request
      const response = await connector.sendMessage(ProtoId.QotGetSecuritySnapshot, requestBody);

      // Decode response
      const decoded = await decodeMessage('Qot_GetSecuritySnapshot.Response', response.body);

      if (decoded.retType !== 0 || !decoded.s2c?.snapshotList?.[0]) {
        throw new Error(`FUTU API error: retType=${decoded.retType}, retMsg=${decoded.retMsg}`);
      }

      const snapshot = decoded.s2c.snapshotList[0];
      const basic = snapshot.basic;

      // Return transformed quote
      return {
        curPrice: basic.curPrice,
        lastClosePrice: basic.lastClosePrice,
        openPrice: basic.openPrice,
        highPrice: basic.highPrice,
        lowPrice: basic.lowPrice,
        volume: Number(basic.volume),
        turnover: basic.turnover,
      };

    } catch (error: any) {
      this.logger.error(`FUTU API error for ${code}:`, error.message);
      throw error;
    } finally {
      // Always disconnect
      if (connector) {
        try {
          connector.disconnect();
        } catch (e) {
          // Ignore disconnect errors
        }
      }
    }
  }

  /**
   * Scheduled snapshot at market close (4pm ET = 8pm UTC)
   * Runs Monday-Friday
   * Cron format: seconds minutes hours day month day-of-week
   */
  @Cron('0 0 20 * * 1-5', { timeZone: 'UTC' })
  async scheduledSnapshotAtMarketClose() {
    this.logger.log('Running scheduled market close snapshot...');
    await this.snapshotPositionsAtClose();
  }

  /**
   * Backup: Run at midnight for any missed snapshots
   */
  @Cron('0 0 0 * * *', { timeZone: 'UTC' })
  async scheduledMidnightSnapshot() {
    this.logger.log('Running scheduled midnight backup snapshot...');
    await this.snapshotPositionsAtClose();
  }
}

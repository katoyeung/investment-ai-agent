import { Injectable, NotFoundException, ForbiddenException } from "@nestjs/common";
import { HttpService } from "@nestjs/axios";
import { firstValueFrom } from "rxjs";
import { PrismaService } from "@investment-ai/database";
import { BrokerType, AssetType } from "./dto/position.dto";
import {
  CreatePositionDto,
  UpdatePositionDto,
  PositionResponseDto,
  PortfolioSummaryDto,
  CreatePortfolioDto,
  UpdatePortfolioDto,
  PortfolioResponseDto,
  PortfolioWithPositionsDto,
} from "./dto";
import { DailySnapshotService } from "../snapshot/daily-snapshot.service";

interface MarketPrice {
  symbol: string;
  price: number;
  change24h?: number;
  changePercent24h?: number;
  timestamp?: string;
}

@Injectable()
export class PortfolioService {
  private readonly MARKET_DATA_URL = process.env.MARKET_DATA_URL || "http://localhost:3002/api";

  constructor(
    private readonly prisma: PrismaService,
    private readonly httpService: HttpService,
    private readonly snapshotService: DailySnapshotService,
  ) {}

  // =====================================================
  // Portfolio CRUD
  // =====================================================

  async getPortfolios(userId: string): Promise<PortfolioResponseDto[]> {
    const portfolios = await this.prisma.portfolio.findMany({
      where: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
      include: {
        _count: {
          select: { positions: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return portfolios.map((p: any) => ({
      id: p.id,
      name: p.name,
      description: p.description ?? undefined,
      ownerId: p.ownerId,
      isDefault: p.isDefault,
      ideaTrackingEnabled: p.ideaTrackingEnabled,
      ideaTimeframe: p.ideaTimeframe,
      lastIdeaScanAt: p.lastIdeaScanAt,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));
  }

  async getPortfolio(id: string, userId: string): Promise<PortfolioWithPositionsDto> {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
      include: {
        positions: true,
        owner: {
          select: { id: true, email: true },
        },
        sync: true,
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    // Filter out closed positions (quantity = 0 or source = CLOSED)
    const openPositions = portfolio.positions.filter(
      (p) => p.quantity > 0 && p.source !== "CLOSED"
    );

    // Fetch current prices for all open positions
    const enrichedPositions = await this.enrichPositionsWithPrices(openPositions);

    return {
      ...portfolio,
      description: portfolio.description ?? undefined,
      positions: enrichedPositions,
    };
  }

  /**
   * Get multiple portfolios by IDs
   * Returns all portfolios that the user has access to (owner or member)
   */
  async getBulkPortfolios(ids: string[], userId: string): Promise<PortfolioWithPositionsDto[]> {
    if (ids.length === 0) {
      return [];
    }

    const portfolios = await this.prisma.portfolio.findMany({
      where: {
        id: { in: ids },
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
      include: {
        positions: true,
        owner: {
          select: { id: true, email: true },
        },
        sync: true,
      },
    });

    // Process each portfolio: filter open positions and enrich with prices
    const enrichedPortfolios = await Promise.all(
      portfolios.map(async (portfolio) => {
        const openPositions = portfolio.positions.filter(
          (p) => p.quantity > 0 && p.source !== "CLOSED"
        );

        const enrichedPositions = await this.enrichPositionsWithPrices(openPositions);

        return {
          ...portfolio,
          description: portfolio.description ?? undefined,
          positions: enrichedPositions,
        };
      })
    );

    return enrichedPortfolios;
  }

  // =====================================================
  // Market Data Integration
  // =====================================================

  /**
   * Normalize staked/locked asset symbols to their underlying trading pair
   * Handles Binance Earn products (Launchpool, Staking, etc.)
   * Examples: LDBNBUSDT -> BNBUSDT, STETHUSDT -> ETHUSDT
   */
  private normalizeSymbolForMarketData(symbol: string): string {
    // Binance Earn product prefixes
    const earnPrefixes = ['LD', 'ST', 'WST', 'BLDT']; // Launchpool, Staking, Wrapped Staking, Launchpad

    for (const prefix of earnPrefixes) {
      if (symbol.startsWith(prefix)) {
        // Remove prefix and return underlying asset
        const underlying = symbol.substring(prefix.length);
        return underlying;
      }
    }

    return symbol;
  }

  private async enrichPositionsWithPrices(positions: any[]): Promise<PositionResponseDto[]> {
    if (positions.length === 0) return [];

    // Create a map of original symbol -> normalized symbol for market data lookup
    const symbolNormalizationMap = new Map<string, string>();
    positions.forEach((p) => {
      const normalized = this.normalizeSymbolForMarketData(p.symbol);
      symbolNormalizationMap.set(p.symbol, normalized);
    });

    // Get unique normalized symbols for market data lookup
    const normalizedSymbols = [...new Set(Array.from(symbolNormalizationMap.values()))];

    try {
      // Fetch current prices from market-data service using normalized symbols
      const { data } = await firstValueFrom(
        this.httpService.get<MarketPrice[]>(
          `${this.MARKET_DATA_URL}/market-data/quotes?symbols=${normalizedSymbols.join(",")}`,
          { timeout: 5000 },
        ),
      );

      // Store full market data (price + change24h) for each normalized symbol
      const marketDataMap = new Map<string, MarketPrice>();
      data.forEach((item) => {
        marketDataMap.set(item.symbol, item);
      });

      // Enrich positions with current prices, recalculate values, and add today's P&L
      return positions.map((position) => {
        // Use normalized symbol to look up market data
        const normalizedSymbol = symbolNormalizationMap.get(position.symbol) || position.symbol;
        const marketData = marketDataMap.get(normalizedSymbol);
        const currentPrice = marketData?.price || position.currentPrice || position.avgCost;
        const marketValue = position.quantity * currentPrice;
        const unrealizedPnl = (currentPrice - position.avgCost) * position.quantity;

        // Calculate today's P&L using snapshot service
        // Pass market data with change24h for crypto positions
        const todayPnl = this.snapshotService.calculateTodayPnl(
          {
            broker: position.broker,
            todayPlVal: position.todayPlVal,
            previousClosePrice: position.previousClosePrice,
            previousDayUnrealizedPnl: position.previousDayUnrealizedPnl,
            unrealizedPnl: position.unrealizedPnl,
            quantity: position.quantity,
          },
          currentPrice,
          {
            change24h: marketData?.change24h,
            previousClose: undefined,
          },
        );
        const todayPnlPercent = this.snapshotService.calculateTodayPnlPercent(
          todayPnl,
          position.previousDayMarketValue,
          marketValue,
        );

        return {
          id: position.id,
          broker: position.broker as BrokerType,
          assetType: position.assetType as AssetType,
          symbol: position.symbol,
          name: position.name,
          quantity: position.quantity,
          avgCost: position.avgCost,
          currentPrice,
          currency: position.currency as any,
          marketValue,
          unrealizedPnl,
          todayPnl,
          todayPnlPercent,
          previousClosePrice: position.previousClosePrice,
          source: position.source || "MANUAL",
          lastSyncedAt: position.lastSyncedAt,
          createdAt: position.createdAt,
          updatedAt: position.updatedAt,
        };
      });
    } catch (error) {
      // If market data fetch fails, return positions with stored prices and today's P&L
      // No market data available, so pass undefined for quote
      return positions.map((position) => {
        const currentPrice = position.currentPrice || position.avgCost;
        const marketValue = position.quantity * currentPrice;
        const todayPnl = this.snapshotService.calculateTodayPnl(
          {
            broker: position.broker,
            todayPlVal: position.todayPlVal,
            previousClosePrice: position.previousClosePrice,
            previousDayUnrealizedPnl: position.previousDayUnrealizedPnl,
            unrealizedPnl: position.unrealizedPnl,
            quantity: position.quantity,
          },
          currentPrice,
          undefined, // Market data fetch failed
        );
        const todayPnlPercent = this.snapshotService.calculateTodayPnlPercent(
          todayPnl,
          position.previousDayMarketValue,
          marketValue,
        );

        return {
          ...this.toPositionResponseDto(position),
          todayPnl,
          todayPnlPercent,
          previousClosePrice: position.previousClosePrice,
        };
      });
    }
  }

  async getSummary(id: string, userId: string): Promise<PortfolioSummaryDto> {
    // Get portfolio with sync configuration
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
      include: {
        sync: true,
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    const positions = await this.prisma.position.findMany({
      where: { portfolioId: id },
    });

    // Filter out closed positions
    const openPositions = positions.filter(
      (p) => p.quantity > 0 && p.source !== "CLOSED"
    );

    if (openPositions.length === 0) {
      return {
        totalValue: 0,
        totalPnL: 0,
        totalPnLPercent: 0,
        positionCount: 0,
      };
    }

    // Check if we have wallet overview from Binance sync
    let walletTotalBalance: number | null = null;
    if (portfolio.sync?.metadata) {
      const metadata = typeof portfolio.sync.metadata === 'string'
        ? JSON.parse(portfolio.sync.metadata)
        : portfolio.sync.metadata;

      if (metadata.walletOverview && Array.isArray(metadata.walletOverview)) {
        // Sum up all active wallet balances from Binance
        walletTotalBalance = metadata.walletOverview
          .filter((w: any) => w.activate)
          .reduce((sum: number, w: any) => sum + w.balance, 0);
      }
    }

    // Fetch current prices for all open positions
    const enrichedPositions = await this.enrichPositionsWithPrices(openPositions);

    const positionsTotal = enrichedPositions.reduce((sum, p) => sum + (p.marketValue || 0), 0);
    const totalCost = enrichedPositions.reduce((sum, p) => sum + (p.avgCost * p.quantity), 0);
    const totalPnL = enrichedPositions.reduce((sum, p) => sum + (p.unrealizedPnl || 0), 0);
    const totalPnLPercent = totalCost > 0 ? (totalPnL / totalCost) * 100 : 0;

    // Use wallet total balance from Binance if available, otherwise use positions total
    // This accounts for all wallet types (Earn, Spot, Margin, etc.) including assets not in positions
    const totalValue = walletTotalBalance !== null ? walletTotalBalance : positionsTotal;

    return {
      totalValue,
      totalPnL,
      totalPnLPercent,
      positionCount: openPositions.length,
    };
  }

  async createPortfolio(userId: string, dto: CreatePortfolioDto): Promise<PortfolioResponseDto> {
    // If setting as default, unset other defaults
    if (dto.isDefault) {
      await this.prisma.portfolio.updateMany({
        where: { ownerId: userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const portfolio = await this.prisma.portfolio.create({
      data: {
        name: dto.name,
        description: dto.description,
        ownerId: userId,
        isDefault: dto.isDefault ?? false,
      },
    });

    return {
      id: portfolio.id,
      name: portfolio.name,
      description: portfolio.description ?? undefined,
      ownerId: portfolio.ownerId,
      isDefault: portfolio.isDefault,
      createdAt: portfolio.createdAt,
      updatedAt: portfolio.updatedAt,
    };
  }

  async updatePortfolio(
    id: string,
    userId: string,
    dto: UpdatePortfolioDto
  ): Promise<PortfolioResponseDto> {
    // Check ownership
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    if (portfolio.ownerId !== userId) {
      throw new ForbiddenException("Only owner can update portfolio");
    }

    // If setting as default, unset other defaults
    if (dto.isDefault) {
      await this.prisma.portfolio.updateMany({
        where: { ownerId: userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const updated = await this.prisma.portfolio.update({
      where: { id },
      data: dto,
    });

    return {
      id: updated.id,
      name: updated.name,
      description: updated.description ?? undefined,
      ownerId: updated.ownerId,
      isDefault: updated.isDefault,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  async deletePortfolio(id: string, userId: string): Promise<void> {
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    if (portfolio.ownerId !== userId) {
      throw new ForbiddenException("Only owner can delete portfolio");
    }

    // Delete all related records in correct order due to foreign key constraints
    // 1. Delete portfolio ideas first (they reference portfolio)
    await this.prisma.investmentIdea.deleteMany({
      where: { portfolioId: id },
    });

    // 2. Delete portfolio sync configuration
    await this.prisma.portfolioSync.deleteMany({
      where: { portfolioId: id },
    });

    // 3. Delete risk limits
    await this.prisma.riskLimits.deleteMany({
      where: { portfolioId: id },
    });

    // 4. Delete portfolio members
    await this.prisma.portfolioMember.deleteMany({
      where: { portfolioId: id },
    });

    // 5. Delete positions
    await this.prisma.position.deleteMany({
      where: { portfolioId: id },
    });

    // 6. Finally delete the portfolio
    await this.prisma.portfolio.delete({
      where: { id },
    });
  }

  // =====================================================
  // Position methods
  // =====================================================

  async getPositions(portfolioId: string, userId: string) {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    const positions = await this.prisma.position.findMany({
      where: { portfolioId },
      include: {
        credential: {
          include: { broker: true },
        },
      },
    });

    return {
      data: positions.map(position => this.toPositionResponseDto(position)),
    };
  }

  async addPosition(portfolioId: string, userId: string, dto: CreatePositionDto) {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId, canTrade: true } } },
        ],
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found or no permission");
    }

    const currentPrice = dto.currentPrice || dto.avgCost;
    const marketValue = dto.quantity * currentPrice;
    const unrealizedPnl = (currentPrice - dto.avgCost) * dto.quantity;

    const position = await this.prisma.position.create({
      data: {
        userId,
        portfolioId,
        symbol: dto.symbol,
        assetType: dto.assetType,
        quantity: dto.quantity,
        avgCost: dto.avgCost,
        currentPrice,
        currency: dto.currency,
        broker: dto.broker,
        source: dto.source || "MANUAL",
        instrumentId: dto.instrumentId,
        marketValue,
        unrealizedPnl,
      },
    });

    // Trigger immediate market data fetch for the new position
    // This ensures we have fresh data right away instead of waiting for scheduler
    this.triggerMarketDataUpdate(dto.symbol, dto.assetType)
      .catch(error => {
        // Log error but don't fail the position creation
        console.error(`Failed to trigger market data update for ${dto.symbol}:`, error instanceof Error ? error.message : String(error));
      });

    return this.toPositionResponseDto(position);
  }

  // =====================================================
  // Legacy position methods (for backward compatibility)
  // =====================================================

  async getPositionsLegacy(
    broker?: string,
    assetType?: string
  ): Promise<PositionResponseDto[]> {
    const where: any = {};
    if (broker) where.broker = broker;
    if (assetType) where.assetType = assetType;

    const positions = await this.prisma.position.findMany({
      where,
      include: {
        credential: {
          include: { broker: true },
        },
      },
    });

    return positions.map(position => this.toPositionResponseDto(position));
  }

  async getPosition(id: string): Promise<PositionResponseDto> {
    const position = await this.prisma.position.findUnique({
      where: { id },
      include: {
        credential: {
          include: { broker: true },
        },
      },
    });

    if (!position) {
      throw new NotFoundException(`Position ${id} not found`);
    }

    return this.toPositionResponseDto(position);
  }

  async createPositionLegacy(userId: string, dto: CreatePositionDto): Promise<PositionResponseDto> {
    // userId comes from JWT in controller

    const position = await this.prisma.position.create({
      data: {
        userId,
        symbol: dto.symbol,
        assetType: dto.assetType,
        quantity: dto.quantity,
        avgCost: dto.avgCost,
        currency: dto.currency,
        broker: dto.broker,
        source: "MANUAL",
      },
    });

    return this.toPositionResponseDto(position);
  }

  async updatePosition(
    id: string,
    dto: UpdatePositionDto
  ): Promise<PositionResponseDto> {
    const position = await this.prisma.position.findUnique({
      where: { id },
    });

    if (!position) {
      throw new NotFoundException(`Position ${id} not found`);
    }

    // If updating a synced position, change source to MANUAL
    const updateData: any = { ...dto };
    if (position.source === "BROKER_SYNC") {
      updateData.source = "MANUAL";
    }

    const updated = await this.prisma.position.update({
      where: { id },
      data: updateData,
    });

    return this.toPositionResponseDto(updated);
  }

  async deletePosition(id: string): Promise<PositionResponseDto> {
    const position = await this.prisma.position.findUnique({
      where: { id },
    });

    if (!position) {
      throw new NotFoundException(`Position ${id} not found`);
    }

    await this.prisma.position.delete({
      where: { id },
    });

    return this.toPositionResponseDto(position);
  }

  async batchDeletePosition(ids: string[]): Promise<{ deleted: number; errors: string[] }> {
    const errors: string[] = [];
    let deleted = 0;

    for (const id of ids) {
      try {
        const position = await this.prisma.position.findUnique({
          where: { id },
        });

        if (!position) {
          errors.push(`Position ${id} not found`);
          continue;
        }

        await this.prisma.position.delete({
          where: { id },
        });

        deleted++;
      } catch (error: any) {
        errors.push(`Failed to delete position ${id}: ${error.message}`);
      }
    }

    return { deleted, errors };
  }

  async updatePositionInPortfolio(
    portfolioId: string,
    positionId: string,
    userId: string,
    dto: UpdatePositionDto
  ): Promise<PositionResponseDto> {
    // Verify portfolio belongs to user
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id: portfolioId },
    });

    if (!portfolio) {
      throw new NotFoundException(`Portfolio ${portfolioId} not found`);
    }

    if (portfolio.ownerId !== userId) {
      throw new ForbiddenException("You can only update positions in your own portfolio");
    }

    // Verify position belongs to portfolio
    const position = await this.prisma.position.findFirst({
      where: {
        id: positionId,
        portfolioId: portfolioId,
      },
    });

    if (!position) {
      throw new NotFoundException(`Position ${positionId} not found in portfolio ${portfolioId}`);
    }

    // If updating a synced position, change source to MANUAL
    const updateData: any = { ...dto };
    if (position.source === "BROKER_SYNC") {
      updateData.source = "MANUAL";
    }

    const updated = await this.prisma.position.update({
      where: { id: positionId },
      data: updateData,
    });

    return this.toPositionResponseDto(updated);
  }

  async getSummaryLegacy(): Promise<any> {
    const positions = await this.prisma.position.findMany();

    return {
      totalValue: 0,
      totalValueUSD: 0,
      totalValueHKD: 0,
      totalValueUSDT: 0,
      totalPnL: 0,
      totalPnLPercent: 0,
      positions: positions.map(position => this.toPositionResponseDto(position)),
      balances: [
        { currency: "USD", available: 0, locked: 0, total: 0 },
        { currency: "HKD", available: 0, locked: 0, total: 0 },
        { currency: "USDT", available: 0, locked: 0, total: 0 },
      ],
      cashValue: 0,
      updatedAt: new Date(),
    };
  }

  async getSnapshots(from?: string, to?: string, limit?: string) {
    return {
      data: [],
      pagination: { from, to, limit: limit ? parseInt(limit) : undefined },
    };
  }

  private toPositionResponseDto(position: any): PositionResponseDto {
    const currentPrice = position.currentPrice || position.avgCost;
    const marketValue = position.quantity * currentPrice;

    // Calculate today's P&L if position data is available
    // No market data available here, so pass undefined for quote
    const todayPnl = this.snapshotService.calculateTodayPnl(
      {
        broker: position.broker,
        todayPlVal: position.todayPlVal,
        previousClosePrice: position.previousClosePrice,
        previousDayUnrealizedPnl: position.previousDayUnrealizedPnl,
        unrealizedPnl: position.unrealizedPnl,
        quantity: position.quantity,
      },
      currentPrice,
      undefined, // No market data available in this context
    );
    const todayPnlPercent = this.snapshotService.calculateTodayPnlPercent(
      todayPnl,
      position.previousDayMarketValue,
      marketValue,
    );

    return {
      id: position.id,
      broker: position.broker as BrokerType,
      assetType: position.assetType as AssetType,
      symbol: position.symbol,
      name: position.name || undefined,
      quantity: position.quantity,
      avgCost: position.avgCost,
      currentPrice: position.currentPrice,
      currency: position.currency as any,
      marketValue: position.marketValue,
      unrealizedPnl: position.unrealizedPnl,
      todayPnl,
      todayPnlPercent,
      previousClosePrice: position.previousClosePrice,
      source: position.source || "MANUAL",
      lastSyncedAt: position.lastSyncedAt,
      createdAt: position.createdAt,
      updatedAt: position.updatedAt,
    };
  }

  // =====================================================
  // Idea Tracking Methods
  // =====================================================

  async updateIdeaTracking(portfolioId: string, userId: string, dto: any) {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    const updated = await this.prisma.portfolio.update({
      where: { id: portfolioId },
      data: {
        ideaTrackingEnabled: dto.enabled,
        ideaTimeframe: dto.ideaTimeframe || null,
        ideaTrackingConfig: dto.config || {},
      },
    });

    return {
      id: updated.id,
      ideaTrackingEnabled: updated.ideaTrackingEnabled,
      ideaTimeframe: updated.ideaTimeframe,
      ideaTrackingConfig: updated.ideaTrackingConfig,
    };
  }

  async getIdeaTrackingConfig(portfolioId: string, userId: string) {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
      select: {
        id: true,
        ideaTrackingEnabled: true,
        ideaTimeframe: true,
        ideaTrackingConfig: true,
        lastIdeaScanAt: true,
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    return portfolio;
  }

  async triggerIdeaScan(portfolioId: string, userId: string, dto: any) {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    if (!portfolio.ideaTrackingEnabled) {
      throw new ForbiddenException("Idea tracking is not enabled for this portfolio");
    }

    // Call Analysis service to generate ideas
    try {
      const ANALYSIS_URL = process.env.ANALYSIS_URL || "http://localhost:3003";
      await firstValueFrom(
        this.httpService.post(
          `${ANALYSIS_URL}/api/api/ideas/scan`,
          {
            portfolioId,
            timeframe: portfolio.ideaTimeframe || "DAILY",
            config: portfolio.ideaTrackingConfig,
          }
        )
      );

      // Update last scan time
      await this.prisma.portfolio.update({
        where: { id: portfolioId },
        data: { lastIdeaScanAt: new Date() },
      });

      return {
        success: true,
        message: "Idea scan initiated successfully",
      };
    } catch (error) {
      console.error("Failed to trigger idea scan:", error);
      throw new Error("Failed to trigger idea scan");
    }
  }

  async getIdeaHistory(portfolioId: string, userId: string, query: any) {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    const where: any = {
      portfolioId,
    };

    if (query.status) {
      where.status = query.status;
    }

    if (query.dataSource) {
      where.dataSource = query.dataSource;
    }

    const ideas = await this.prisma.investmentIdea.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: query.limit ? parseInt(query.limit) : 50,
    });

    return {
      ideas,
      total: ideas.length,
    };
  }

  async getIdeaPerformance(portfolioId: string, userId: string) {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    const ideas = await this.prisma.investmentIdea.findMany({
      where: {
        portfolioId,
        status: { in: ["ACCEPTED", "REJECTED"] },
      },
    });

    const accepted = ideas.filter((i) => i.status === "ACCEPTED");
    const rejected = ideas.filter((i) => i.status === "REJECTED");

    // Calculate performance metrics
    const totalIdeas = ideas.length;
    const acceptanceRate = totalIdeas > 0 ? (accepted.length / totalIdeas) * 100 : 0;

    // Group by data source
    const bySource = ideas.reduce((acc, idea) => {
      const source = idea.dataSource || "UNKNOWN";
      if (!acc[source]) {
        acc[source] = { total: 0, accepted: 0, rejected: 0 };
      }
      acc[source].total++;
      if (idea.status === "ACCEPTED") acc[source].accepted++;
      if (idea.status === "REJECTED") acc[source].rejected++;
      return acc;
    }, {} as Record<string, { total: number; accepted: number; rejected: number }>);

    return {
      totalIdeas,
      acceptedIdeas: accepted.length,
      rejectedIdeas: rejected.length,
      acceptanceRate,
      bySource,
    };
  }

  async handleIdeaAction(portfolioId: string, ideaId: string, userId: string, action: "approve" | "reject") {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    const idea = await this.prisma.investmentIdea.findFirst({
      where: {
        id: ideaId,
        portfolioId,
      },
    });

    if (!idea) {
      throw new NotFoundException("Idea not found");
    }

    const status = action === "approve" ? "ACCEPTED" : "REJECTED";

    await this.prisma.investmentIdea.update({
      where: { id: ideaId },
      data: {
        status,
        updatedAt: new Date(),
      },
    });

    return {
      success: true,
      message: `Idea ${action}d successfully`,
    };
  }

  // =====================================================
  // Market Data Integration
  // =====================================================

  /**
   * Trigger immediate market data fetch for a newly added position
   * Uses Bull Queue for async processing with retries
   */
  private async triggerMarketDataUpdate(symbol: string, assetType?: string): Promise<void> {
    try {
      const marketDataUrl = `${this.MARKET_DATA_URL}/market-data/queue/fetch-quote`;

      // Add job to queue - processed asynchronously with retries
      await firstValueFrom(
        this.httpService.post(marketDataUrl, {
          symbol: symbol.toUpperCase(),
          assetType: assetType || 'STOCK',
          exchange: this.getDefaultExchange(assetType || 'STOCK'),
          priority: this.getPriority(assetType || 'STOCK'),
          updateInterval: this.getUpdateInterval(assetType || 'STOCK'),
        })
      );

      console.log(`✅ Market data job queued for ${symbol} (async with retries)`);
    } catch (error) {
      // Don't throw - log error and continue
      // The position was created successfully, market data update is optional
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.warn(`⚠️  Failed to queue market data job for ${symbol}: ${errorMsg}`);
    }
  }

  /**
   * Get default exchange for asset type
   */
  private getDefaultExchange(assetType: string): string {
    const exchanges: Record<string, string> = {
      'CRYPTO': 'binance',
      'STOCK': 'NASDAQ',
      'ETF': 'NASDAQ',
      'FOREX': 'FOREX',
      'FUTURE': 'CME',
      'OPTION': 'NASDAQ',
      'INDEX': 'NASDAQ',
    };
    return exchanges[assetType] || 'NASDAQ';
  }

  /**
   * Get priority based on asset type (for update frequency)
   */
  private getPriority(assetType: string): number {
    const priorities: Record<string, number> = {
      'CRYPTO': 100,      // Highest - update every 5s
      'FUTURE': 90,
      'MARGIN': 85,
      'STOCK': 50,        // Medium - update every 15s
      'ETF': 50,
      'OPTION': 50,
      'INDEX': 40,
      'FOREX': 20,        // Low - update every 60s
      'MUTUAL_FUND': 10,  // Lowest - update every 5 min
    };
    return priorities[assetType] || 50;
  }

  /**
   * Get update interval in seconds based on asset type
   */
  private getUpdateInterval(assetType: string): number {
    const intervals: Record<string, number> = {
      'CRYPTO': 5,        // 5 seconds
      'FUTURE': 5,
      'MARGIN': 10,
      'STOCK': 15,        // 15 seconds
      'ETF': 15,
      'OPTION': 15,
      'INDEX': 30,
      'FOREX': 60,        // 60 seconds
      'MUTUAL_FUND': 300, // 5 minutes
    };
    return intervals[assetType] || 15;
  }
}

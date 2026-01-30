import { Controller, Get, Post, Put, Patch, Delete, Body, Param, UseGuards, Query } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { PortfolioService } from "./portfolio.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import {
  CreatePositionDto,
  UpdatePositionDto,
  PositionResponseDto,
  PortfolioSummaryDto as LegacyPortfolioSummaryDto,
  CreatePortfolioDto,
  UpdatePortfolioDto,
  PortfolioResponseDto,
  PortfolioWithPositionsDto,
  PortfolioSummaryDto,
} from "./dto";

@ApiTags("portfolios")
@UseGuards(JwtAuthGuard)
@Controller("portfolios")
export class PortfolioController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get()
  @ApiOperation({ summary: "Get user's portfolios" })
  @ApiResponse({ type: [PortfolioResponseDto] })
  async getPortfolios(@CurrentUser() user: any): Promise<PortfolioResponseDto[]> {
    return this.portfolioService.getPortfolios(user.userId);
  }

  @Get("bulk")
  @ApiOperation({ summary: "Get multiple portfolios by IDs" })
  @ApiResponse({ type: [PortfolioWithPositionsDto] })
  async getBulkPortfolios(
    @Query("ids") ids: string,
    @CurrentUser() user: any
  ): Promise<PortfolioWithPositionsDto[]> {
    const portfolioIds = ids.split(",").map((id) => id.trim()).filter((id) => id.length > 0);
    return this.portfolioService.getBulkPortfolios(portfolioIds, user.userId);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get portfolio by ID" })
  @ApiResponse({ type: PortfolioWithPositionsDto })
  async getPortfolio(
    @Param("id") id: string,
    @CurrentUser() user: any
  ): Promise<PortfolioWithPositionsDto> {
    return this.portfolioService.getPortfolio(id, user.userId);
  }

  @Get(":id/summary")
  @ApiOperation({ summary: "Get portfolio summary" })
  @ApiResponse({ type: PortfolioSummaryDto })
  async getSummary(
    @Param("id") id: string,
    @CurrentUser() user: any
  ): Promise<PortfolioSummaryDto> {
    return this.portfolioService.getSummary(id, user.userId);
  }

  @Post()
  @ApiOperation({ summary: "Create new portfolio" })
  @ApiResponse({ type: PortfolioResponseDto })
  async createPortfolio(
    @Body() dto: CreatePortfolioDto,
    @CurrentUser() user: any
  ): Promise<PortfolioResponseDto> {
    return this.portfolioService.createPortfolio(user.userId, dto);
  }

  @Put(":id")
  @ApiOperation({ summary: "Update portfolio" })
  @ApiResponse({ type: PortfolioResponseDto })
  async updatePortfolio(
    @Param("id") id: string,
    @Body() dto: UpdatePortfolioDto,
    @CurrentUser() user: any
  ): Promise<PortfolioResponseDto> {
    return this.portfolioService.updatePortfolio(id, user.userId, dto);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete portfolio" })
  async deletePortfolio(
    @Param("id") id: string,
    @CurrentUser() user: any
  ): Promise<{ message: string }> {
    await this.portfolioService.deletePortfolio(id, user.userId);
    return { message: "Portfolio deleted successfully" };
  }

  @Get(":id/positions")
  @ApiOperation({ summary: "Get portfolio positions" })
  async getPositions(
    @Param("id") id: string,
    @CurrentUser() user: any
  ) {
    return this.portfolioService.getPositions(id, user.userId);
  }

  @Post(":id/positions")
  @ApiOperation({ summary: "Add position to portfolio" })
  async addPosition(
    @Param("id") portfolioId: string,
    @Body() dto: CreatePositionDto,
    @CurrentUser() user: any
  ) {
    return this.portfolioService.addPosition(portfolioId, user.userId, dto);
  }

  @Put(":id/positions/:positionId")
  @ApiOperation({ summary: "Update position in portfolio" })
  async updatePosition(
    @Param("id") portfolioId: string,
    @Param("positionId") positionId: string,
    @Body() dto: UpdatePositionDto,
    @CurrentUser() user: any
  ) {
    return this.portfolioService.updatePositionInPortfolio(portfolioId, positionId, user.userId, dto);
  }

  // Idea Tracking Endpoints
  @Patch(":id/idea-tracking")
  @ApiOperation({ summary: "Update idea tracking settings for portfolio" })
  async updateIdeaTracking(
    @Param("id") id: string,
    @Body() dto: any,
    @CurrentUser() user: any
  ) {
    return this.portfolioService.updateIdeaTracking(id, user.userId, dto);
  }

  @Get(":id/idea-tracking")
  @ApiOperation({ summary: "Get idea tracking settings for portfolio" })
  async getIdeaTrackingConfig(
    @Param("id") id: string,
    @CurrentUser() user: any
  ) {
    return this.portfolioService.getIdeaTrackingConfig(id, user.userId);
  }

  @Post(":id/ideas/scan")
  @ApiOperation({ summary: "Trigger idea scan for portfolio" })
  async triggerIdeaScan(
    @Param("id") id: string,
    @Body() dto: any,
    @CurrentUser() user: any
  ) {
    return this.portfolioService.triggerIdeaScan(id, user.userId, dto || {});
  }

  @Get(":id/ideas/history")
  @ApiOperation({ summary: "Get idea history for portfolio" })
  async getIdeaHistory(
    @Param("id") id: string,
    @Query() query: any,
    @CurrentUser() user: any
  ) {
    return this.portfolioService.getIdeaHistory(id, user.userId, query);
  }

  @Get(":id/ideas/performance")
  @ApiOperation({ summary: "Get idea performance metrics for portfolio" })
  async getIdeaPerformance(
    @Param("id") id: string,
    @CurrentUser() user: any
  ) {
    return this.portfolioService.getIdeaPerformance(id, user.userId);
  }

  @Post(":id/ideas/:ideaId/action")
  @ApiOperation({ summary: "Approve or reject an idea" })
  async handleIdeaAction(
    @Param("id") portfolioId: string,
    @Param("ideaId") ideaId: string,
    @Body() body: { action: "approve" | "reject" },
    @CurrentUser() user: any
  ) {
    return this.portfolioService.handleIdeaAction(portfolioId, ideaId, user.userId, body.action);
  }
}

@ApiTags("positions")
@Controller("positions")
export class PositionsController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get()
  @ApiOperation({ summary: "Get all positions" })
  @ApiResponse({ type: [PositionResponseDto] })
  async getPositions(
    @Param("broker") broker?: string,
    @Param("assetType") assetType?: string
  ): Promise<PositionResponseDto[]> {
    return this.portfolioService.getPositionsLegacy(broker, assetType);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get position by ID" })
  @ApiResponse({ type: PositionResponseDto })
  async getPosition(@Param("id") id: string): Promise<PositionResponseDto> {
    return this.portfolioService.getPosition(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Create new position" })
  @ApiResponse({ type: PositionResponseDto })
  async createPosition(
    @Body() createPositionDto: CreatePositionDto,
    @CurrentUser() user: any
  ): Promise<PositionResponseDto> {
    return this.portfolioService.createPositionLegacy(user.userId, createPositionDto);
  }

  @Put(":id")
  @ApiOperation({ summary: "Update position" })
  @ApiResponse({ type: PositionResponseDto })
  async updatePosition(
    @Param("id") id: string,
    @Body() updatePositionDto: UpdatePositionDto
  ): Promise<PositionResponseDto> {
    return this.portfolioService.updatePosition(id, updatePositionDto);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete position" })
  @ApiResponse({ type: PositionResponseDto })
  async deletePosition(@Param("id") id: string): Promise<PositionResponseDto> {
    return this.portfolioService.deletePosition(id);
  }

  @Post("batch-delete")
  @ApiOperation({ summary: "Delete multiple positions" })
  @ApiResponse({ schema: {
    type: 'object',
    properties: {
      deleted: { type: 'number' },
      errors: { type: 'array', items: { type: 'string' } }
    }
  }})
  async batchDelete(@Body() body: { ids: string[] }): Promise<{ deleted: number; errors: string[] }> {
    return this.portfolioService.batchDeletePosition(body.ids);
  }
}

@ApiTags("portfolio")
@Controller("portfolio")
export class PortfolioSummaryController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get("summary")
  @ApiOperation({ summary: "Get portfolio summary" })
  @ApiResponse({ type: LegacyPortfolioSummaryDto })
  async getSummary(): Promise<LegacyPortfolioSummaryDto> {
    return this.portfolioService.getSummaryLegacy();
  }

  @Get("snapshot")
  @ApiOperation({ summary: "Get portfolio snapshots" })
  async getSnapshots(
    @Param("from") from?: string,
    @Param("to") to?: string,
    @Param("limit") limit?: string
  ) {
    return this.portfolioService.getSnapshots(from, to, limit);
  }
}

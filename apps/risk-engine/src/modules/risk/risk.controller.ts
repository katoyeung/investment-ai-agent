import { Controller, Get, Post, Body, Param } from "@nestjs/common";
import { RiskService, RiskMetrics } from "./risk.service";

@Controller("api/risk")
export class RiskController {
  constructor(private readonly riskService: RiskService) {}

  @Get("summary/:userId")
  async getSummary(@Param("userId") userId: string): Promise<{
    metrics: RiskMetrics;
    limits: any;
    unacknowledgedAlerts: any[];
  }> {
    return this.riskService.getRiskSummary(userId);
  }

  @Get("metrics/:userId")
  async getMetrics(@Param("userId") userId: string): Promise<RiskMetrics> {
    return this.riskService.calculatePortfolioRisk(userId);
  }

  @Post("check/:userId")
  async checkLimits(@Param("userId") userId: string, @Body() order: any): Promise<{ allowed: boolean; reason?: string }> {
    return this.riskService.checkRiskLimits(userId, order);
  }
}

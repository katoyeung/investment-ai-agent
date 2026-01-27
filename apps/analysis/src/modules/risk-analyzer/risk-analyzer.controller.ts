import { Controller, Get, Post, Param, Body, Query } from "@nestjs/common";
import { PortfolioRiskAnalyzerService } from "./portfolio-risk-analyzer.service";

@Controller("risk-analysis")
export class RiskAnalyzerController {
  constructor(private readonly riskService: PortfolioRiskAnalyzerService) {}

  @Get("concentration/:portfolioId")
  async getConcentration(@Param("portfolioId") portfolioId: string) {
    const result = await this.riskService.analyzeConcentration(portfolioId);
    return { success: true, data: result };
  }

  @Get("correlation/:portfolioId")
  async getCorrelation(@Param("portfolioId") portfolioId: string) {
    const result = await this.riskService.calculateCorrelationMatrix(portfolioId);
    return { success: true, data: result };
  }

  @Get("var/:portfolioId")
  async getVaR(
    @Param("portfolioId") portfolioId: string,
    @Query("confidence") confidence?: string,
    @Query("timeHorizon") timeHorizon?: "1d" | "1w" | "1m"
  ) {
    const result = await this.riskService.calculateVaR(
      portfolioId,
      confidence ? parseFloat(confidence) : 0.95,
      timeHorizon || "1d"
    );
    return { success: true, data: result };
  }

  @Get("exposure/:portfolioId")
  async getExposure(@Param("portfolioId") portfolioId: string) {
    const result = await this.riskService.analyzeExposure(portfolioId);
    return { success: true, data: result };
  }

  @Get("summary/:portfolioId")
  async getRiskSummary(@Param("portfolioId") portfolioId: string) {
    const result = await this.riskService.getPortfolioRiskSummary(portfolioId);
    return { success: true, data: result };
  }

  @Post("analyze")
  async analyzePortfolio(
    @Body()
    body: {
      portfolioId: string;
      confidence?: number;
      timeHorizon?: "1d" | "1w" | "1m";
    }
  ) {
    const result = await this.riskService.getPortfolioRiskSummary(body.portfolioId);
    return { success: true, data: result };
  }
}

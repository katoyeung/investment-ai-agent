import { Controller, Get, Param } from "@nestjs/common";
import { AnalysisService } from "./analysis.service";

@Controller("api/analysis")
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Get("technical/:symbol")
  async getTechnical(@Param("symbol") symbol: string) {
    return this.analysisService.calculateTechnicalIndicators(symbol);
  }

  @Get("sentiment/:symbol")
  async getSentiment(@Param("symbol") symbol: string) {
    return this.analysisService.getMarketSentiment(symbol);
  }

  @Get("combined/:symbol")
  async getCombined(@Param("symbol") symbol: string) {
    return this.analysisService.getCombinedAnalysis(symbol);
  }
}

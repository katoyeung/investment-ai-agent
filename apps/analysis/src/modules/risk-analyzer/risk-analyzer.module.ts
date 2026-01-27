import { Module } from "@nestjs/common";
import { PortfolioRiskAnalyzerService } from "./portfolio-risk-analyzer.service";

@Module({
  providers: [PortfolioRiskAnalyzerService],
  exports: [PortfolioRiskAnalyzerService],
})
export class RiskAnalyzerModule {}

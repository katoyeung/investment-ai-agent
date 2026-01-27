import { Controller, Get, Query, Param } from "@nestjs/common";
import { EnhancedDataCollectorService } from "./enhanced-data-collector.service";

@Controller("market-data")
export class DataCollectorController {
  constructor(private readonly collectorService: EnhancedDataCollectorService) {}

  @Get("financial/:symbol")
  async getFinancialData(@Param("symbol") symbol: string) {
    const result = await this.collectorService.getFinancialData(
      symbol.toUpperCase()
    );
    return { success: result.success, data: result.data, source: result.source, error: result.error };
  }

  @Get("trend/:symbol")
  async getTrendAnalysis(
    @Param("symbol") symbol: string,
    @Query("assetType") assetType?: string
  ) {
    const result = await this.collectorService.getTrendAnalysis(
      symbol.toUpperCase(),
      assetType || "STOCK"
    );
    return { success: result.success, data: result.data, source: result.source, error: result.error };
  }

  @Get("fund-flow/:symbol")
  async getFundFlow(
    @Param("symbol") symbol: string,
    @Query("assetType") assetType?: string
  ) {
    const result = await this.collectorService.getFundFlow(
      symbol.toUpperCase(),
      assetType || "CRYPTO"
    );
    return { success: !!result, data: result };
  }

  @Get("institutional/:symbol")
  async getInstitutionalHoldings(@Param("symbol") symbol: string) {
    const result = await this.collectorService.getInstitutionalHoldings(
      symbol.toUpperCase()
    );
    return { success: !!result, data: result };
  }

  @Get("analyst-ratings/:symbol")
  async getAnalystRatings(@Param("symbol") symbol: string) {
    const result = await this.collectorService.getAnalystRatings(
      symbol.toUpperCase()
    );
    return { success: !!result, data: result };
  }

  @Get("technical/:symbol")
  async getEnhancedTechnicalIndicators(
    @Param("symbol") symbol: string,
    @Query("assetType") assetType?: string
  ) {
    // This would require fetching candles first
    // For now, return a placeholder response
    return {
      success: false,
      message: "Use the idea-agent service for technical analysis",
    };
  }

  @Get("fibonacci/:symbol")
  async getFibonacciAnalysis(
    @Param("symbol") symbol: string,
    @Query("assetType") assetType?: string
  ) {
    const result = await this.collectorService.getFibonacciAnalysis(
      symbol.toUpperCase(),
      assetType || "STOCK"
    );

    return result;
  }
}

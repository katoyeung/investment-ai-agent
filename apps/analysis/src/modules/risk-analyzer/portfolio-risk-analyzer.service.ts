import { Injectable, Logger } from "@nestjs/common";
import { prisma } from "@investment-ai/database";

/**
 * Concentration risk metrics
 */
export interface ConcentrationMetrics {
  totalPositions: number;
  topPositionExposure: number; // Percentage of portfolio in largest position
  top3PositionsExposure: number; // Percentage in top 3 positions
  top5PositionsExposure: number; // Percentage in top 5 positions
  herfindahlIndex: number; // Market concentration measure (0-10000)
  concentrationRisk: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  largestPositions: {
    symbol: string;
    percentage: number;
    value: number;
  }[];
}

/**
 * Correlation matrix for portfolio assets
 */
export interface CorrelationMatrix {
  symbols: string[];
  matrix: number[][];
  averageCorrelation: number;
  highestCorrelation: { symbol1: string; symbol2: string; value: number };
  lowestCorrelation: { symbol1: string; symbol2: string; value: number };
  diversificationScore: number; // 0-100, higher = more diversified
}

/**
 * Value at Risk (VaR) results
 */
export interface VaRResult {
  confidence: number; // e.g., 0.95 for 95% confidence
  varAbsolute: number; // Absolute dollar amount at risk
  varPercentage: number; // Percentage of portfolio value
  expectedShortfall: number; // Average loss beyond VaR (CVaR)
  timeHorizon: string; // e.g., "1d", "1w", "1m"
  methodology: "HISTORICAL" | "PARAMETRIC" | "MONTE_CARLO";
}

/**
 * Exposure analysis
 */
export interface ExposureAnalysis {
  sectorExposure: {
    sector: string;
    percentage: number;
    count: number;
  }[];
  regionExposure: {
    region: string;
    percentage: number;
    count: number;
  }[];
  currencyExposure: {
    currency: string;
    percentage: number;
  }[];
  assetTypeExposure: {
    type: "CRYPTO" | "STOCK" | "ETF" | "FUND" | "OTHER";
    percentage: number;
    count: number;
  }[];
}

/**
 * Portfolio risk summary
 */
export interface PortfolioRiskSummary {
  portfolioId: string;
  portfolioName: string;
  totalValue: number;
  concentration: ConcentrationMetrics;
  correlation: CorrelationMatrix;
  var: VaRResult;
  exposure: ExposureAnalysis;
  overallRiskScore: number; // 0-100
  riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  recommendations: string[];
}

@Injectable()
export class PortfolioRiskAnalyzerService {
  private readonly logger = new Logger(PortfolioRiskAnalyzerService.name);

  constructor() {}

  async onModuleInit() {
    this.logger.log("Portfolio Risk Analyzer Service initialized");
  }

  /**
   * Analyze portfolio concentration risk
   */
  async analyzeConcentration(portfolioId: string): Promise<ConcentrationMetrics> {
    try {
      this.logger.log(`Analyzing concentration for portfolio ${portfolioId}`);

      const positions = await prisma.position.findMany({
        where: { portfolioId, quantity: { gt: 0 } },
      });

      if (positions.length === 0) {
        return {
          totalPositions: 0,
          topPositionExposure: 0,
          top3PositionsExposure: 0,
          top5PositionsExposure: 0,
          herfindahlIndex: 0,
          concentrationRisk: "LOW",
          largestPositions: [],
        };
      }

      const totalValue = positions.reduce((sum, p) => sum + (p.marketValue || 0), 0);

      // Sort positions by value (descending)
      const sortedPositions = positions
        .map((p) => ({
          symbol: p.symbol,
          value: p.marketValue || 0,
          percentage: totalValue > 0 ? ((p.marketValue || 0) / totalValue) * 100 : 0,
        }))
        .sort((a, b) => b.value - a.value);

      // Calculate concentration metrics
      const topPositionExposure = sortedPositions[0]?.percentage || 0;
      const top3PositionsExposure = sortedPositions.slice(0, 3).reduce((sum, p) => sum + p.percentage, 0);
      const top5PositionsExposure = sortedPositions.slice(0, 5).reduce((sum, p) => sum + p.percentage, 0);

      // Calculate Herfindahl-Hirschman Index (HHI)
      // HHI = sum of squared market shares (in percentage points)
      const herfindahlIndex = sortedPositions.reduce(
        (sum, p) => sum + Math.pow(p.percentage, 2),
        0
      );

      // Determine concentration risk level
      let concentrationRisk: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
      if (herfindahlIndex < 1500) {
        concentrationRisk = "LOW";
      } else if (herfindahlIndex < 2500) {
        concentrationRisk = "MEDIUM";
      } else if (herfindahlIndex < 4000) {
        concentrationRisk = "HIGH";
      } else {
        concentrationRisk = "CRITICAL";
      }

      return {
        totalPositions: positions.length,
        topPositionExposure,
        top3PositionsExposure,
        top5PositionsExposure,
        herfindahlIndex,
        concentrationRisk,
        largestPositions: sortedPositions.slice(0, 10).map((p) => ({
          symbol: p.symbol,
          percentage: p.percentage,
          value: p.value,
        })),
      };
    } catch (error: any) {
      this.logger.error(`Error analyzing concentration: ${error.message}`);
      throw error;
    }
  }

  /**
   * Calculate correlation matrix for portfolio assets
   * Note: This is a simplified implementation. In production, you would:
   * - Fetch historical price data for all assets
   * - Calculate daily returns
   * - Compute correlation coefficients between all pairs
   */
  async calculateCorrelationMatrix(portfolioId: string): Promise<CorrelationMatrix> {
    try {
      this.logger.log(`Calculating correlation matrix for portfolio ${portfolioId}`);

      const positions = await prisma.position.findMany({
        where: { portfolioId, quantity: { gt: 0 } },
        take: 20, // Limit to top 20 positions
      });

      if (positions.length < 2) {
        return {
          symbols: positions.map((p) => p.symbol),
          matrix: [],
          averageCorrelation: 0,
          highestCorrelation: { symbol1: "", symbol2: "", value: 0 },
          lowestCorrelation: { symbol1: "", symbol2: "", value: 0 },
          diversificationScore: 100,
        };
      }

      const symbols = positions.map((p) => p.symbol);
      const size = symbols.length;

      // Initialize correlation matrix with 1s on diagonal
      const matrix: number[][] = Array(size)
        .fill(0)
        .map(() => Array(size).fill(0));
      for (let i = 0; i < size; i++) {
        matrix[i][i] = 1;
      }

      // Fetch historical data for correlation calculation
      // For now, use simplified correlation based on asset types
      const correlationData = await this.fetchCorrelationData(symbols);

      let totalCorrelation = 0;
      let correlationCount = 0;
      let highestCorr = { symbol1: "", symbol2: "", value: -Infinity };
      let lowestCorr = { symbol1: "", symbol2: "", value: Infinity };

      for (let i = 0; i < size; i++) {
        for (let j = i + 1; j < size; j++) {
          const correlation = correlationData[`${symbols[i]}-${symbols[j]}`] || 0;
          matrix[i][j] = correlation;
          matrix[j][i] = correlation;

          totalCorrelation += Math.abs(correlation);
          correlationCount++;

          if (correlation > highestCorr.value) {
            highestCorr = { symbol1: symbols[i], symbol2: symbols[j], value: correlation };
          }
          if (correlation < lowestCorr.value) {
            lowestCorr = { symbol1: symbols[i], symbol2: symbols[j], value: correlation };
          }
        }
      }

      const averageCorrelation = correlationCount > 0 ? totalCorrelation / correlationCount : 0;
      const diversificationScore = Math.max(0, 100 - averageCorrelation * 100);

      return {
        symbols,
        matrix,
        averageCorrelation,
        highestCorrelation: highestCorr.value > -Infinity ? highestCorr : { symbol1: symbols[0], symbol2: symbols[1], value: 0 },
        lowestCorrelation: lowestCorr.value < Infinity ? lowestCorr : { symbol1: symbols[0], symbol2: symbols[1], value: 0 },
        diversificationScore,
      };
    } catch (error: any) {
      this.logger.error(`Error calculating correlation matrix: ${error.message}`);
      throw error;
    }
  }

  /**
   * Calculate Value at Risk (VaR)
   */
  async calculateVaR(
    portfolioId: string,
    confidence: number = 0.95,
    timeHorizon: "1d" | "1w" | "1m" = "1d"
  ): Promise<VaRResult> {
    try {
      this.logger.log(`Calculating VaR for portfolio ${portfolioId} at ${confidence * 100}% confidence`);

      const positions = await prisma.position.findMany({
        where: { portfolioId, quantity: { gt: 0 } },
      });

      const totalValue = positions.reduce((sum, p) => sum + (p.marketValue || 0), 0);

      if (totalValue === 0) {
        return {
          confidence,
          varAbsolute: 0,
          varPercentage: 0,
          expectedShortfall: 0,
          timeHorizon,
          methodology: "HISTORICAL",
        };
      }

      // Use historical simulation method
      // Fetch historical returns for each position
      const portfolioReturns = await this.getHistoricalPortfolioReturns(positions, timeHorizon);

      if (portfolioReturns.length === 0) {
        // Fallback to parametric method if no historical data
        return this.calculateParametricVaR(positions, totalValue, confidence, timeHorizon);
      }

      // Calculate VaR using historical method
      const sortedReturns = portfolioReturns.sort((a, b) => a - b);
      const varIndex = Math.floor((1 - confidence) * sortedReturns.length);
      const varReturn = sortedReturns[varIndex];

      const varAbsolute = Math.abs(varReturn * totalValue);
      const varPercentage = Math.abs(varReturn) * 100;

      // Calculate Expected Shortfall (CVaR) - average loss beyond VaR
      const tailLosses = sortedReturns.slice(0, varIndex);
      const expectedShortfallReturn =
        tailLosses.length > 0
          ? tailLosses.reduce((sum, r) => sum + r, 0) / tailLosses.length
          : varReturn;
      const expectedShortfall = Math.abs(expectedShortfallReturn * totalValue);

      return {
        confidence,
        varAbsolute,
        varPercentage,
        expectedShortfall,
        timeHorizon,
        methodology: "HISTORICAL",
      };
    } catch (error: any) {
      this.logger.error(`Error calculating VaR: ${error.message}`);
      throw error;
    }
  }

  /**
   * Analyze portfolio exposure by sector, region, currency, and asset type
   */
  async analyzeExposure(portfolioId: string): Promise<ExposureAnalysis> {
    try {
      this.logger.log(`Analyzing exposure for portfolio ${portfolioId}`);

      const positions = await prisma.position.findMany({
        where: { portfolioId, quantity: { gt: 0 } },
      });

      const totalValue = positions.reduce((sum, p) => sum + (p.marketValue || 0), 0);

      if (totalValue === 0) {
        return {
          sectorExposure: [],
          regionExposure: [],
          currencyExposure: [],
          assetTypeExposure: [],
        };
      }

      // Analyze by asset type
      const assetTypeMap = new Map<string, { value: number; count: number }>();
      positions.forEach((p) => {
        const type = p.assetType || "OTHER";
        const current = assetTypeMap.get(type) || { value: 0, count: 0 };
        assetTypeMap.set(type, {
          value: current.value + (p.marketValue || 0),
          count: current.count + 1,
        });
      });

      const assetTypeExposure = Array.from(assetTypeMap.entries()).map(([type, data]) => ({
        type: type as any,
        percentage: (data.value / totalValue) * 100,
        count: data.count,
      }));

      // Analyze by currency (inferred from symbol)
      const currencyMap = new Map<string, number>();
      positions.forEach((p) => {
        const currency = this.inferCurrency(p.symbol);
        const current = currencyMap.get(currency) || 0;
        currencyMap.set(currency, current + (p.marketValue || 0));
      });

      const currencyExposure = Array.from(currencyMap.entries()).map(([currency, value]) => ({
        currency,
        percentage: (value / totalValue) * 100,
      }));

      // Sector and region analysis would require additional data
      // For now, return placeholders
      return {
        sectorExposure: [],
        regionExposure: [],
        currencyExposure,
        assetTypeExposure,
      };
    } catch (error: any) {
      this.logger.error(`Error analyzing exposure: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get comprehensive portfolio risk summary
   */
  async getPortfolioRiskSummary(portfolioId: string): Promise<PortfolioRiskSummary> {
    try {
      this.logger.log(`Generating risk summary for portfolio ${portfolioId}`);

      const portfolio = await prisma.portfolio.findUnique({
        where: { id: portfolioId },
      });

      if (!portfolio) {
        throw new Error(`Portfolio ${portfolioId} not found`);
      }

      const positions = await prisma.position.findMany({
        where: { portfolioId, quantity: { gt: 0 } },
      });
      const totalValue = positions.reduce((sum, p) => sum + (p.marketValue || 0), 0);

      // Calculate all risk metrics
      const [concentration, correlation, varResult, exposure] = await Promise.all([
        this.analyzeConcentration(portfolioId),
        this.calculateCorrelationMatrix(portfolioId),
        this.calculateVaR(portfolioId),
        this.analyzeExposure(portfolioId),
      ]);

      // Calculate overall risk score (0-100)
      const riskScore = this.calculateOverallRiskScore(concentration, correlation, varResult);

      // Determine risk level
      let riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
      if (riskScore < 25) {
        riskLevel = "LOW";
      } else if (riskScore < 50) {
        riskLevel = "MEDIUM";
      } else if (riskScore < 75) {
        riskLevel = "HIGH";
      } else {
        riskLevel = "CRITICAL";
      }

      // Generate recommendations
      const recommendations = this.generateRiskRecommendations(concentration, correlation, varResult, exposure);

      return {
        portfolioId,
        portfolioName: portfolio.name,
        totalValue,
        concentration,
        correlation,
        var: varResult,
        exposure,
        overallRiskScore: riskScore,
        riskLevel,
        recommendations,
      };
    } catch (error: any) {
      this.logger.error(`Error generating risk summary: ${error.message}`);
      throw error;
    }
  }

  // Private helper methods

  private async fetchCorrelationData(symbols: string[]): Promise<Record<string, number>> {
    // In production, fetch historical price data and calculate correlations
    // For now, return simplified correlation based on asset types
    const data: Record<string, number> = {};

    // Crypto correlations
    const cryptoSymbols = symbols.filter((s) => s.includes("USDT") || s.length <= 6);
    cryptoSymbols.forEach((s1, i) => {
      cryptoSymbols.slice(i + 1).forEach((s2) => {
        data[`${s1}-${s2}`] = 0.7; // High correlation among cryptos
      });
    });

    // Stock correlations (simplified)
    const stockSymbols = symbols.filter((s) => s.includes(".US") || s.includes(".HK"));
    stockSymbols.forEach((s1, i) => {
      stockSymbols.slice(i + 1).forEach((s2) => {
        data[`${s1}-${s2}`] = 0.5; // Moderate correlation among stocks
      });
    });

    return data;
  }

  private async getHistoricalPortfolioReturns(positions: any[], timeHorizon: string): Promise<number[]> {
    // In production, fetch historical price data and calculate returns
    // For now, return empty array to trigger fallback to parametric method
    return [];
  }

  private calculateParametricVaR(
    positions: any[],
    totalValue: number,
    confidence: number,
    timeHorizon: string
  ): VaRResult {
    // Simplified parametric VaR using assumed volatility
    const zScore = confidence === 0.95 ? 1.65 : confidence === 0.99 ? 2.33 : 1.65;

    // Assume portfolio volatility of 2% daily (conservative)
    const dailyVolatility = 0.02;

    // Adjust for time horizon
    const timeMultiplier = timeHorizon === "1d" ? 1 : timeHorizon === "1w" ? Math.sqrt(7) : Math.sqrt(30);
    const portfolioVolatility = dailyVolatility * timeMultiplier;

    const varPercentage = zScore * portfolioVolatility * 100;
    const varAbsolute = (varPercentage / 100) * totalValue;
    const expectedShortfall = varAbsolute * 1.2; // Assume 20% worse than VaR

    return {
      confidence,
      varAbsolute,
      varPercentage,
      expectedShortfall,
      timeHorizon,
      methodology: "PARAMETRIC",
    };
  }

  private inferCurrency(symbol: string): string {
    if (symbol.endsWith(".US") || symbol.includes(".US")) {
      return "USD";
    } else if (symbol.endsWith(".HK") || symbol.includes(".HK")) {
      return "HKD";
    } else if (symbol.includes("USDT")) {
      return "USDT";
    } else if (symbol.includes("BUSD")) {
      return "BUSD";
    } else if (symbol.includes("EUR")) {
      return "EUR";
    }
    return "USD"; // Default
  }

  private calculateOverallRiskScore(
    concentration: ConcentrationMetrics,
    correlation: CorrelationMatrix,
    varResult: VaRResult
  ): number {
    let score = 0;

    // Concentration risk (0-40 points)
    if (concentration.concentrationRisk === "CRITICAL") {
      score += 40;
    } else if (concentration.concentrationRisk === "HIGH") {
      score += 30;
    } else if (concentration.concentrationRisk === "MEDIUM") {
      score += 20;
    } else {
      score += 10;
    }

    // Correlation risk (0-30 points)
    const correlationScore = (1 - correlation.diversificationScore / 100) * 30;
    score += correlationScore;

    // VaR risk (0-30 points)
    if (varResult.varPercentage > 10) {
      score += 30;
    } else if (varResult.varPercentage > 5) {
      score += 20;
    } else if (varResult.varPercentage > 2) {
      score += 10;
    } else {
      score += 5;
    }

    return Math.min(100, Math.round(score));
  }

  private generateRiskRecommendations(
    concentration: ConcentrationMetrics,
    correlation: CorrelationMatrix,
    varResult: VaRResult,
    exposure: ExposureAnalysis
  ): string[] {
    const recommendations: string[] = [];

    // Concentration recommendations
    if (concentration.concentrationRisk === "CRITICAL" || concentration.concentrationRisk === "HIGH") {
      recommendations.push(
        `Consider reducing position in ${concentration.largestPositions[0]?.symbol} to lower concentration risk`
      );
      recommendations.push("Diversify portfolio across more assets to reduce concentration");
    }

    // Correlation recommendations
    if (correlation.diversificationScore < 50) {
      recommendations.push("Portfolio has low diversification. Consider adding uncorrelated assets");
    }

    // VaR recommendations
    if (varResult.varPercentage > 5) {
      recommendations.push("Portfolio has high Value at Risk. Consider reducing position sizes");
    }

    // Currency exposure recommendations
    const usdExposure = exposure.currencyExposure.find((c) => c.currency === "USD");
    if (usdExposure && usdExposure.percentage > 80) {
      recommendations.push("Consider diversifying currency exposure to reduce USD concentration risk");
    }

    // Asset type recommendations
    const cryptoExposure = exposure.assetTypeExposure.find((a) => a.type === "CRYPTO");
    if (cryptoExposure && cryptoExposure.percentage > 50) {
      recommendations.push("Crypto exposure is high. Consider balancing with traditional assets");
    }

    return recommendations;
  }
}

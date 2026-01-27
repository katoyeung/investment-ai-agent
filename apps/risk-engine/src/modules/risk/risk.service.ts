import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { prisma } from "@investment-ai/database";
import { correlation, maxDrawdown } from "@investment-ai/shared";
import * as ss from "simple-statistics";

export interface RiskMetrics {
  var95: number;
  var99: number;
  cvar95: number;
  maxDrawdown: number;
  maxDrawdownPercent: number;
  volatility: number;
  beta?: number;
}

@Injectable()
export class RiskService {
  private readonly logger = new Logger(RiskService.name);

  async calculatePortfolioRisk(userId: string): Promise<RiskMetrics> {
    // Get positions
    const positions = await prisma.position.findMany({
      where: { userId, quantity: { gt: 0 } },
    });

    if (positions.length === 0) {
      return {
        var95: 0,
        var99: 0,
        cvar95: 0,
        maxDrawdown: 0,
        maxDrawdownPercent: 0,
        volatility: 0,
      };
    }

    // Calculate returns from historical data
    const returns: number[] = [];
    for (const position of positions) {
      const historical = await prisma.marketData.findMany({
        where: { symbol: position.symbol },
        orderBy: { time: "asc" },
        take: 90,
      });

      for (let i = 1; i < historical.length; i++) {
        returns.push(
          (historical[i].close - historical[i - 1].close) / historical[i - 1].close
        );
      }
    }

    if (returns.length === 0) {
      return {
        var95: 0,
        var99: 0,
        cvar95: 0,
        maxDrawdown: 0,
        maxDrawdownPercent: 0,
        volatility: 0,
      };
    }

    // Calculate VaR using historical method
    const sortedReturns = [...returns].sort((a, b) => a - b);
    const var95Idx = Math.floor(sortedReturns.length * 0.05);
    const var99Idx = Math.floor(sortedReturns.length * 0.01);

    const var95 = sortedReturns[var95Idx];
    const var99 = sortedReturns[var99Idx];

    // Calculate CVaR (Expected Shortfall)
    const var95Returns = sortedReturns.slice(0, var95Idx);
    const cvar95 = ss.mean(var95Returns);

    // Calculate volatility
    const volatility = ss.standardDeviation(returns);

    // Calculate max drawdown from equity curve
    const portfolioValue = positions.reduce((sum, p) => sum + (p.marketValue || 0), 0);
    const drawdown = maxDrawdown([portfolioValue]);

    return {
      var95: Math.abs(var95),
      var99: Math.abs(var99),
      cvar95: Math.abs(cvar95),
      maxDrawdown: drawdown.maxDrawdown,
      maxDrawdownPercent: drawdown.maxDrawdownPercent,
      volatility,
    };
  }

  @Cron("0 */15 * * * *")
  async updateCorrelationMatrix() {
    this.logger.log("Updating correlation matrix...");

    const positions = await prisma.position.findMany({
      where: { quantity: { gt: 0 } },
      distinct: ["symbol"],
    });

    const symbols = positions.map((p) => p.symbol);

    for (let i = 0; i < symbols.length; i++) {
      for (let j = i + 1; j < symbols.length; j++) {
        const corr = await this.calculateCorrelation(symbols[i], symbols[j]);

        if (corr !== null) {
          await prisma.correlationPair.create({
            data: {
              assetA: symbols[i],
              assetB: symbols[j],
              correlation: corr,
            },
          });

          // Alert on high correlation
          if (Math.abs(corr) > 0.8) {
            await this.createRiskAlert(
              "HIGH_CORRELATION",
              "MEDIUM",
              `High correlation detected between ${symbols[i]} and ${symbols[j]}: ${corr.toFixed(2)}`
            );
          }
        }
      }
    }

    this.logger.log(`Correlation matrix updated for ${symbols.length} symbols`);
  }

  private async calculateCorrelation(
    symbolA: string,
    symbolB: string
  ): Promise<number | null> {
    const [dataA, dataB] = await Promise.all([
      prisma.marketData.findMany({
        where: { symbol: symbolA },
        orderBy: { time: "asc" },
        take: 90,
      }),
      prisma.marketData.findMany({
        where: { symbol: symbolB },
        orderBy: { time: "asc" },
        take: 90,
      }),
    ]);

    if (dataA.length < 30 || dataB.length < 30) {
      return null;
    }

    // Calculate returns
    const returnsA = dataA.slice(1).map((d, i) => (d.close - dataA[i].close) / dataA[i].close);
    const returnsB = dataB.slice(1).map((d, i) => (d.close - dataB[i].close) / dataB[i].close);

    // Use same length
    const minLength = Math.min(returnsA.length, returnsB.length);
    const slicedA = returnsA.slice(-minLength);
    const slicedB = returnsB.slice(-minLength);

    return correlation(slicedA, slicedB);
  }

  async checkRiskLimits(userId: string, order: any): Promise<{ allowed: boolean; reason?: string }> {
    // Get user's default portfolio
    const portfolio = await prisma.portfolio.findFirst({
      where: { ownerId: userId, isDefault: true },
    });

    if (!portfolio) {
      return { allowed: true };
    }

    const limits = await prisma.riskLimits.findUnique({
      where: { portfolioId: portfolio.id },
    });

    if (!limits) {
      return { allowed: true };
    }

    const positions = await prisma.position.findMany({ where: { userId } });
    const totalValue = positions.reduce((sum, p) => sum + (p.marketValue || 0), 0);

    // Check position size limit
    const orderValue = order.quantity * (order.price || 0);
    const positionPct = (orderValue / totalValue) * 100;
    if (positionPct > limits.maxPositionPct) {
      return {
        allowed: false,
        reason: `Position size (${positionPct.toFixed(2)}%) exceeds limit (${limits.maxPositionPct}%)`,
      };
    }

    return { allowed: true };
  }

  async getRiskSummary(userId: string): Promise<{
    metrics: RiskMetrics;
    limits: any;
    unacknowledgedAlerts: any[];
  }> {
    // Get user's default portfolio
    const portfolio = await prisma.portfolio.findFirst({
      where: { ownerId: userId, isDefault: true },
    });

    const [metrics, limits, alerts] = await Promise.all([
      this.calculatePortfolioRisk(userId),
      portfolio
        ? prisma.riskLimits.findUnique({
            where: { portfolioId: portfolio.id },
          })
        : null,
      prisma.riskAlert.findMany({
        where: { userId, acknowledged: false },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    return {
      metrics,
      limits,
      unacknowledgedAlerts: alerts,
    };
  }

  private async createRiskAlert(type: string, severity: string, message: string) {
    await prisma.riskAlert.create({
      data: {
        type,
        severity,
        message,
        acknowledged: false,
      },
    });
  }
}

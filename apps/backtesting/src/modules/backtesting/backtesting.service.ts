import { Injectable, Logger } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bull";
import { Queue } from "bull";
import { prisma, MarketData } from "@investment-ai/database";
import { maxDrawdown, sharpeRatio } from "@investment-ai/shared";

interface BacktestConfig {
  strategyId: string;
  symbols: string[];
  startDate: Date;
  endDate: Date;
  initialCapital: number;
  commissionRate: number;
  slippageModel: "fixed" | "percentage" | "realistic";
  slippageValue?: number;
}

interface Trade {
  symbol: string;
  entryDate: Date;
  exitDate: Date;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  type: "LONG" | "SHORT";
  pnl: number;
}

@Injectable()
export class BacktestingService {
  private readonly logger = new Logger(BacktestingService.name);

  constructor(@InjectQueue("backtesting") private backtestingQueue: Queue) {}

  async onModuleInit() {
    this.backtestingQueue.process("run-backtest", async (job) => {
      return this.runBacktest(job.data);
    });
  }

  async runBacktest(config: BacktestConfig): Promise<any> {
    this.logger.log(`Running backtest for strategy ${config.strategyId}`);

    // Get strategy
    const strategy = await prisma.backtestStrategy.findUnique({
      where: { id: config.strategyId },
    });

    if (!strategy) {
      throw new Error(`Strategy not found: ${config.strategyId}`);
    }

    // Fetch historical data
    const historicalData = await this.fetchHistoricalData(
      config.symbols,
      config.startDate,
      config.endDate
    );

    // Run simulation
    const result = await this.simulate(strategy, historicalData, config);

    // Save results
    const savedResult = await prisma.backtestRun.create({
      data: result as any,
    });

    this.logger.log(`Backtest completed: ${savedResult.id}`);
    return savedResult;
  }

  private async fetchHistoricalData(symbols: string[], start: Date, end: Date): Promise<Map<string, MarketData[]>> {
    const data = await prisma.marketData.findMany({
      where: {
        symbol: { in: symbols },
        time: { gte: start, lte: end },
      },
      orderBy: { time: "asc" },
    });

    // Group by symbol
    const grouped = new Map<string, MarketData[]>();
    for (const candle of data) {
      if (!grouped.has(candle.symbol)) {
        grouped.set(candle.symbol, []);
      }
      grouped.get(candle.symbol)!.push(candle);
    }

    return grouped;
  }

  private async simulate(
    strategy: any,
    historicalData: Map<string, MarketData[]>,
    config: BacktestConfig
  ) {
    const trades: Trade[] = [];
    let capital = config.initialCapital;
    const equityCurve: Array<{ date: Date; value: number }> = [];
    let position: (Omit<Trade, 'entryDate' | 'exitDate' | 'exitPrice' | 'pnl'> & { entryDate: Date }) | null = null;

    // Get combined timeline
    const allDates = new Set<Date>();
    for (const data of historicalData.values()) {
      data.forEach((d) => allDates.add(d.time));
    }
    const sortedDates = Array.from(allDates).sort((a, b) => a.getTime() - b.getTime());

    // Simulation loop
    for (const date of sortedDates) {
      // Check entry conditions
      if (!position && strategy.entryConditions) {
        // Simplified: would implement actual condition checking
        const symbol = config.symbols[0];
        const data = historicalData.get(symbol)?.find((d: MarketData) => d.time.getTime() === date.getTime());

        if (data) {
          // Enter position
          position = {
            symbol,
            entryDate: date,
            entryPrice: data.close,
            quantity: (capital * 0.95) / data.close, // Use 95% of capital
            type: "LONG",
          };
        }
      }

      // Check exit conditions
      if (position) {
        const data = historicalData.get(position.symbol)?.find(
          (d: MarketData) => d.time.getTime() === date.getTime()
        );

        if (data) {
          // Check stop loss / take profit
          const pnl = (data.close - position.entryPrice) * position.quantity;
          const pnlPercent = (data.close - position.entryPrice) / position.entryPrice;

          let shouldExit = false;
          if (strategy.stopLossPct && pnlPercent <= -strategy.stopLossPct / 100) {
            shouldExit = true;
          }
          if (strategy.takeProfitPct && pnlPercent >= strategy.takeProfitPct / 100) {
            shouldExit = true;
          }

          if (shouldExit) {
            // Apply commission
            const commission = (data.close * position.quantity * config.commissionRate) / 100;
            capital += pnl - commission;

            trades.push({
              ...position,
              exitDate: date,
              exitPrice: data.close,
              pnl: pnl - commission,
            });

            position = null;
          }
        }
      }

      // Calculate equity
      let equity = capital;
      if (position) {
        const data = historicalData.get(position.symbol)?.find(
          (d: MarketData) => d.time.getTime() === date.getTime()
        );
        if (data) {
          equity += (data.close - position.entryPrice) * position.quantity;
        }
      }

      equityCurve.push({ date, value: equity });
    }

    // Calculate metrics
    const returns = [];
    for (let i = 1; i < equityCurve.length; i++) {
      returns.push(
        (equityCurve[i].value - equityCurve[i - 1].value) / equityCurve[i - 1].value
      );
    }

    const winningTrades = trades.filter((t) => t.pnl > 0);
    const losingTrades = trades.filter((t) => t.pnl <= 0);

    const drawdown = maxDrawdown(equityCurve.map((e) => e.value));

    return {
      strategyId: config.strategyId,
      startDate: config.startDate,
      endDate: config.endDate,
      initialCapital: config.initialCapital,
      finalCapital: equityCurve[equityCurve.length - 1]?.value || config.initialCapital,
      totalReturn: (equityCurve[equityCurve.length - 1]?.value || config.initialCapital) - config.initialCapital,
      totalReturnPercent:
        ((equityCurve[equityCurve.length - 1]?.value || config.initialCapital) / config.initialCapital - 1) *
        100,
      maxDrawdown: drawdown.maxDrawdown,
      maxDrawdownDuration: drawdown.troughIndex - drawdown.peakIndex,
      sharpeRatio: sharpeRatio(returns) * Math.sqrt(252), // Annualized
      sortinoRatio: null,
      winRate: trades.length > 0 ? winningTrades.length / trades.length : 0,
      totalTrades: trades.length,
      winningTrades: winningTrades.length,
      losingTrades: losingTrades.length,
      avgWin: winningTrades.length > 0 ? winningTrades.reduce((s, t) => s + t.pnl, 0) / winningTrades.length : 0,
      avgLoss:
        losingTrades.length > 0 ? losingTrades.reduce((s, t) => s + t.pnl, 0) / losingTrades.length : 0,
      profitFactor:
        losingTrades.length > 0 && losingTrades.reduce((s, t) => s + Math.abs(t.pnl), 0) > 0
          ? winningTrades.reduce((s, t) => s + t.pnl, 0) / losingTrades.reduce((s, t) => s + Math.abs(t.pnl), 0)
          : null,
      equityCurve,
      tradeHistory: trades,
    };
  }

  async getBacktestResults(strategyId?: string): Promise<any[]> {
    const where = strategyId ? { strategyId } : {};
    return prisma.backtestRun.findMany({
      where,
      include: { strategy: true },
      orderBy: { createdAt: "desc" },
    });
  }

  async createStrategy(data: {
    name: string;
    description?: string;
    entryConditions: any;
    exitConditions: any;
    positionSizingRules: any;
    stopLossPct?: number;
    takeProfitPct?: number;
  }): Promise<any> {
    return prisma.backtestStrategy.create({ data });
  }

  async getStrategies(): Promise<any[]> {
    return prisma.backtestStrategy.findMany({
      include: {
        runs: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
    });
  }
}

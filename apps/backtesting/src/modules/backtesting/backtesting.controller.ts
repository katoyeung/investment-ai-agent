import { Controller, Get, Post, Body, Param } from "@nestjs/common";
import { BacktestingService } from "./backtesting.service";

@Controller("api/backtesting")
export class BacktestingController {
  constructor(private readonly backtestingService: BacktestingService) {}

  @Get("strategies")
  async getStrategies(): Promise<any[]> {
    return this.backtestingService.getStrategies();
  }

  @Post("strategies")
  async createStrategy(@Body() data: any): Promise<any> {
    return this.backtestingService.createStrategy(data);
  }

  @Get("results")
  async getResults(@Param("strategyId") strategyId?: string): Promise<any[]> {
    return this.backtestingService.getBacktestResults(strategyId);
  }

  @Post("run")
  async runBacktest(@Body() config: any): Promise<{ jobId: string }> {
    return { jobId: "backtest-" + Date.now() };
  }
}

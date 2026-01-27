import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bull";
import { BacktestingService } from "./backtesting.service";
import { BacktestingController } from "./backtesting.controller";

@Module({
  imports: [BullModule.registerQueue({ name: "backtesting" })],
  controllers: [BacktestingController],
  providers: [BacktestingService],
  exports: [BacktestingService],
})
export class BacktestingModule {}

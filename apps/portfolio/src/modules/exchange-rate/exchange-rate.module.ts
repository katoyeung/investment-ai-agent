import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { HttpModule } from '@nestjs/axios';
import { ExchangeRateController } from './exchange-rate.controller';
import { ExchangeRateService } from './exchange-rate.service';
import { PrismaModule } from '@investment-ai/database';

@Module({
  imports: [
    PrismaModule,
    HttpModule,
    ScheduleModule.forRoot(), // Required for cron jobs
  ],
  controllers: [ExchangeRateController],
  providers: [ExchangeRateService],
  exports: [ExchangeRateService], // Export so other modules can use it
})
export class ExchangeRateModule {}

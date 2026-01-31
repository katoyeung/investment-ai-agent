import { Module, forwardRef } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { HttpModule } from '@nestjs/axios';
import { BrokerSyncController, BrokersController } from './broker-sync.controller';
import { BrokerSyncService } from './broker-sync.service';
import { BrokerSyncScheduler } from './broker-sync.scheduler';
import { BinanceAdapter } from './adapters/binance.adapter';
import { IBKRAdapter } from './adapters/ibkr.adapter';
import { FutuAdapter } from './adapters/futu.adapter';
import { PrismaModule } from '@investment-ai/database';
import { PortfolioModule } from '../portfolio/portfolio.module';

@Module({
  imports: [PrismaModule, forwardRef(() => PortfolioModule), ScheduleModule.forRoot(), HttpModule],
  controllers: [BrokerSyncController, BrokersController],
  providers: [BrokerSyncService, BrokerSyncScheduler, BinanceAdapter, IBKRAdapter, FutuAdapter],
  exports: [BrokerSyncService],
})
export class BrokerSyncModule {}

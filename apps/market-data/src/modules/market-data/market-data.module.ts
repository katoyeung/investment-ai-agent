import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ScheduleModule } from '@nestjs/schedule';
import { MarketDataGateway } from './market-data.gateway';
import { MarketDataController } from './market-data.controller';
import { MarketDataService } from './market-data.service';
import { MarketDataCacheService } from './market-data-cache.service';
import { RateLimitTrackerService } from './rate-limit-tracker.service';
import { MonitoringListService } from './monitoring-list.service';
import { MarketDataUpdateScheduler } from './market-data.scheduler';
import { DataAggregationService } from './data-aggregation.service';
import { DataUpdateScheduler } from './data-update.scheduler';
import { MarketDataProcessor } from './market-data-queue.processor';
import { MarketDataQueueService } from './market-data-queue.service';
import { MonitoringService } from './monitoring.service';
import { MarketCapService } from './market-cap.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'market-data',
    }),
    ScheduleModule.forRoot(),
  ],
  controllers: [MarketDataController],
  providers: [
    MarketDataService,
    MarketDataGateway,
    MarketDataCacheService,
    RateLimitTrackerService,
    MonitoringListService,
    MarketDataUpdateScheduler,
    DataAggregationService,
    DataUpdateScheduler,
    MarketDataProcessor,
    MarketDataQueueService,
    MonitoringService,
    MarketCapService,
  ],
  exports: [MarketDataService, MarketDataCacheService, DataAggregationService, MarketDataQueueService, MonitoringService, MarketCapService],
})
export class MarketDataModule {}

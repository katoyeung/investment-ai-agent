import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { InstrumentSyncService } from './instrument-sync.service';
import { InstrumentSyncController } from './instrument-sync.controller';
import { BinanceSyncProvider } from './providers/binance-sync.provider';
import { PolygonSyncProvider } from './providers/polygon-sync.provider';
import { ForexSyncProvider } from './providers/forex-sync.provider';
import { PrismaService } from '../prisma/prisma.service';
import { DataSourceProvidersModule } from '../data-source-providers/data-source-providers.module';

@Module({
  imports: [ConfigModule, ScheduleModule.forRoot(), DataSourceProvidersModule],
  controllers: [InstrumentSyncController],
  providers: [
    InstrumentSyncService,
    BinanceSyncProvider,
    PolygonSyncProvider,
    ForexSyncProvider,
    PrismaService,
  ],
  exports: [InstrumentSyncService],
})
export class InstrumentSyncModule {}

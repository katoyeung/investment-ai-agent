import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { HttpModule } from '@nestjs/axios';
import { DailySnapshotService } from './daily-snapshot.service';
import { SnapshotController } from './snapshot.controller';
import { PrismaModule } from '@investment-ai/database';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    PrismaModule,
    HttpModule,
    ScheduleModule.forRoot(),
    AuthModule,
  ],
  controllers: [SnapshotController],
  providers: [DailySnapshotService],
  exports: [DailySnapshotService],
})
export class SnapshotModule {}

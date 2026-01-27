import { Module } from '@nestjs/common';
import { InstrumentsController } from './instrument.controller';
import { InstrumentsService } from './instrument.service';
import { InstrumentSyncModule } from '../instrument-sync/instrument-sync.module';

@Module({
  imports: [InstrumentSyncModule],
  controllers: [InstrumentsController],
  providers: [InstrumentsService],
  exports: [InstrumentsService],
})
export class InstrumentsModule {}

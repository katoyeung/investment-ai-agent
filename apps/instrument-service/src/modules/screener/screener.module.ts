import { Module } from '@nestjs/common';
import { ScreenersController } from './screener.controller';
import { ScreenersService } from './screener.service';
import { InstrumentsModule } from '../instrument/instrument.module';

@Module({
  imports: [InstrumentsModule],
  controllers: [ScreenersController],
  providers: [ScreenersService],
  exports: [ScreenersService],
})
export class ScreenersModule {}

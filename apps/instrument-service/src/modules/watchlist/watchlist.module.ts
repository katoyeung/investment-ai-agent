import { Module } from '@nestjs/common';
import { WatchlistsController } from './watchlist.controller';
import { WatchlistsService } from './watchlist.service';
import { InstrumentsModule } from '../instrument/instrument.module';

@Module({
  imports: [InstrumentsModule],
  controllers: [WatchlistsController],
  providers: [WatchlistsService],
  exports: [WatchlistsService],
})
export class WatchlistsModule {}

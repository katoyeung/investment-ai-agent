import { Module } from '@nestjs/common';
import { PricesGateway } from './prices.gateway';
import { InstrumentsModule } from '../modules/instrument/instrument.module';
import { WatchlistsModule } from '../modules/watchlist/watchlist.module';
import { MarketDataClientService } from '../services/market-data-client.service';

@Module({
  imports: [InstrumentsModule, WatchlistsModule],
  providers: [PricesGateway, MarketDataClientService],
  exports: [PricesGateway, MarketDataClientService],
})
export class PricesModule {}

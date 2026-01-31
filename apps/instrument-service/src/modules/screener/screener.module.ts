import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScreenersController } from './screener.controller';
import { ScreenersService } from './screener.service';
import { InstrumentsModule } from '../instrument/instrument.module';

@Module({
  imports: [
    ConfigModule,
    InstrumentsModule,
    // Temporarily disabled - requires @nestjs/axios
    // HttpModule.registerAsync({
    //   imports: [ConfigModule],
    //   useFactory: (configService: ConfigService) => ({
    //     baseURL: configService.get('MARKET_DATA_API_URL') || 'http://localhost:3002/api',
    //     timeout: 10000,
    //   }),
    //   inject: [ConfigService],
    // }),
  ],
  controllers: [ScreenersController],
  providers: [ScreenersService],
  exports: [ScreenersService],
})
export class ScreenersModule {}

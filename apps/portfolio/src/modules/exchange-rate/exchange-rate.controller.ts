import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ExchangeRateService } from './exchange-rate.service';

@ApiTags('exchange-rates')
@Controller('exchange-rates')
export class ExchangeRateController {
  constructor(private readonly exchangeRateService: ExchangeRateService) {}

  /**
   * Get all exchange rates relative to USD
   */
  @Get()
  @ApiOperation({ summary: 'Get all exchange rates' })
  @ApiResponse({ status: 200, description: 'Returns all exchange rates' })
  async getRates() {
    const rates = await this.exchangeRateService.getRates();
    const lastSync = await this.exchangeRateService.getLastSyncTime();

    // Convert Map to object for JSON serialization
    const ratesObj = Object.fromEntries(rates);

    return {
      rates: ratesObj,
      baseCurrency: 'USD',
      lastSync,
      currencies: Array.from(rates.keys()),
    };
  }

  /**
   * Trigger manual sync of exchange rates
   */
  @Get('sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manually trigger exchange rate sync' })
  @ApiResponse({ status: 200, description: 'Exchange rates synced successfully' })
  async syncRates() {
    return await this.exchangeRateService.manualSync();
  }

  /**
   * Get last sync timestamp
   */
  @Get('last-sync')
  @ApiOperation({ summary: 'Get last sync timestamp' })
  @ApiResponse({ status: 200, description: 'Returns last sync timestamp' })
  async getLastSync() {
    const lastSync = await this.exchangeRateService.getLastSyncTime();
    return {
      lastSync,
      stale: !lastSync || Date.now() - lastSync.getTime() > 60 * 60 * 1000, // Stale if > 1 hour
    };
  }
}

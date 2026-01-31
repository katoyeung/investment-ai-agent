import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '@investment-ai/database';
import { HttpService } from '@nestjs/axios';

/**
 * Exchange Rate Service
 * Fetches and manages currency exchange rates with hourly sync
 */
@Injectable()
export class ExchangeRateService {
  private readonly logger = new Logger(ExchangeRateService.name);
  private readonly API_URL = 'https://api.exchangerate-api.com/v4/latest/USD';
  private readonly CACHE_DURATION = 60 * 60 * 1000; // 1 hour

  // Supported currencies for portfolio valuation
  private readonly SUPPORTED_CURRENCIES = [
    'USD',   // US Dollar
    'USDT',  // Tether (treated as 1:1 with USD)
    'HKD',   // Hong Kong Dollar
    'CNY',   // Chinese Yuan
    'EUR',   // Euro
    'JPY',   // Japanese Yen
    'SGD',   // Singapore Dollar
    'GBP',   // British Pound
    'AUD',   // Australian Dollar
    'CAD',   // Canadian Dollar
    'CHF',   // Swiss Franc
  ];

  constructor(
    private prisma: PrismaService,
    private httpService: HttpService,
  ) {}

  /**
   * Fetch exchange rates from API and store in database
   * Called automatically every hour
   */
  async syncRates(): Promise<void> {
    this.logger.log('Starting exchange rate sync...');

    try {
      // Fetch rates from API
      const response = await this.httpService.axiosRef.get(this.API_URL);
      const apiRates = response.data.rates;

      if (!apiRates) {
        throw new Error('No rates data in API response');
      }

      // Base currency is USD, so USD to USD is always 1
      await this.upsertRate('USD', 'USD', 1, 'api');

      // USDT is treated as 1:1 with USD
      await this.upsertRate('USDT', 'USD', 1, 'api');

      // Sync all supported currencies
      let syncedCount = 0;
      for (const currency of this.SUPPORTED_CURRENCIES) {
        if (currency === 'USD' || currency === 'USDT') continue;

        const rate = apiRates[currency];
        if (rate !== undefined) {
          await this.upsertRate(currency, 'USD', rate, 'api');
          syncedCount++;
        }
      }

      this.logger.log(`Successfully synced ${syncedCount} exchange rates`);
    } catch (error) {
      this.logger.error('Error syncing exchange rates:', error instanceof Error ? error.message : String(error));

      // Fallback: ensure at least USD and USDT have rates
      await this.upsertRate('USD', 'USD', 1, 'manual');
      await this.upsertRate('USDT', 'USD', 1, 'manual');
    }
  }

  /**
   * Convert amount from one currency to another
   * Uses USD as base currency for all conversions
   *
   * @param amount - Amount to convert
   * @param from - Source currency code (e.g., 'USD', 'HKD')
   * @param to - Target currency code (e.g., 'USD', 'HKD')
   * @returns Converted amount
   */
  async convert(amount: number, from: string, to: string): Promise<number> {
    if (from === to) {
      return amount;
    }

    // Convert to USD first (base currency)
    const fromRate = await this.getRate(from, 'USD');
    const amountInUSD = fromRate ? amount / fromRate : amount;

    // Convert from USD to target currency
    const toRate = await this.getRate(to, 'USD');
    const convertedAmount = toRate ? amountInUSD * toRate : amountInUSD;

    return convertedAmount;
  }

  /**
   * Get all exchange rates relative to USD
   * Returns Map<currency, rate> where rate = X USD per 1 currency
   *
   * @returns Map of currency codes to exchange rates
   */
  async getRates(): Promise<Map<string, number>> {
    const rates = new Map<string, number>();

    try {
      const exchangeRates = await this.prisma.exchangeRate.findMany({
        where: {
          toCurrency: 'USD',
          fromCurrency: {
            in: this.SUPPORTED_CURRENCIES,
          },
        },
        orderBy: {
          syncedAt: 'desc',
        },
      });

      // USD and USDT are always 1:1 with USD
      rates.set('USD', 1);
      rates.set('USDT', 1);

      // Map other currencies
      for (const rate of exchangeRates) {
        // Only use the latest rate for each currency
        if (!rates.has(rate.fromCurrency)) {
          rates.set(rate.fromCurrency, rate.rate);
        }
      }

      this.logger.debug(`Loaded ${rates.size} exchange rates`);
    } catch (error) {
      this.logger.error('Error loading exchange rates:', error instanceof Error ? error.message : String(error));

      // Fallback to USD only
      rates.set('USD', 1);
      rates.set('USDT', 1);
    }

    return rates;
  }

  /**
   * Get a specific exchange rate
   *
   * @param from - Source currency
   * @param to - Target currency
   * @returns Exchange rate or null if not found
   */
  async getRate(from: string, to: string): Promise<number | null> {
    try {
      const exchangeRate = await this.prisma.exchangeRate.findUnique({
        where: {
          fromCurrency_toCurrency: {
            fromCurrency: from,
            toCurrency: to,
          },
        },
      });

      return exchangeRate?.rate || null;
    } catch (error) {
      this.logger.error(`Error getting rate ${from} -> ${to}:`, error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  /**
   * Get the latest sync timestamp
   *
   * @returns Date of last successful sync or null
   */
  async getLastSyncTime(): Promise<Date | null> {
    try {
      const latestRate = await this.prisma.exchangeRate.findFirst({
        where: {
          source: 'api',
        },
        orderBy: {
          syncedAt: 'desc',
        },
      });

      return latestRate?.syncedAt || null;
    } catch (error) {
      this.logger.error('Error getting last sync time:', error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  /**
   * Upsert an exchange rate (create or update)
   *
   * @param fromCurrency - Source currency
   * @param toCurrency - Target currency
   * @param rate - Exchange rate
   * @param source - Rate source ('api' or 'manual')
   */
  private async upsertRate(
    fromCurrency: string,
    toCurrency: string,
    rate: number,
    source: string,
  ): Promise<void> {
    try {
      await this.prisma.exchangeRate.upsert({
        where: {
          fromCurrency_toCurrency: {
            fromCurrency,
            toCurrency,
          },
        },
        create: {
          fromCurrency,
          toCurrency,
          rate,
          source,
        },
        update: {
          rate,
          source,
          syncedAt: new Date(),
        },
      });
    } catch (error) {
      this.logger.error(`Error upserting rate ${fromCurrency} -> ${toCurrency}:`, error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Scheduled sync every hour
   * Runs every 60 minutes (3600000 ms)
   */
  @Interval(3600000) // 1 hour in milliseconds
  async scheduledSync(): Promise<void> {
    this.logger.log('Running scheduled exchange rate sync...');
    await this.syncRates();
  }

  /**
   * Manual sync endpoint for immediate rate update
   */
  async manualSync(): Promise<{ synced: boolean; message: string }> {
    try {
      await this.syncRates();
      return { synced: true, message: 'Exchange rates synced successfully' };
    } catch (error) {
      return {
        synced: false,
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}

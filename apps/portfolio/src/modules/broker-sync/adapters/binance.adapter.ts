import { Injectable, Logger } from '@nestjs/common';
import { BrokerAdapter, BrokerPosition } from '../interfaces/broker-adapter.interface';
import { BinanceConnector } from '@investment-ai/connectors';

@Injectable()
export class BinanceAdapter implements BrokerAdapter {
  readonly name = 'binance';
  private readonly logger = new Logger(BinanceAdapter.name);
  private connector?: BinanceConnector;

  validateConfig(credentials: any): boolean {
    return !!(credentials?.apiKeyEncrypted && credentials?.apiSecretEncrypted);
  }

  async fetchPositions(credentials: any): Promise<BrokerPosition[]> {
    this.logger.log('Fetching positions from Binance (live)');

    try {
      // Create connector instance
      this.connector = new BinanceConnector(!!credentials.isTestnet);

      // Decrypt and connect
      const apiCredentials = {
        apiKey: credentials.apiKey,
        apiSecret: credentials.apiSecret,
      };

      await this.connector.connect(apiCredentials);

      // Fetch positions
      const positions = await this.connector.getOpenPositions();

      this.logger.log(`Fetched ${positions.length} positions from Binance`);

      // Map to standard format
      return positions.map((p) => ({
        symbol: p.symbol,
        quantity: p.quantity,
        avgCost: p.avgCost || 0,
        currentPrice: undefined, // Will fetch from market data
        currency: 'USDT',
        assetType: (p.assetType === 'FUTURE' ? 'CRYPTO' : 'CRYPTO') as any,
      }));
    } finally {
      // Disconnect connector
      if (this.connector) {
        await this.connector.disconnect();
      }
    }
  }

  mapToStandardFormat(position: any): BrokerPosition {
    return {
      symbol: position.symbol || position.asset,
      quantity: parseFloat(position.free || position.qty),
      avgCost: parseFloat(position.avgPrice || '0'),
      currentPrice: position.currentPrice ? parseFloat(position.currentPrice) : undefined,
      currency: 'USDT',
      assetType: 'CRYPTO',
    };
  }
}

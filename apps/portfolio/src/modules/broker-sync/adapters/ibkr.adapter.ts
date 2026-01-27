import { Injectable, Logger } from '@nestjs/common';
import { BrokerAdapter, BrokerPosition } from '../interfaces/broker-adapter.interface';

@Injectable()
export class IBKRAdapter implements BrokerAdapter {
  readonly name = 'ibkr';
  private readonly logger = new Logger(IBKRAdapter.name);

  validateConfig(credentials: any): boolean {
    return !!(credentials?.apiKeyEncrypted && credentials?.apiSecretEncrypted);
  }

  async fetchPositions(credentials: any): Promise<BrokerPosition[]> {
    // TODO: Implement actual IBKR API call
    this.logger.log('Fetching positions from IBKR (mock)');
    
    return [
      {
        symbol: 'AAPL',
        quantity: 100,
        avgCost: 150,
        currentPrice: 175,
        currency: 'USD',
        assetType: 'STOCK',
      },
      {
        symbol: 'TSLA',
        quantity: 50,
        avgCost: 220,
        currentPrice: 245,
        currency: 'USD',
        assetType: 'STOCK',
      },
    ];
  }

  mapToStandardFormat(position: any): BrokerPosition {
    return {
      symbol: position.contract?.conid?.toString() || position.symbol,
      quantity: parseFloat(position.position || position.qty),
      avgCost: parseFloat(position.avgCost || '0'),
      currentPrice: position.marketPrice ? parseFloat(position.marketPrice) : undefined,
      currency: position.currency || 'USD',
      assetType: this.determineAssetType(position.assetClass || position.secType),
    };
  }

  private determineAssetType(secType: string): 'STOCK' | 'CRYPTO' | 'ETF' | 'OPTION' | 'FOREX' {
    const type = secType?.toUpperCase();
    switch (type) {
      case 'STK': return 'STOCK';
      case 'CRYPTO': return 'CRYPTO';
      case 'ETF': return 'ETF';
      case 'OPT': return 'OPTION';
      case 'CASH': return 'FOREX';
      default: return 'STOCK';
    }
  }
}

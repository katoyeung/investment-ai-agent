export interface BrokerPosition {
  symbol: string;
  quantity: number;
  avgCost: number;
  currentPrice?: number;
  currency: string;
  assetType: 'STOCK' | 'CRYPTO' | 'ETF' | 'OPTION' | 'FOREX';
}

export interface SyncResult {
  broker: string;
  status: 'success' | 'partial' | 'failed';
  added: number;
  updated: number;
  removed: number;
  errors: string[];
  duration: number;
}

export interface BrokerAdapter {
  name: string;
  
  /**
   * Fetch positions from the broker API
   */
  fetchPositions(credentials: any): Promise<BrokerPosition[]>;
  
  /**
   * Transform broker position to standard format
   */
  mapToStandardFormat(position: any): BrokerPosition;
  
  /**
   * Validate credentials are properly configured
   */
  validateConfig(credentials: any): boolean;
}

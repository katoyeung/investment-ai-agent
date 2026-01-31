export interface BrokerPosition {
  symbol: string;
  name?: string;
  quantity: number;
  avgCost: number;
  currentPrice?: number;
  currency: string;
  assetType: 'STOCK' | 'CRYPTO' | 'ETF' | 'OPTION' | 'FOREX';
  // Today's P&L fields (optional, for brokers that provide native data like FUTU)
  todayPlVal?: number;
  todayBuyQty?: number;
  todayBuyVal?: number;
  todaySellQty?: number;
  todaySellVal?: number;
  todayTrdVal?: number;
  // Previous close price (if available from broker API)
  previousClosePrice?: number;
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

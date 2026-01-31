export interface RawInstrument {
  [key: string]: any;
}

export interface InstrumentData {
  symbol: string;
  name: string;
  type: 'STOCK' | 'CRYPTO' | 'ETF' | 'FOREX' | 'INDEX';
  exchange: string;
  baseCurrency: string;
  quoteCurrency: string;
  tickSize?: number;
  lotSize?: number;
  sector?: string | null;
  industry?: string | null;
  marketCap?: number | null;
  description?: string | null;
  active: boolean;
  currentPrice?: number;
  priceChange?: number;
  priceChangePercent?: number;
}

export interface SyncResult {
  provider: string;
  status: 'success' | 'partial' | 'failed';
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
  duration: number;
}

export interface ProviderConfig {
  apiKey?: string | null;
  apiSecret?: string | null;
  endpoint?: string | null;
  isActive: boolean;
}

export interface InstrumentSyncProvider {
  name: string;
  fetchInstruments(): Promise<RawInstrument[]>;
  transform(instrument: RawInstrument): Promise<InstrumentData | null>;
  validateConfig(): boolean;
  setConfig(config: ProviderConfig): void;
}

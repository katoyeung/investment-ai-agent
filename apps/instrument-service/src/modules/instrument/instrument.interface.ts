export enum InstrumentType {
  STOCK = 'STOCK',
  CRYPTO = 'CRYPTO',
  ETF = 'ETF',
  OPTION = 'OPTION',
  FUTURE = 'FUTURE',
  FOREX = 'FOREX',
}

export type TradingHours = {
  timezone: string;
  days: {
    day: number; // 0-6 (Sunday-Saturday)
    open: string; // HH:mm format
    close: string; // HH:mm format
  }[];
} & Record<string, any>;

export type InstrumentIdentifiers = {
  isin?: string;
  figi?: string;
  cusip?: string;
  sedol?: string;
  wkn?: string;
} & Record<string, any>;

export interface Instrument {
  id: number;
  symbol: string;
  name: string;
  type: InstrumentType;
  exchange: string;
  baseCurrency?: string;
  quoteCurrency?: string;
  sector?: string;
  industry?: string;
  marketCap?: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateInstrumentDto {
  symbol: string;
  name: string;
  type: InstrumentType;
  exchange: string;
  baseCurrency?: string;
  quoteCurrency?: string;
  tickSize?: number;
  lotSize?: number;
  tradingHours?: any;
  sector?: string;
  industry?: string;
  marketCap?: number;
  description?: string;
  identifiers?: any;
}

export interface UpdateInstrumentDto {
  name?: string;
  type?: InstrumentType;
  exchange?: string;
  baseCurrency?: string;
  quoteCurrency?: string;
  sector?: string;
  industry?: string;
  marketCap?: number;
  active?: boolean;
}

export interface QueryInstrumentsDto {
  type?: InstrumentType;
  exchange?: string;
  sector?: string;
  industry?: string;
  search?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
  sortBy?: 'symbol' | 'name' | 'marketCap';
  sortOrder?: 'asc' | 'desc';
}

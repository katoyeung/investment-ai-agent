export interface Watchlist {
  id: string;
  userId: string;
  name: string;
  description?: string | null;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
  instruments?: WatchlistInstrument[];
}

export interface WatchlistInstrument {
  watchlistId: string;
  instrumentId: number;
  addedAt: Date;
  instrument?: {
    id: number;
    symbol: string;
    name: string | null;
    type: string;
  };
}

export interface CreateWatchlistDto {
  name: string;
  description?: string;
  isDefault?: boolean;
}

export interface UpdateWatchlistDto {
  name?: string;
  description?: string;
  isDefault?: boolean;
}

export interface AddInstrumentDto {
  instrumentId: number;
}

export interface CreateWatchlistWithInstrumentsDto extends CreateWatchlistDto {
  instrumentIds: number[];
}

export class PriceSnapshotDto {
  symbol!: string;

  price!: number;

  bid?: number | null;

  ask?: number | null;

  change24h?: number | null;

  changePercent24h?: number | null;

  volume24h?: number | null;

  high24h?: number | null;

  low24h?: number | null;

  source!: string;

  fetchedAt!: Date;
}

export class GetCachedPriceDto {
  symbol!: string;

  maxAge?: number; // Maximum age in seconds, default 60
}

export class GetBatchCachedPricesDto {
  symbols!: string; // Comma-separated list of symbols

  maxAge?: number;
}

export class GetPriceHistoryDto {
  symbol!: string;

  start!: string; // ISO date string

  end!: string; // ISO date string

  interval?: string; // 1m, 5m, 15m, 1h, 1d
}

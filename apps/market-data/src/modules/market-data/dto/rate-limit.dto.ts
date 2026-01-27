export interface SourceStats {
  source: string;
  endpoint?: string | null;
  requestsPerMinute?: number | null;
  requestsLastMinute: number;
  requestsLastHour: number;
  isRateLimited: boolean;
  rateLimitResetAt?: Date | null;
  lastSuccessfulFetch?: Date | null;
  lastFailedFetch?: Date | null;
  errorMessage?: string | null;
  metadata?: Record<string, any> | null;
}

export class ResetRateLimitDto {
  source!: string;
}

export class RateLimitConfigDto {
  requestsPerMinute?: number;
  weightPerRequest?: number;
  backoffMultiplier?: number;
  maxBackoffSeconds?: number;
}

export const RATE_LIMIT_CONFIG: Record<string, RateLimitConfigDto> = {
  binance: {
    requestsPerMinute: 1200,
    weightPerRequest: 1,
    backoffMultiplier: 1.5,
    maxBackoffSeconds: 300, // 5 minutes
  },
  yahoo_finance: {
    requestsPerMinute: 2000, // Unofficial limit
    weightPerRequest: 1,
    backoffMultiplier: 2.0,
    maxBackoffSeconds: 600, // 10 minutes
  },
  polygon: {
    requestsPerMinute: 5, // Free tier
    weightPerRequest: 1,
    backoffMultiplier: 2.0,
    maxBackoffSeconds: 300, // 5 minutes
  },
};

export class CreateMonitoringItemDto {
  symbol!: string;

  assetType!: string;

  exchange!: string;

  priority?: number;

  updateInterval?: number;

  source?: string;

  metadata?: Record<string, any>;
}

export class UpdateMonitoringItemDto {
  priority?: number;

  updateInterval?: number;

  source?: string;

  isActive?: boolean;

  metadata?: Record<string, any>;
}

export class GetMonitoringListDto {
  assetType?: string;

  isActive?: string; // 'true' or 'false'
}

export class SyncMonitoringListResponseDto {
  added!: number;
  updated!: number;
  removed!: number;
  total!: number;
}

export interface MonitoringListItem {
  id: string;
  symbol: string;
  assetType: string;
  exchange: string;
  priority: number;
  updateInterval: number;
  source?: string | null;
  metadata?: Record<string, any> | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastFetchedAt?: Date | null;
}

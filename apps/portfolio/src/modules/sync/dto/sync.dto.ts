import { IsOptional, IsBoolean, IsNumber, Min, IsUUID } from "class-validator";

export class SyncResultDto {
  portfolioId: string;
  status: "SUCCESS" | "PARTIAL" | "FAILED";
  syncedAt: Date;
  summary: {
    added: number;
    updated: number;
    closed: number;
    unchanged: number;
    errors: number;
  };
  errors?: Array<{
    symbol: string;
    message: string;
  }>;
  nextSyncAt?: Date;
}

export class SyncStatusDto {
  portfolioId: string;
  isConfigured: boolean;
  isActive: boolean;
  autoSync: boolean;
  syncInterval: number;
  lastSyncAt: Date | null;
  nextSyncAt: Date | null;
  broker: {
    name: string;
    type: string;
  } | null;
  walletOverview?: Array<{
    walletName: string;
    balance: number;
    activate: boolean;
  }> | null;
  lastError?: string;
}

export class UpdateSyncConfigDto {
  @IsOptional()
  @IsUUID()
  brokerCredentialId?: string;

  @IsOptional()
  @IsNumber()
  @Min(60) // Minimum 1 minute
  syncInterval?: number;

  @IsOptional()
  @IsBoolean()
  autoSync?: boolean;
}

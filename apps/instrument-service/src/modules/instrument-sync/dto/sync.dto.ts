import { IsString, IsOptional, IsIn, IsArray } from 'class-validator';

export class TriggerSyncDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  providers?: string[];

  @IsOptional()
  @IsIn(['price', 'full'])
  mode?: 'price' | 'full';
}

export class SyncHistoryDto {
  id!: string;
  provider!: string;
  mode!: string;
  status!: string;
  created!: number;
  updated!: number;
  skipped!: number;
  errors!: any;
  startedAt!: Date;
  completedAt!: Date;
}

export class SyncResponseDto {
  success!: boolean;
  results!: Array<{
    provider: string;
    status: 'success' | 'partial' | 'failed';
    created: number;
    updated: number;
    skipped: number;
    errors: string[];
    duration: number;
  }>;
  total!: {
    created: number;
    updated: number;
    skipped: number;
  };
}

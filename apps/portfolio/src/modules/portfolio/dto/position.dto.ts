import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsNumber, IsString, IsOptional, IsUUID } from "class-validator";

// Define enums locally since @investment-ai/shared might not be available
export enum AssetType {
  STOCK = 'STOCK',
  CRYPTO = 'CRYPTO',
  ETF = 'ETF',
  OPTION = 'OPTION',
  FOREX = 'FOREX',
}

export enum BrokerType {
  BINANCE = 'BINANCE',
  IBKR = 'IBKR',
  MANUAL = 'MANUAL',
}

export enum Currency {
  USD = 'USD',
  HKD = 'HKD',
  USDT = 'USDT',
}

export class CreatePositionDto {
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  portfolioId?: string;

  @ApiPropertyOptional()
  @IsEnum(BrokerType)
  @IsOptional()
  broker?: BrokerType;

  @ApiProperty({ type: String, enum: AssetType })
  @IsEnum(AssetType)
  assetType: AssetType;

  @ApiProperty()
  @IsString()
  symbol: string;

  @ApiProperty()
  @IsNumber()
  quantity: number;

  @ApiProperty()
  @IsNumber()
  avgCost: number;

  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  currentPrice?: number;

  @ApiProperty({ type: String, enum: Currency })
  @IsEnum(Currency)
  currency: Currency;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  source?: 'MANUAL' | 'BROKER_SYNC' | 'IMPORT';

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  instrumentId?: string;
}

export class UpdatePositionDto {
  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  quantity?: number;

  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  avgCost?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  source?: 'MANUAL' | 'BROKER_SYNC' | 'IMPORT';
}

export class PositionResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  symbol: string;

  @ApiPropertyOptional()
  name?: string;

  @ApiProperty()
  quantity: number;

  @ApiProperty()
  avgCost: number;

  @ApiPropertyOptional()
  currentPrice?: number;

  @ApiProperty({ type: String, enum: Currency })
  currency: Currency;

  @ApiPropertyOptional()
  marketValue?: number;

  @ApiPropertyOptional()
  unrealizedPnl?: number;

  // Today's P&L fields
  @ApiPropertyOptional()
  todayPnl?: number;

  @ApiPropertyOptional()
  todayPnlPercent?: number;

  @ApiPropertyOptional()
  previousClosePrice?: number;

  @ApiProperty()
  assetType: AssetType;

  @ApiPropertyOptional()
  broker?: BrokerType;

  @ApiProperty()
  source: 'MANUAL' | 'BROKER_SYNC' | 'IMPORT';

  @ApiPropertyOptional()
  lastSyncedAt?: Date;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

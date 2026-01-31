import { IsString, IsEnum, IsOptional, IsBoolean, ValidateIf } from "class-validator";

export enum BrokerType {
  BINANCE = "BINANCE",
  OKX = "OKX",
  BITGET = "BITGET",
  IBKR = "IBKR",
  FUTU = "FUTU",
  POLYGON = "POLYGON",
}

export class CreateCredentialDto {
  @IsEnum(BrokerType)
  broker: BrokerType;

  @IsOptional()
  @IsString()
  name?: string; // Optional name to identify the account (e.g., "Binance Main", "Binance Sub-account 1")

  @IsOptional()
  @IsString()
  passphrase?: string; // For OKX, Bitget

  @IsOptional()
  @IsBoolean()
  isTestnet?: boolean;

  // API Key/Secret are optional for FUTU (uses additionalConfig instead)
  @ValidateIf((o) => o.broker !== BrokerType.FUTU)
  @IsString()
  apiKey?: string;

  @ValidateIf((o) => o.broker !== BrokerType.FUTU)
  @IsString()
  apiSecret?: string;

  // Additional configuration for brokers like FUTU
  @IsOptional()
  additionalConfig?: {
    host?: string;
    port?: number;
    markets?: number[];
    trdEnv?: number;
    [key: string]: any;
  };
}

export class CredentialResponseDto {
  id: string;
  broker: string;
  name?: string | null; // Optional name to identify the account (can be null from DB)
  isActive: boolean;
  isTestnet: boolean;
  maskedKey: string; // Show only first 4 and last 4 chars
  createdAt: Date;
}

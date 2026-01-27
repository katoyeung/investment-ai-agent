import { IsString, IsEnum, IsOptional, IsBoolean } from "class-validator";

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

  @IsString()
  apiKey: string;

  @IsString()
  apiSecret: string;

  @IsOptional()
  @IsString()
  passphrase?: string; // For OKX, Bitget

  @IsOptional()
  @IsBoolean()
  isTestnet?: boolean;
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

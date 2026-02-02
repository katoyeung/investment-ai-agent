import { IsString, IsOptional, IsArray, IsNumber, IsEnum, IsDateString } from "class-validator";
import { DocumentType } from "@investment-ai/database";

/**
 * SEC filings ingestion DTO
 */
export class SecFilingsDto {
  @IsArray()
  @IsString({ each: true })
  symbols!: string[];

  @IsOptional()
  @IsNumber()
  limit?: number = 10;

  @IsOptional()
  @IsArray()
  @IsEnum(DocumentType, { each: true })
  filingTypes?: DocumentType[];
}

/**
 * SEC filing types enum
 */
export enum SecFilingType {
  ANNUAL = "10-K",
  QUARTERLY = "10-Q",
  CURRENT = "8-K",
  INSTITUTIONAL = "13F",
}

/**
 * Parsed SEC filing metadata
 */
export interface ParsedSecFilingMetadata {
  form: string;
  filingDate: string;
  accessionNumber: string;
  cik: string;
  companyName: string;
  isInlineXBRL?: boolean;
  fileNumber?: string;
  filmNumber?: string;
  items?: string[];
  publicDocFlag?: boolean;
}

/**
 * SEC filing content response
 */
export interface SecFilingResponse {
  documentId: string;
  type: DocumentType;
  form: string;
  title: string;
  snippet: string;
  source: string;
  sourceUrl: string;
  filedAt: string;
  publishedAt: string;
  cik: string;
  companyName: string;
}

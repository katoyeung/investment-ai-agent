import { DocumentType } from "@investment-ai/database";
import { IsString, IsOptional, IsArray, IsNumber, IsDateString, IsEnum } from "class-validator";

/**
 * Semantic search request DTO
 */
export class SemanticSearchDto {
  @IsString()
  query!: string;

  @IsOptional()
  @IsNumber()
  limit?: number = 10;

  @IsOptional()
  @IsNumber()
  threshold?: number = 0.3;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  symbols?: string[];

  @IsOptional()
  @IsArray()
  @IsEnum(DocumentType, { each: true })
  documentTypes?: DocumentType[];

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  sources?: string[];
}

/**
 * Latest content request DTO
 */
export class LatestContentDto {
  @IsArray()
  @IsString({ each: true })
  symbols!: string[];

  @IsOptional()
  @IsNumber()
  days?: number = 7;

  @IsOptional()
  @IsArray()
  @IsEnum(DocumentType, { each: true })
  documentTypes?: DocumentType[];

  @IsOptional()
  @IsNumber()
  limit?: number = 20;
}

/**
 * Analysis context request DTO
 */
export class AnalysisContextDto {
  @IsArray()
  @IsString({ each: true })
  symbols!: string[];

  @IsString()
  topic!: string;

  @IsOptional()
  @IsNumber()
  days?: number = 30;

  @IsOptional()
  @IsArray()
  @IsEnum(DocumentType, { each: true })
  documentTypes?: DocumentType[];

  @IsOptional()
  @IsNumber()
  limit?: number = 20;
}

/**
 * Ingestion trigger DTO
 */
export class TriggerIngestionDto {
  @IsString()
  source!: string; // "marketaux", "google-news", "sec", etc.

  @IsOptional()
  @IsNumber()
  limit?: number = 10;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  symbols?: string[];
}

/**
 * Search response DTO
 */
export interface SearchResultResponse {
  documentId: string;
  type: DocumentType;
  title: string;
  content: string;
  source: string;
  sourceUrl: string;
  publishedAt: string;
  distance: number;
  relevanceScore: number;
}

/**
 * Content bundle response DTO
 */
export interface ContentBundleResponse {
  query: string;
  totalResults: number;
  documents: SearchResultResponse[];
  summary: string;
  insights: string[];
}

/**
 * Health check response
 */
export interface HealthResponse {
  status: string;
  modelLoaded: boolean;
  connectors: {
    name: string;
    healthy: boolean;
    lastFetch?: string;
  }[];
}

import { IsString, IsOptional, IsBoolean } from 'class-validator';

export class CreatePortfolioDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

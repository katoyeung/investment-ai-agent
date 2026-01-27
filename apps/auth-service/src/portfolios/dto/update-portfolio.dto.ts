import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreatePortfolioDto } from './create-portfolio.dto';

export class UpdatePortfolioDto extends PartialType(
  OmitType(CreatePortfolioDto, [] as const)
) {}

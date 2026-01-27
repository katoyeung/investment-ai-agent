import { IsString, IsEnum, IsBoolean } from 'class-validator';

export enum PortfolioRole {
  OWNER = 'OWNER',
  EDITOR = 'EDITOR',
  VIEWER = 'VIEWER',
}

export class AddMemberDto {
  @IsString()
  email!: string;

  @IsEnum(PortfolioRole)
  role!: PortfolioRole;

  @IsBoolean()
  canTrade!: boolean;

  @IsBoolean()
  canInvite!: boolean;
}

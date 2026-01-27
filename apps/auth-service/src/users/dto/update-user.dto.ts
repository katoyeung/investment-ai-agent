import { PartialType, OmitType } from '@nestjs/mapped-types';
import { IsString, IsOptional } from 'class-validator';

class BaseUserDto {
  @IsOptional()
  @IsString()
  telegramChatId?: string;
}

export class UpdateUserDto extends PartialType(BaseUserDto) {}

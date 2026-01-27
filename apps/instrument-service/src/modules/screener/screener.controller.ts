import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
} from '@nestjs/common';
import { ScreenersService } from './screener.service';
import {
  CreateScreenerDto,
  UpdateScreenerDto,
  ScreenerFilter,
} from './screener.interface';
import { Public } from '../../auth/decorators/public.decorator';
import { CurrentUser, CurrentUserData } from '../../auth/decorators/current-user.decorator';

@Controller('screeners')
export class ScreenersController {
  constructor(private readonly screenersService: ScreenersService) {}

  @Public()
  @Get()
  async findAll(@CurrentUser() user?: CurrentUserData) {
    if (!user) {
      return { data: [] };
    }
    return { data: await this.screenersService.findByUserId(user.userId) };
  }

  @Public()
  @Get('presets')
  async getPresets() {
    return { data: this.screenersService.getPresets() };
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser() user: CurrentUserData) {
    return await this.screenersService.findOne(id, user.userId);
  }

  @Get(':id/run')
  async execute(@Param('id') id: string, @CurrentUser() user: CurrentUserData) {
    return await this.screenersService.execute(id, user.userId);
  }

  @Public()
  @Post('run')
  async runFilters(@Body('filters') filters: ScreenerFilter) {
    return await this.screenersService.runFilters(filters);
  }

  @Post()
  async create(@Body() dto: CreateScreenerDto, @CurrentUser() user: CurrentUserData) {
    return await this.screenersService.create(user.userId, dto);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateScreenerDto,
    @CurrentUser() user: CurrentUserData,
  ) {
    return await this.screenersService.update(id, user.userId, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: CurrentUserData) {
    await this.screenersService.remove(id, user.userId);
    return { message: 'Screener deleted successfully' };
  }
}

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Public } from '../../auth/decorators/public.decorator';
import { DataSourceProvidersService, CreateDataSourceProviderDto, UpdateDataSourceProviderDto } from './data-source-providers.service';

@Controller('data-source-providers')
export class DataSourceProvidersController {
  constructor(private readonly service: DataSourceProvidersService) {}

  @Public()
  @Get()
  async findAll() {
    return this.service.findAll();
  }

  @Public()
  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Public()
  @Post()
  async create(@Body() createDto: CreateDataSourceProviderDto) {
    try {
      // Check if provider with same name already exists
      const existing = await this.service.findByName(createDto.name);
      if (existing) {
        throw new HttpException(
          `Provider with name "${createDto.name}" already exists`,
          HttpStatus.CONFLICT,
        );
      }

      return this.service.create(createDto);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        (error as Error).message || 'Failed to create provider',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Public()
  @Put(':id')
  async update(@Param('id') id: string, @Body() updateDto: UpdateDataSourceProviderDto) {
    try {
      return this.service.update(id, updateDto);
    } catch (error) {
      throw new HttpException(
        (error as Error).message || 'Failed to update provider',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Public()
  @Delete(':id')
  async remove(@Param('id') id: string) {
    try {
      return this.service.remove(id);
    } catch (error) {
      throw new HttpException(
        (error as Error).message || 'Failed to delete provider',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Public()
  @Post('initialize')
  async initializeDefaults() {
    try {
      await this.service.initializeDefaults();
      return { message: 'Default providers initialized successfully' };
    } catch (error) {
      throw new HttpException(
        (error as Error).message || 'Failed to initialize defaults',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import { InstrumentsService } from './instrument.service';
import { InstrumentSyncService } from '../instrument-sync/instrument-sync.service';
import {
  CreateInstrumentDto,
  UpdateInstrumentDto,
  QueryInstrumentsDto,
  InstrumentType,
} from './instrument.interface';
import { Public } from '../../auth/decorators/public.decorator';

@Controller('instruments')
export class InstrumentsController {
  constructor(
    private readonly instrumentsService: InstrumentsService,
    private readonly syncService: InstrumentSyncService,
  ) {}

  @Public()
  @Get()
  async findAll(
    @Query('type') type?: InstrumentType,
    @Query('exchange') exchange?: string,
    @Query('sector') sector?: string,
    @Query('search') search?: string,
    @Query('active') active?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit?: number,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
  ) {
    const query: QueryInstrumentsDto = {
      type,
      exchange,
      sector,
      search,
      isActive: active === 'true' ? true : active === 'false' ? false : undefined,
      page,
      limit,
      sortBy: sortBy as any,
      sortOrder: sortOrder as any,
    };
    return this.instrumentsService.findAll(query);
  }

  @Public()
  @Get('search')
  async search(@Query('q') query: string) {
    if (!query) {
      return { data: [] };
    }
    return { data: await this.instrumentsService.search(query) };
  }

  @Public()
  @Get('sector-stats')
  async getSectorStats() {
    return this.instrumentsService.getSectorStats();
  }

  @Public()
  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.instrumentsService.findOne(Number(id));
  }

  @Public()
  @Post('sync')
  async syncSymbols(@Body() dto: { symbols: string[]; provider?: string }) {
    const results = await this.syncService.syncSpecificSymbols(dto.symbols, dto.provider);

    return {
      added: results.added,
      notFound: results.notFound,
      updated: results.updated,
    };
  }

  @Public()
  @Post('fetch-sectors')
  async fetchSectors() {
    return this.instrumentsService.fetchSectors();
  }

  @Post()
  async create(@Body() createInstrumentDto: CreateInstrumentDto) {
    return this.instrumentsService.create(createInstrumentDto);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() updateInstrumentDto: UpdateInstrumentDto,
  ) {
    return this.instrumentsService.update(id, updateInstrumentDto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.instrumentsService.remove(Number(id));
    return { message: 'Instrument deleted successfully' };
  }
}

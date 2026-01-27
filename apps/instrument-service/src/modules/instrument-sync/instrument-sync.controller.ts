import { Controller, Post, Get, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { InstrumentSyncService } from './instrument-sync.service';
import { TriggerSyncDto, SyncResponseDto, SyncHistoryDto } from './dto/sync.dto';
import { Public } from '../../auth/decorators/public.decorator';

@Controller('sync')
export class InstrumentSyncController {
  constructor(private readonly syncService: InstrumentSyncService) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerSync(@Body() dto: TriggerSyncDto = {}): Promise<SyncResponseDto> {
    const results = await this.syncService.runSync({
      providers: dto.providers,
      mode: dto.mode || 'price',
    });

    const total = {
      created: results.reduce((sum, r) => sum + r.created, 0),
      updated: results.reduce((sum, r) => sum + r.updated, 0),
      skipped: results.reduce((sum, r) => sum + r.skipped, 0),
    };

    return {
      success: results.every((r) => r.status !== 'failed'),
      results,
      total,
    };
  }

  @Public()
  @Get('status')
  getStatus() {
    return this.syncService.getLastSyncStatus();
  }

  @Public()
  @Get('providers')
  getProviders() {
    return {
      providers: this.syncService.getAvailableProviders(),
    };
  }
}

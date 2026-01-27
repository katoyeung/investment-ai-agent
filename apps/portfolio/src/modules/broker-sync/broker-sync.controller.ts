import { Controller, Post, Get, Put, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { BrokerSyncService } from './broker-sync.service';
import { JwtAuthGuard } from '../portfolio/guards/jwt-auth.guard';
import { CurrentUser } from '../portfolio/decorators/current-user.decorator';

@ApiTags('portfolio-sync')
@UseGuards(JwtAuthGuard)
@Controller('portfolios/:id/sync')
export class BrokerSyncController {
  constructor(private readonly syncService: BrokerSyncService) {}

  @Post()
  @ApiOperation({ summary: 'Trigger manual portfolio sync from broker' })
  async triggerSync(
    @Param('id') portfolioId: string,
    @CurrentUser() user: any,
  ) {
    return this.syncService.syncPortfolio(portfolioId, user.userId);
  }

  // Note: GET/PUT /config endpoints are handled by SyncController to avoid duplication
}

@ApiTags('brokers')
@Controller('brokers')
export class BrokersController {
  constructor(private readonly syncService: BrokerSyncService) {}

  @Get('available')
  @ApiOperation({ summary: 'Get list of available brokers' })
  async getAvailableBrokers() {
    return {
      brokers: this.syncService.getAvailableBrokers(),
    };
  }
}

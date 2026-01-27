import { Controller, Post, Get, Put, Param, Body, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { SyncService } from "./sync.service";
import { SyncResultDto, SyncStatusDto, UpdateSyncConfigDto } from "./dto/sync.dto";

@Controller("portfolios/:id/sync")
@UseGuards(JwtAuthGuard)
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post()
  async triggerSync(
    @Param("id") portfolioId: string,
    @CurrentUser() user: { userId: string }
  ): Promise<SyncResultDto> {
    return this.syncService.syncPortfolio(portfolioId, user.userId);
  }

  @Get("/status")
  async getSyncStatus(
    @Param("id") portfolioId: string,
    @CurrentUser() user: { userId: string }
  ): Promise<SyncStatusDto> {
    return this.syncService.getSyncStatus(portfolioId, user.userId);
  }

  @Put("/config")
  async updateConfig(
    @Param("id") portfolioId: string,
    @CurrentUser() user: { userId: string },
    @Body() dto: UpdateSyncConfigDto
  ): Promise<SyncStatusDto> {
    return this.syncService.updateSyncConfig(portfolioId, user.userId, dto);
  }
}

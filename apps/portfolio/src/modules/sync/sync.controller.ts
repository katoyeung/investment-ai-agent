import { Controller, Post, Get, Put, Param, Body, UseGuards, Inject, forwardRef, NotFoundException } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { BrokerSyncService } from "../broker-sync/broker-sync.service";
import { PrismaService } from "@investment-ai/database";
import { SyncResultDto, SyncStatusDto, UpdateSyncConfigDto } from "./dto/sync.dto";

@Controller("portfolios/:id/sync")
@UseGuards(JwtAuthGuard)
export class SyncController {
  // Delegate to the new BrokerSyncService which has proper adapter support
  constructor(
    @Inject(forwardRef(() => BrokerSyncService))
    private readonly brokerSyncService: BrokerSyncService,
    private readonly prisma: PrismaService
  ) {}

  @Post()
  async triggerSync(
    @Param("id") portfolioId: string,
    @CurrentUser() user: { userId: string }
  ): Promise<SyncResultDto> {
    // Delegate to new BrokerSyncService which has case-insensitive broker lookup
    const result = await this.brokerSyncService.syncPortfolio(portfolioId, user.userId);

    // Map the result to the old DTO format for backward compatibility
    return {
      portfolioId,
      status: result.status === 'success' ? 'SUCCESS' : 'FAILED',
      syncedAt: new Date(),
      summary: {
        added: result.added,
        updated: result.updated,
        closed: result.removed,
        unchanged: 0,
        errors: result.errors.length,
      },
      errors: result.errors.map(msg => ({ symbol: 'ALL', message: msg })),
    };
  }

  @Get("/status")
  async getSyncStatus(
    @Param("id") portfolioId: string,
    @CurrentUser() user: { userId: string }
  ): Promise<SyncStatusDto> {
    // Verify portfolio exists and user owns it
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id: portfolioId },
    });

    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }

    if (portfolio.ownerId !== user.userId) {
      throw new Error('You can only view sync status for your own portfolios');
    }

    // Get sync configuration
    const syncConfig = await this.prisma.portfolioSync.findUnique({
      where: { portfolioId },
    });

    let brokerInfo: { name: string; type: string } | null = null;
    let walletOverview: Array<{ walletName: string; balance: number; activate: boolean }> | null = null;

    if (syncConfig?.brokerCredentialId) {
      const credential = await this.prisma.brokerCredential.findUnique({
        where: { id: syncConfig.brokerCredentialId },
        include: { broker: true },
      });

      if (credential?.broker) {
        brokerInfo = {
          name: credential.broker.name,
          type: credential.broker.type,
        };

        // Include wallet overview for FUTU
        if (credential.broker.name.toLowerCase() === 'futu' && syncConfig.metadata) {
          const metadata = syncConfig.metadata as any;
          if (metadata.futu?.walletOverview) {
            walletOverview = metadata.futu.walletOverview;
          }
        }
      }
    }

    return {
      portfolioId,
      isConfigured: !!syncConfig,
      isActive: syncConfig?.isActive ?? false,
      autoSync: syncConfig?.autoSync ?? false,
      syncInterval: syncConfig?.syncInterval ?? 3600,
      lastSyncAt: syncConfig?.lastSyncAt || null,
      nextSyncAt: null, // TODO: Calculate based on syncInterval
      broker: brokerInfo,
      walletOverview,
    };
  }

  @Put("/config")
  async updateConfig(
    @Param("id") portfolioId: string,
    @CurrentUser() user: { userId: string },
    @Body() dto: UpdateSyncConfigDto
  ): Promise<SyncStatusDto> {
    // Verify portfolio exists and user owns it
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id: portfolioId },
    });

    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }

    if (portfolio.ownerId !== user.userId) {
      throw new Error('Only portfolio owner can configure sync');
    }

    // Get existing sync config to check if we're changing credentials
    const existingSync = await this.prisma.portfolioSync.findUnique({
      where: { portfolioId },
    });

    // If brokerCredentialId is provided, verify it exists and belongs to user
    let brokerCredentialId = dto.brokerCredentialId || existingSync?.brokerCredentialId;
    let broker: { name: string; type: string } | null = null;

    if (!brokerCredentialId) {
      throw new NotFoundException('No broker credential specified and no existing sync configuration found');
    }

    if (dto.brokerCredentialId) {
      const credential = await this.prisma.brokerCredential.findUnique({
        where: { id: dto.brokerCredentialId },
        include: { broker: true },
      });

      if (!credential) {
        throw new NotFoundException('Broker credential not found');
      }

      if (credential.userId !== user.userId) {
        throw new Error('You can only use your own broker credentials');
      }
    }

    // Get broker info for response
    const credential = await this.prisma.brokerCredential.findUnique({
      where: { id: brokerCredentialId },
      include: { broker: true },
    });

    if (credential?.broker) {
      broker = {
        name: credential.broker.name,
        type: credential.broker.type,
      };
    }

    // Upsert portfolio_sync configuration
    await this.prisma.portfolioSync.upsert({
      where: { portfolioId },
      create: {
        portfolioId,
        brokerCredentialId,
        syncInterval: dto.syncInterval || 3600,
        isActive: true,
        autoSync: dto.autoSync ?? true,
      },
      update: {
        ...(dto.brokerCredentialId && { brokerCredentialId }),
        syncInterval: dto.syncInterval || 3600,
        isActive: true,
        autoSync: dto.autoSync ?? true,
      },
    });

    // Get the sync configuration to return current status
    const syncConfig = await this.prisma.portfolioSync.findUnique({
      where: { portfolioId },
    });

    let brokerInfo: { name: string; type: string } | null = null;
    if (syncConfig?.brokerCredentialId) {
      const credential = await this.prisma.brokerCredential.findUnique({
        where: { id: syncConfig.brokerCredentialId },
        include: { broker: true },
      });
      if (credential?.broker) {
        brokerInfo = {
          name: credential.broker.name,
          type: credential.broker.type,
        };
      }
    }

    return {
      portfolioId,
      isConfigured: !!syncConfig,
      isActive: syncConfig?.isActive ?? false,
      autoSync: syncConfig?.autoSync ?? false,
      syncInterval: syncConfig?.syncInterval ?? 3600,
      lastSyncAt: syncConfig?.lastSyncAt || null,
      nextSyncAt: null, // TODO: Calculate based on syncInterval
      broker: brokerInfo,
    };
  }
}

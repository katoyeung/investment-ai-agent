import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '@investment-ai/database';
import { BrokerSyncService } from './broker-sync.service';

@Injectable()
export class BrokerSyncScheduler {
  private readonly logger = new Logger(BrokerSyncScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly syncService: BrokerSyncService,
  ) {}

  // Run every 15 minutes to check for portfolios that need sync
  @Cron('0 */15 * * * *', { timeZone: 'UTC' })
  async autoSync() {
    this.logger.log('Checking for portfolios due for auto-sync...');

    // Get portfolios with auto-sync enabled
    const syncConfigs = await this.prisma.portfolioSync.findMany({
      where: {
        isActive: true,
        autoSync: true,
      },
      include: {
        portfolio: {
          include: {
            owner: true,
          },
        },
      },
    });

    const now = Date.now();
    const syncInterval = 15 * 60 * 1000; // 15 minutes in ms (minimum check interval)

    for (const config of syncConfigs) {
      const lastSync = config.lastSyncAt ? new Date(config.lastSyncAt).getTime() : 0;
      const interval = Math.max(config.syncInterval * 1000, syncInterval); // Use the configured interval or 15 min minimum

      if (now - lastSync >= interval) {
        this.logger.log(`Auto-syncing portfolio: ${config.portfolio.name}`);

        try {
          await this.syncService.syncPortfolio(config.portfolioId, config.portfolio.ownerId);
        } catch (error) {
          this.logger.error(`Auto-sync failed for portfolio ${config.portfolioId}:`, error);
        }
      }
    }
  }
}

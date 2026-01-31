import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { PrismaService } from "@investment-ai/database";
import { BinanceConnector } from "@investment-ai/connectors";
import { BrokerType, Position } from "@investment-ai/shared";
import { CredentialService } from "../credential/credential.service";
import { SyncResultDto, SyncStatusDto, UpdateSyncConfigDto } from "./dto/sync.dto";
import { FutuConnector } from "@investment-ai/connectors";

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);
  private readonly connectorMap = new Map<BrokerType, any>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialService: CredentialService,
  ) {
    // Initialize connectors - store class constructors, not instances
    this.connectorMap.set(BrokerType.BINANCE, BinanceConnector);
    this.connectorMap.set(BrokerType.FUTU, FutuConnector);
  }

  /**
   * Main sync orchestration - fetch positions from broker and sync to database
   */
  async syncPortfolio(portfolioId: string, userId: string): Promise<SyncResultDto> {
    const startTime = Date.now();
    this.logger.log(`Starting sync for portfolio ${portfolioId}`);

    let connector: any = null;

    try {
      // 1. Get sync configuration
      const syncConfig = await this.getSyncConfiguration(portfolioId, userId);

      // 2. Fetch positions and wallet overview from broker (keep connector connected)
      const { brokerPositions, walletOverview, connector: conn } = await this.fetchBrokerData(
        userId,
        syncConfig.brokerCredentialId,
        true,
      );
      connector = conn;

      // 3. Fetch current prices using the connector (uses Binance API)
      const symbols = [...new Set(brokerPositions.map(p => p.symbol))];
      this.logger.debug(`Fetching prices for ${symbols.length} symbols: ${symbols.join(", ")}`);
      const prices = await connector.getCurrentPrices(symbols);
      this.logger.debug(`Fetched ${prices.size} prices from Binance API`);

      // 4. Perform sync (compare and update database)
      const syncResult = await this.performSync(
        portfolioId,
        userId,
        syncConfig.broker.name,
        brokerPositions,
        prices,
      );

      // 5. Update lastSyncAt and wallet overview
      await this.prisma.portfolioSync.update({
        where: { portfolioId },
        data: {
          lastSyncAt: new Date(),
          metadata: {
            walletOverview,
            lastWalletOverviewUpdate: new Date().toISOString(),
          },
        },
      });

      const duration = Date.now() - startTime;
      this.logger.log(
        `Sync completed in ${duration}ms: ${syncResult.summary.added} added, ` +
          `${syncResult.summary.updated} updated, ${syncResult.summary.closed} closed`,
      );

      return {
        portfolioId,
        status: syncResult.summary.errors > 0 ? "PARTIAL" : "SUCCESS",
        syncedAt: new Date(),
        summary: syncResult.summary,
        errors: syncResult.errors,
        nextSyncAt: this.calculateNextSync(syncConfig.syncInterval),
      };
    } catch (error) {
      this.logger.error(`Sync failed for portfolio ${portfolioId}: ${error}`);

      return {
        portfolioId,
        status: "FAILED",
        syncedAt: new Date(),
        summary: {
          added: 0,
          updated: 0,
          closed: 0,
          unchanged: 0,
          errors: 1,
        },
        errors: [
          {
            symbol: "ALL",
            message: error instanceof Error ? error.message : String(error),
          },
        ],
      };
    } finally {
      // Make sure to disconnect the connector
      if (connector) {
        try {
          await connector.disconnect();
        } catch (e) {
          // Ignore disconnect errors
        }
      }
    }
  }

  /**
   * Get sync configuration status for a portfolio
   */
  async getSyncStatus(portfolioId: string, userId: string): Promise<SyncStatusDto> {
    // Check if portfolio exists and user has access
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    const syncConfig = await this.prisma.portfolioSync.findUnique({
      where: { portfolioId },
      include: {
        portfolio: {
          include: {
            sync: {
              include: {
                portfolio: true,
              },
            },
          },
        },
      },
    });

    if (!syncConfig) {
      return {
        portfolioId,
        isConfigured: false,
        isActive: false,
        autoSync: false,
        syncInterval: 3600,
        lastSyncAt: null,
        nextSyncAt: null,
        broker: null,
      };
    }

    // Get broker credential info
    const credential = await this.prisma.brokerCredential.findUnique({
      where: { id: syncConfig.brokerCredentialId },
      include: { broker: true },
    });

    return {
      portfolioId,
      isConfigured: true,
      isActive: syncConfig.isActive,
      autoSync: syncConfig.autoSync,
      syncInterval: syncConfig.syncInterval,
      lastSyncAt: syncConfig.lastSyncAt,
      nextSyncAt: syncConfig.lastSyncAt
        ? this.calculateNextSync(syncConfig.syncInterval, syncConfig.lastSyncAt)
        : null,
      broker: credential
        ? {
            name: credential.broker.name,
            type: credential.broker.type,
          }
        : null,
      walletOverview: (syncConfig.metadata as any)?.walletOverview || null,
    };
  }

  /**
   * Update sync configuration
   */
  async updateSyncConfig(
    portfolioId: string,
    userId: string,
    dto: UpdateSyncConfigDto,
  ): Promise<SyncStatusDto> {
    // Verify user owns the portfolio
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { id: portfolioId },
    });

    if (!portfolio || portfolio.ownerId !== userId) {
      throw new NotFoundException("Portfolio not found or access denied");
    }

    // Check if sync config exists
    const existing = await this.prisma.portfolioSync.findUnique({
      where: { portfolioId },
    });

    // If brokerCredentialId is provided, verify the credential exists and belongs to the user
    if (dto.brokerCredentialId) {
      this.logger.log(`Looking for credential: ${dto.brokerCredentialId} for user: ${userId}`);

      const credential = await this.prisma.brokerCredential.findFirst({
        where: {
          id: dto.brokerCredentialId,
          userId: userId,
        },
      });

      if (!credential) {
        this.logger.error(`Credential not found. Looking for ID: ${dto.brokerCredentialId}, User: ${userId}`);

        // Try to find the credential without user filter to see what's wrong
        const anyCredential = await this.prisma.brokerCredential.findUnique({
          where: { id: dto.brokerCredentialId },
          select: { id: true, userId: true, brokerId: true, name: true },
        });

        if (anyCredential) {
          this.logger.error(`Credential exists but belongs to user: ${anyCredential.userId} (current user: ${userId})`);
          throw new NotFoundException(`Broker credential belongs to a different user (${anyCredential.userId})`);
        } else {
          this.logger.error(`Credential ${dto.brokerCredentialId} doesn't exist in database`);
          throw new NotFoundException("Broker credential not found");
        }
      }

      this.logger.log(`Found credential: ${credential.name || credential.brokerId}`);
    }

    if (!existing) {
      // Create new sync configuration
      if (!dto.brokerCredentialId) {
        throw new NotFoundException("Broker credential ID is required to set up sync");
      }

      await this.prisma.portfolioSync.create({
        data: {
          portfolioId,
          brokerCredentialId: dto.brokerCredentialId,
          isActive: true,
          autoSync: dto.autoSync ?? true,
          syncInterval: dto.syncInterval ?? 3600,
        },
      });

      this.logger.log(`Created sync config for portfolio ${portfolioId}`);
    } else {
      // Update existing sync configuration
      await this.prisma.portfolioSync.update({
        where: { portfolioId },
        data: {
          ...(dto.brokerCredentialId && { brokerCredentialId: dto.brokerCredentialId }),
          ...(dto.syncInterval !== undefined && { syncInterval: dto.syncInterval }),
          ...(dto.autoSync !== undefined && { autoSync: dto.autoSync }),
        },
      });

      this.logger.log(`Updated sync config for portfolio ${portfolioId}`);
    }

    // Return updated status
    return this.getSyncStatus(portfolioId, userId);
  }

  /**
   * Fetch positions and wallet overview from broker using connector
   */
  private async fetchBrokerData(
    userId: string,
    credentialId: string,
    keepConnected: boolean = false,
  ): Promise<{
    brokerPositions: Position[];
    walletOverview: Array<{ walletName: string; balance: number; activate: boolean }> | null;
    connector: any;
    broker: BrokerType;
  }> {
    this.logger.log(`Fetching positions and wallet overview using credential ${credentialId}`);

    // Get decrypted credentials by ID
    const credentials = await this.credentialService.getDecryptedCredentialsById(userId, credentialId);

    // Get broker type from credential
    const broker = await this.getBrokerTypeFromCredentialId(credentialId);

    // Debug log (masked)
    this.logger.debug(`Using API Key: ${credentials.apiKey ? credentials.apiKey.substring(0, 8) : 'UNDEFINED'}...${credentials.apiKey ? credentials.apiKey.substring(credentials.apiKey.length - 4) : ''}`);
    this.logger.debug(`API Secret length: ${credentials.apiSecret?.length || 0}`);
    this.logger.debug(`Testnet: ${credentials.isTestnet}`);

    // Get connector
    // Normalize broker name to uppercase to match BrokerType enum values
    const brokerUpper = broker.toUpperCase();
    const ConnectorClass = this.connectorMap.get(brokerUpper as BrokerType);
    if (!ConnectorClass) {
      throw new Error(`No connector found for broker: ${broker}`);
    }

    const connector = new ConnectorClass(credentials.isTestnet);

    // Connect and fetch data
    this.logger.debug(`Connecting to ${broker}...`);
    await connector.connect({
      apiKey: credentials.apiKey,
      apiSecret: credentials.apiSecret,
    });

    try {
      // Fetch both positions and wallet overview
      const [positions, walletOverview] = await Promise.allSettled([
        connector.getOpenPositions(),
        broker === BrokerType.BINANCE ? (connector as any).getWalletBalanceOverview('USDT') : Promise.resolve(null),
      ]);

      const brokerPositions = positions.status === 'fulfilled' ? positions.value : [];
      const walletData = walletOverview.status === 'fulfilled' ? walletOverview.value : null;

      this.logger.log(`Fetched ${brokerPositions.length} positions from ${broker}`);
      if (walletData) {
        const totalBalance = walletData.reduce((sum: number, w: any) => sum + w.balance, 0);
        this.logger.log(`Fetched wallet overview: Total balance ${totalBalance.toFixed(2)} USDT`);
      }

      // Only disconnect if not keeping connected
      if (!keepConnected) {
        await connector.disconnect();
      }

      return { brokerPositions, walletOverview: walletData, connector, broker };
    } catch (error) {
      // Disconnect on error
      await connector.disconnect();
      throw error;
    }
  }

  /**
   * Get broker type from credential ID
   */
  private async getBrokerTypeFromCredentialId(credentialId: string): Promise<BrokerType> {
    const credential = await this.prisma.brokerCredential.findUnique({
      where: { id: credentialId },
      include: { broker: true },
    });

    if (!credential) {
      throw new NotFoundException('Credential not found');
    }

    return credential.broker.name.toUpperCase() as BrokerType;
  }

  /**
   * Perform sync - compare broker positions with database and update/create/close
   */
  private async performSync(
    portfolioId: string,
    userId: string,
    brokerName: string,
    brokerPositions: Position[],
    prices: Map<string, number>,
  ): Promise<{
    summary: {
      added: number;
      updated: number;
      closed: number;
      unchanged: number;
      errors: number;
    };
    errors?: Array<{ symbol: string; message: string }>;
  }> {
    const summary = {
      added: 0,
      updated: 0,
      closed: 0,
      unchanged: 0,
      errors: 0,
    };
    const errors: Array<{ symbol: string; message: string }> = [];

    // Get existing positions for this portfolio and broker
    // Include both BROKER_SYNC and MANUAL positions from previous syncs
    const existingPositions = await this.prisma.position.findMany({
      where: {
        portfolioId,
        broker: brokerName,
        source: {
          in: ["BROKER_SYNC", "MANUAL"],
        },
      },
    });

    // Create a map for quick lookup: symbol -> position
    const existingMap = new Map<string, typeof existingPositions[0]>();
    for (const pos of existingPositions) {
      const key = `${pos.symbol}_${pos.assetType}`;
      existingMap.set(key, pos);
    }

    // Track which symbols were found in broker
    const foundKeys = new Set<string>();

    // Process each broker position
    for (const brokerPos of brokerPositions) {
      const key = `${brokerPos.symbol}_${brokerPos.assetType}`;
      foundKeys.add(key);

      const existing = existingMap.get(key);
      const currentPrice = prices.get(brokerPos.symbol) || brokerPos.currentPrice || brokerPos.avgCost || 0;

      try {
        if (!existing) {
          // NEW position - create it
          await this.prisma.position.create({
            data: {
              portfolioId,
              userId,
              source: "BROKER_SYNC",
              broker: brokerName,
              assetType: brokerPos.assetType,
              symbol: brokerPos.symbol,
              quantity: brokerPos.quantity,
              avgCost: brokerPos.avgCost || 0,
              currentPrice: currentPrice,
              currency: brokerPos.currency,
              marketValue: brokerPos.quantity * currentPrice,
              unrealizedPnl:
                brokerPos.quantity *
                  (currentPrice -
                    (brokerPos.avgCost || 0)) || 0,
              metadata: brokerPos.metadata as any,
              lastSyncedAt: new Date(),
            },
          });
          summary.added++;
          this.logger.debug(`Added new position: ${brokerPos.symbol}`);
        } else if (this.hasPositionChanged(existing, brokerPos, currentPrice)) {
          // UPDATED position - update it
          await this.prisma.position.update({
            where: { id: existing.id },
            data: {
              quantity: brokerPos.quantity,
              avgCost: brokerPos.avgCost || existing.avgCost,
              currentPrice: currentPrice,
              marketValue: brokerPos.quantity * currentPrice,
              unrealizedPnl:
                brokerPos.quantity *
                  (currentPrice - existing.avgCost) || 0,
              metadata: brokerPos.metadata as any,
              lastSyncedAt: new Date(),
            },
          });
          summary.updated++;
          this.logger.debug(`Updated position: ${brokerPos.symbol}`);
        } else {
          // UNCHANGED position
          summary.unchanged++;
          this.logger.debug(`Position unchanged: ${brokerPos.symbol}`);
        }
      } catch (error) {
        summary.errors++;
        errors.push({
          symbol: brokerPos.symbol,
          message: error instanceof Error ? error.message : String(error),
        });
        this.logger.error(`Error processing position ${brokerPos.symbol}: ${error}`);
      }
    }

    // Handle CLOSED positions - exist in DB but not in broker response
    for (const [key, existing] of existingMap.entries()) {
      if (!foundKeys.has(key)) {
        try {
          await this.prisma.position.update({
            where: { id: existing.id },
            data: {
              quantity: 0, // Mark as closed
              source: "CLOSED", // Mark as closed position
              lastSyncedAt: new Date(),
            },
          });
          summary.closed++;
          this.logger.debug(`Closed position: ${existing.symbol}`);
        } catch (error) {
          summary.errors++;
          errors.push({
            symbol: existing.symbol,
            message: error instanceof Error ? error.message : String(error),
          });
          this.logger.error(`Error closing position ${existing.symbol}: ${error}`);
        }
      }
    }

    return { summary, errors };
  }

  /**
   * Check if position has changed compared to broker data
   */
  private hasPositionChanged(
    existing: {
      quantity: number;
      avgCost: number;
      currentPrice: number | null;
      id: string;
    },
    brokerPos: Position,
    currentPrice: number,
  ): boolean {
    const quantityChanged = Math.abs(existing.quantity - brokerPos.quantity) > 0.0001;

    // Price changed if:
    // 1. Existing price is null and we now have a price (fill in missing data)
    // 2. Existing price differs significantly from new price
    const priceChanged =
      (existing.currentPrice === null && currentPrice > 0) ||
      (existing.currentPrice !== null &&
        Math.abs(existing.currentPrice - currentPrice) > 0.01);

    return quantityChanged || priceChanged;
  }

  /**
   * Get sync configuration for portfolio
   */
  private async getSyncConfiguration(portfolioId: string, userId: string): Promise<{
    brokerCredentialId: string;
    syncInterval: number;
    autoSync: boolean;
    isActive: boolean;
    lastSyncAt: Date | null;
    broker: {
      id: string;
      name: string;
      type: string;
    };
  }> {
    const syncConfig = await this.prisma.portfolioSync.findUnique({
      where: { portfolioId },
      include: {
        portfolio: true,
      },
    });

    if (!syncConfig) {
      throw new NotFoundException("Sync configuration not found for this portfolio");
    }

    if (syncConfig.portfolio.ownerId !== userId) {
      throw new Error("Only portfolio owner can trigger sync");
    }

    if (!syncConfig.isActive) {
      throw new Error("Sync is not active for this portfolio");
    }

    // Get broker credential info
    const credential = await this.prisma.brokerCredential.findUnique({
      where: { id: syncConfig.brokerCredentialId },
      include: { broker: true },
    });

    if (!credential) {
      throw new NotFoundException("Broker credential not found");
    }

    return {
      brokerCredentialId: syncConfig.brokerCredentialId,
      syncInterval: syncConfig.syncInterval,
      autoSync: syncConfig.autoSync,
      isActive: syncConfig.isActive,
      lastSyncAt: syncConfig.lastSyncAt,
      broker: credential.broker,
    };
  }

  /**
   * Calculate next sync time based on interval
   */
  private calculateNextSync(intervalSeconds: number, from?: Date): Date {
    const base = from || new Date();
    return new Date(base.getTime() + intervalSeconds * 1000);
  }
}

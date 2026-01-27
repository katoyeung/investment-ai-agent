# Binance Broker Sync Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enable users to sync their Binance spot and futures holdings to portfolio positions automatically

**Architecture:** SyncService in portfolio app uses BinanceConnector to fetch positions, compares with DB, updates/creates/closes positions. Credentials encrypted at rest, decrypted via CredentialService.

**Tech Stack:** NestJS (portfolio service), Prisma (PostgreSQL), existing connectors package, crypto (for encryption/decryption)

---

## Task 1: Update BinanceConnector for Spot + Futures Positions

**Files:**
- Modify: `packages/connectors/src/binance/index.ts`

**Step 1: Add futures account interface**

```typescript
// After existing interfaces (around line 60), add:

interface BinanceFuturesPosition {
  symbol: string;
  positionAmt: string;
  entryPrice: string;
  markPrice: string;
  unRealizedProfit: string;
  liquidationPrice: string;
  leverage: string;
  maxNotionalValue: string;
  marginType: string;
  isolated: boolean;
  positionSide: string;
  notional: string;
  isolatedWallet: string;
  updateTime: number;
}
```

**Step 2: Add futures credentials and URL to constructor**

```typescript
// In constructor (around line 83), add:
private readonly futuresBaseUrl = "https://fapi.binance.com";

// If testnet mode:
if (testnet) {
  this.baseUrl = "https://testnet.binance.vision";
  this.futuresBaseUrl = "https://testnet.binancefuture.com";
}
```

**Step 3: Replace getOpenPositions method**

```typescript
// Replace the existing getOpenPositions method (lines 142-159) with:

async getOpenPositions(): Promise<Position[]> {
  if (!this.credentials) throw new Error("Not connected");

  const [spotPositions, futuresPositions] = await Promise.all([
    this.getSpotPositions(),
    this.getFuturesPositions().catch(() => []), // Futures may fail, don't block spot
  ]);

  return [...spotPositions, ...futuresPositions];
}

/**
 * Get spot trading positions from account balances
 * Non-zero balances are converted to positions
 */
private async getSpotPositions(): Promise<Position[]> {
  if (!this.credentials) throw new Error("Not connected");

  const accountInfo = await this.signedRequest<BinanceAccountInfo>("/api/v3/account");
  const positions: Position[] = [];

  // Get USDT price for assets that need pairing
  const usdtAssets = accountInfo.balances.filter(
    (b) => parseFloat(b.free) + parseFloat(b.locked) > 0 && b.asset !== "USDT" && b.asset !== "BUSD"
  );

  for (const balance of usdtAssets) {
    const total = parseFloat(balance.free) + parseFloat(balance.locked);
    if (total > 0) {
      // Try to get current price for avgCost estimation
      let avgCost = 0;
      try {
        avgCost = await this.getCurrentPrice(`${balance.asset}USDT`);
      } catch {
        // Symbol may not exist, use 0
      }

      positions.push({
        id: `spot_${balance.asset}`,
        broker: this.broker,
        assetType: AssetType.CRYPTO,
        symbol: `${balance.asset}USDT`,
        quantity: total,
        avgCost,
        currency: Currency.USDT,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  // Also track USDT/BUSD as cash
  const usdtBalance = accountInfo.balances.find((b) => b.asset === "USDT");
  if (usdtBalance && parseFloat(usdtBalance.free) + parseFloat(usdtBalance.locked) > 0) {
    positions.push({
      id: `spot_USDT`,
      broker: this.broker,
      assetType: AssetType.CRYPTO,
      symbol: "USDT",
      quantity: parseFloat(usdtBalance.free) + parseFloat(usdtBalance.locked),
      avgCost: 1,
      currency: Currency.USDT,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  return positions;
}

/**
 * Get futures positions from USDⓈ-M futures
 */
private async getFuturesPositions(): Promise<Position[]> {
  if (!this.credentials) throw new Error("Not connected");

  const response = await this.signedFuturesRequest<BinanceFuturesPosition[]>("/fapi/v2/positionRisk");

  return response
    .filter((p) => parseFloat(p.positionAmt) !== 0)
    .map((p) => {
      const quantity = parseFloat(p.positionAmt);
      return {
        id: `futures_${p.symbol}_${p.positionSide}`,
        broker: this.broker,
        assetType: AssetType.CRYPTO,
        symbol: p.symbol,
        quantity: Math.abs(quantity),
        avgCost: parseFloat(p.entryPrice),
        currency: Currency.USDT,
        createdAt: new Date(p.updateTime),
        updatedAt: new Date(p.updateTime),
        metadata: {
          positionSide: p.positionSide,
          leverage: p.leverage,
          unrealizedProfit: parseFloat(p.unRealizedProfit),
          notional: parseFloat(p.notional),
        },
      };
    });
}

/**
 * Make a signed request to futures API
 */
private async signedFuturesRequest<T>(
  endpoint: string,
  params: Record<string, string> = {},
  method: "GET" | "POST" | "DELETE" = "GET"
): Promise<T> {
  if (!this.credentials) throw new Error("Not connected");

  const queryString = new URLSearchParams(params).toString();
  const timestamp = Date.now();
  const signature = crypto
    .createHmac("sha256", this.credentials.apiSecret)
    .update(queryString + "&timestamp=" + timestamp)
    .digest("hex");

  const url = `${this.futuresBaseUrl}${endpoint}?${queryString}&timestamp=${timestamp}&signature=${signature}`;

  const response = await axios({
    method,
    url,
    headers: { "X-MBX-APIKEY": this.credentials.apiKey },
  });

  return response.data;
}
```

**Step 4: Commit**

```bash
cd /Volumes/Dev/workspace/investment-ai-agent
git add packages/connectors/src/binance/index.ts
git commit -m "feat(binance-connector): add spot and futures position fetching"
```

---

## Task 2: Create CredentialService for Decryption

**Files:**
- Create: `apps/portfolio/src/modules/credential/credential.service.ts`
- Create: `apps/portfolio/src/modules/credential/credential.module.ts`
- Create: `apps/portfolio/src/modules/credential/credential.controller.ts`
- Create: `apps/portfolio/src/modules/credential/dto/credential.dto.ts`
- Modify: `apps/portfolio/src/modules/portfolio/portfolio.module.ts`

**Step 1: Create credential DTOs**

Create `apps/portfolio/src/modules/credential/dto/credential.dto.ts`:

```typescript
import { IsString, IsEnum, IsOptional, IsBoolean } from "class-validator";

export enum BrokerType {
  BINANCE = "BINANCE",
  OKX = "OKX",
  BITGET = "BITGET",
  IBKR = "IBKR",
  FUTU = "FUTU",
}

export class CreateCredentialDto {
  @IsEnum(BrokerType)
  broker: BrokerType;

  @IsString()
  apiKey: string;

  @IsString()
  apiSecret: string;

  @IsOptional()
  @IsString()
  passphrase?: string; // For OKX, Bitget

  @IsOptional()
  @IsBoolean()
  isTestnet?: boolean;
}

export class CredentialResponseDto {
  id: string;
  broker: string;
  isActive: boolean;
  isTestnet: boolean;
  maskedKey: string; // Show only first 4 and last 4 chars
  createdAt: Date;
}
```

**Step 2: Create CredentialService**

Create `apps/portfolio/src/modules/credential/credential.service.ts`:

```typescript
import { Injectable, ConflictException, NotFoundException } from "@nestjs/common";
import { PrismaService } from "@investment-ai/database";
import { CreateCredentialDto, CredentialResponseDto, BrokerType } from "./dto/credential.dto";
import crypto from "crypto";

// Encryption key from env - MUST be 32 bytes for AES-256
const ENCRYPTION_KEY = process.env.CREDENTIAL_ENCRYPTION_KEY || crypto.randomBytes(32).toString("hex");
const ALGORITHM = "aes-256-gcm";

@Injectable()
export class CredentialService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Store encrypted broker credentials
   */
  async createCredential(userId: string, dto: CreateCredentialDto): Promise<CredentialResponseDto> {
    // Check if credential already exists for this broker
    const broker = await this.prisma.brokerProvider.findUnique({
      where: { name: dto.broker },
    });

    if (!broker) {
      throw new NotFoundException(`Broker ${dto.broker} not found`);
    }

    const existing = await this.prisma.brokerCredential.findUnique({
      where: {
        userId_brokerId: {
          userId,
          brokerId: broker.id,
        },
      },
    });

    if (existing) {
      throw new ConflictException(`Credential for ${dto.broker} already exists. Update instead.`);
    }

    const { apiKey, apiSecret, passphrase, isTestnet = false } = dto;

    // Encrypt credentials
    const { encrypted: apiKeyEncrypted, iv: apiKeyIv, authTag: apiKeyTag } = this.encrypt(apiKey);
    const { encrypted: apiSecretEncrypted, iv: apiSecretIv, authTag: apiSecretTag } = this.encrypt(apiSecret);

    const credential = await this.prisma.brokerCredential.create({
      data: {
        userId,
        brokerId: broker.id,
        apiKeyEncrypted: JSON.stringify({ encrypted: apiKeyEncrypted, iv: apiKeyIv, authTag: apiKeyTag }),
        apiSecretEncrypted: JSON.stringify({ encrypted: apiSecretEncrypted, iv: apiSecretIv, authTag: apiSecretTag }),
        additionalConfig: passphrase ? { passphrase: this.encrypt(passphrase) } : null,
        isTestnet,
      },
      include: {
        broker: true,
      },
    });

    return this.toResponseDto(credential);
  }

  /**
   * Get decrypted credentials for connector use
   * Returns plain credentials - NEVER expose to frontend
   */
  async getDecryptedCredentials(credentialId: string, userId: string): Promise<Record<string, string>> {
    const credential = await this.prisma.brokerCredential.findFirst({
      where: {
        id: credentialId,
        userId,
      },
      include: {
        broker: true,
      },
    });

    if (!credential) {
      throw new NotFoundException("Credential not found");
    }

    const apiKeyParsed = JSON.parse(credential.apiKeyEncrypted);
    const apiSecretParsed = JSON.parse(credential.apiSecretEncrypted);

    const credentials: Record<string, string> = {
      apiKey: this.decrypt(apiKeyParsed.encrypted, apiKeyParsed.iv, apiKeyParsed.authTag),
      apiSecret: this.decrypt(apiSecretParsed.encrypted, apiSecretParsed.iv, apiSecretParsed.authTag),
    };

    // Add passphrase if exists (OKX, Bitget)
    if (credential.additionalConfig && typeof credential.additionalConfig === "object") {
      const config = credential.additionalConfig as any;
      if (config.passphrase) {
        credentials.passphrase = this.decrypt(config.passphrase.encrypted, config.passphrase.iv, config.passphrase.authTag);
      }
    }

    if (credential.isTestnet) {
      credentials.testnet = "true";
    }

    return credentials;
  }

  /**
   * List user's credentials (masked)
   */
  async getCredentials(userId: string): Promise<CredentialResponseDto[]> {
    const credentials = await this.prisma.brokerCredential.findMany({
      where: { userId },
      include: {
        broker: true,
      },
    });

    return credentials.map((c) => this.toResponseDto(c));
  }

  /**
   * Delete credential
   */
  async deleteCredential(credentialId: string, userId: string): Promise<void> {
    const credential = await this.prisma.brokerCredential.findFirst({
      where: { id: credentialId, userId },
    });

    if (!credential) {
      throw new NotFoundException("Credential not found");
    }

    await this.prisma.brokerCredential.delete({
      where: { id: credentialId },
    });
  }

  /**
   * Encrypt sensitive data
   */
  private encrypt(text: string): { encrypted: string; iv: string; authTag: string } {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(ENCRYPTION_KEY, "hex"), iv);
    let encrypted = cipher.update(text, "utf8", "hex");
    encrypted += cipher.final("hex");
    const authTag = cipher.getAuthAuthTag();

    return {
      encrypted,
      iv: iv.toString("hex"),
      authTag: authTag.toString("hex"),
    };
  }

  /**
   * Decrypt sensitive data
   */
  private decrypt(encrypted: string, ivHex: string, authTagHex: string): string {
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      Buffer.from(ENCRYPTION_KEY, "hex"),
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
    let decrypted = decipher.update(encrypted, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  }

  private toResponseDto(credential: any): CredentialResponseDto {
    const maskedKey = this.maskKey(credential.apiKeyEncrypted);

    return {
      id: credential.id,
      broker: credential.broker.name,
      isActive: credential.isActive,
      isTestnet: credential.isTestnet,
      maskedKey,
      createdAt: credential.createdAt,
    };
  }

  private maskKey(encryptedKey: string): string {
    // Just show a placeholder - real key is encrypted anyway
    return "••••••••••••••••";
  }
}
```

**Step 3: Create CredentialController**

Create `apps/portfolio/src/modules/credential/credential.controller.ts`:

```typescript
import { Controller, Get, Post, Delete, Body, Param, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { CredentialService } from "./credential.service";
import { CreateCredentialDto, CredentialResponseDto } from "./dto/credential.dto";

@Controller("api/v1/credentials")
@UseGuards(JwtAuthGuard)
export class CredentialController {
  constructor(private readonly credentialService: CredentialService) {}

  @Post()
  async create(
    @CurrentUser() user: { userId: string },
    @Body() dto: CreateCredentialDto
  ): Promise<CredentialResponseDto> {
    return this.credentialService.createCredential(user.userId, dto);
  }

  @Get()
  async list(@CurrentUser() user: { userId: string }): Promise<CredentialResponseDto[]> {
    return this.credentialService.getCredentials(user.userId);
  }

  @Delete(":id")
  async delete(
    @CurrentUser() user: { userId: string },
    @Param("id") id: string
  ): Promise<void> {
    return this.credentialService.deleteCredential(id, user.userId);
  }
}
```

**Step 4: Create CredentialModule**

Create `apps/portfolio/src/modules/credential/credential.module.ts`:

```typescript
import { Module } from "@nestjs/common";
import { CredentialController } from "./credential.controller";
import { CredentialService } from "./credential.service";
import { PrismaModule } from "@investment-ai/database";

@Module({
  imports: [PrismaModule],
  controllers: [CredentialController],
  providers: [CredentialService],
  exports: [CredentialService],
})
export class CredentialModule {}
```

**Step 5: Update PortfolioModule to import CredentialModule**

Modify `apps/portfolio/src/modules/portfolio/portfolio.module.ts`:

```typescript
// Add import at top:
import { CredentialModule } from "../credential/credential.module";

// In @Module decorator, add to imports:
@Module({
  imports: [
    PrismaModule,
    CredentialModule,  // ADD THIS
    // ... other imports
  ],
  // ... rest of module
})
```

**Step 6: Commit**

```bash
git add apps/portfolio/src/modules/credential/
git add apps/portfolio/src/modules/portfolio/portfolio.module.ts
git commit -m "feat(portfolio): add credential management with encryption"
```

---

## Task 3: Create SyncService

**Files:**
- Create: `apps/portfolio/src/modules/sync/sync.service.ts`
- Create: `apps/portfolio/src/modules/sync/dto/sync.dto.ts`

**Step 1: Create sync DTOs**

Create `apps/portfolio/src/modules/sync/dto/sync.dto.ts`:

```typescript
export class SyncResultDto {
  portfolioId: string;
  status: "SUCCESS" | "PARTIAL" | "FAILED";
  syncedAt: Date;
  summary: {
    added: number;
    updated: number;
    closed: number;
    unchanged: number;
    errors: number;
  };
  errors?: Array<{
    symbol: string;
    message: string;
  }>;
  nextSyncAt?: Date;
}

export class SyncStatusDto {
  portfolioId: string;
  isConfigured: boolean;
  isActive: boolean;
  autoSync: boolean;
  syncInterval: number;
  lastSyncAt: Date | null;
  nextSyncAt: Date | null;
  broker: {
    name: string;
    type: string;
  } | null;
  lastError?: string;
}

export class UpdateSyncConfigDto {
  syncInterval?: number;
  autoSync?: boolean;
}
```

**Step 2: Create SyncService**

Create `apps/portfolio/src/modules/sync/sync.service.ts`:

```typescript
import { Injectable, NotFoundException, Logger } from "@nestjs/common";
import { PrismaService } from "@investment-ai/database";
import { CredentialService } from "../credential/credential.service";
import { BinanceConnector } from "@investment-ai/connectors";
import { BrokerType, AssetType } from "@investment-ai/shared";
import { SyncResultDto, SyncStatusDto, UpdateSyncConfigDto } from "./dto/sync.dto";

interface BrokerPosition {
  id: string;
  broker: string;
  assetType: string;
  symbol: string;
  quantity: number;
  avgCost: number;
  currency: string;
  metadata?: any;
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialService: CredentialService,
  ) {}

  /**
   * Trigger manual sync for a portfolio
   */
  async syncPortfolio(portfolioId: string, userId: string): Promise<SyncResultDto> {
    // Get portfolio with sync config
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        ownerId: userId,
      },
      include: {
        sync: {
          include: {
            credential: {
              include: { broker: true },
            },
          },
        },
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    if (!portfolio.sync) {
      throw new NotFoundException("Sync not configured for this portfolio");
    }

    if (!portfolio.sync.isActive) {
      return {
        portfolioId,
        status: "FAILED",
        syncedAt: new Date(),
        summary: { added: 0, updated: 0, closed: 0, unchanged: 0, errors: 0 },
        errors: [{ symbol: "", message: "Sync is disabled" }],
      };
    }

    const result: SyncResultDto = {
      portfolioId,
      status: "SUCCESS",
      syncedAt: new Date(),
      summary: { added: 0, updated: 0, closed: 0, unchanged: 0, errors: 0 },
    };

    try {
      // Get decrypted credentials
      const credentials = await this.credentialService.getDecryptedCredentials(
        portfolio.sync.credentialId,
        userId
      );

      // Fetch positions from broker
      const brokerPositions = await this.fetchBrokerPositions(
        portfolio.sync.credential.broker.name,
        credentials,
        portfolio.sync.credential.isTestnet
      );

      // Get existing positions for this portfolio
      const existingPositions = await this.prisma.position.findMany({
        where: {
          portfolioId,
          credentialId: portfolio.sync.credentialId,
          source: "BROKER_SYNC",
        },
      });

      // Sync: compare and update
      const syncResult = await this.performSync(
        portfolioId,
        portfolio.sync.credentialId,
        userId,
        brokerPositions,
        existingPositions
      );

      result.summary = syncResult.summary;
      result.errors = syncResult.errors;

      // Update lastSyncAt
      await this.prisma.portfolioSync.update({
        where: { id: portfolio.sync.id },
        data: { lastSyncAt: new Date() },
      });

      if (result.summary.errors > 0) {
        result.status = result.summary.added + result.summary.updated > 0 ? "PARTIAL" : "FAILED";
      }

      // Calculate next sync time if autoSync enabled
      if (portfolio.sync.autoSync) {
        result.nextSyncAt = new Date(Date.now() + portfolio.sync.syncInterval * 1000);
      }

      this.logger.log(`Sync completed for portfolio ${portfolioId}: ${JSON.stringify(result.summary)}`);

    } catch (error: any) {
      this.logger.error(`Sync failed for portfolio ${portfolioId}: ${error.message}`);
      result.status = "FAILED";
      result.errors = [{ symbol: "", message: error.message }];
    }

    return result;
  }

  /**
   * Get sync status for a portfolio
   */
  async getSyncStatus(portfolioId: string, userId: string): Promise<SyncStatusDto> {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        ownerId: userId,
      },
      include: {
        sync: {
          include: {
            credential: {
              include: { broker: true },
            },
          },
        },
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    if (!portfolio.sync) {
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

    let nextSyncAt: Date | null = null;
    if (portfolio.sync.autoSync && portfolio.sync.lastSyncAt) {
      nextSyncAt = new Date(portfolio.sync.lastSyncAt.getTime() + portfolio.sync.syncInterval * 1000);
    }

    return {
      portfolioId,
      isConfigured: true,
      isActive: portfolio.sync.isActive,
      autoSync: portfolio.sync.autoSync,
      syncInterval: portfolio.sync.syncInterval,
      lastSyncAt: portfolio.sync.lastSyncAt,
      nextSyncAt,
      broker: {
        name: portfolio.sync.credential.broker.name,
        type: portfolio.sync.credential.broker.name,
      },
    };
  }

  /**
   * Update sync configuration
   */
  async updateSyncConfig(
    portfolioId: string,
    userId: string,
    dto: UpdateSyncConfigDto
  ): Promise<SyncStatusDto> {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: {
        id: portfolioId,
        ownerId: userId,
      },
      include: {
        sync: {
          include: {
            credential: {
              include: { broker: true },
            },
          },
        },
      },
    });

    if (!portfolio) {
      throw new NotFoundException("Portfolio not found");
    }

    if (!portfolio.sync) {
      throw new NotFoundException("Sync not configured for this portfolio");
    }

    await this.prisma.portfolioSync.update({
      where: { id: portfolio.sync.id },
      data: {
        ...(dto.syncInterval !== undefined && { syncInterval: dto.syncInterval }),
        ...(dto.autoSync !== undefined && { autoSync: dto.autoSync }),
      },
    });

    return this.getSyncStatus(portfolioId, userId);
  }

  /**
   * Fetch positions from broker using appropriate connector
   */
  private async fetchBrokerPositions(
    brokerName: string,
    credentials: Record<string, string>,
    isTestnet: boolean
  ): Promise<BrokerPosition[]> {
    let connector: any;

    switch (brokerName) {
      case "BINANCE":
        connector = new BinanceConnector(isTestnet);
        break;
      // Future: OKX, Bitget, etc.
      default:
        throw new Error(`Unsupported broker: ${brokerName}`);
    }

    await connector.connect(credentials);
    const positions = await connector.getOpenPositions();
    await connector.disconnect();

    return positions;
  }

  /**
   * Perform the actual sync: compare broker positions with DB positions
   */
  private async performSync(
    portfolioId: string,
    credentialId: string,
    userId: string,
    brokerPositions: BrokerPosition[],
    existingPositions: any[]
  ): Promise<{
    summary: { added: number; updated: number; closed: number; unchanged: number; errors: number };
    errors: Array<{ symbol: string; message: string }>;
  }> {
    const summary = { added: 0, updated: 0, closed: 0, unchanged: 0, errors: 0 };
    const errors: Array<{ symbol: string; message: string }> = [];

    // Create map of existing positions for quick lookup
    const existingMap = new Map<string, any>();
    for (const pos of existingPositions) {
      const key = `${pos.symbol}_${pos.broker}`;
      existingMap.set(key, pos);
    }

    // Track which positions were seen in broker
    const seenKeys = new Set<string>();

    // Process broker positions
    for (const brokerPos of brokerPositions) {
      const key = `${brokerPos.symbol}_${brokerPos.broker}`;
      seenKeys.add(key);

      const existing = existingMap.get(key);

      try {
        if (!existing) {
          // New position - create it
          await this.prisma.position.create({
            data: {
              userId,
              portfolioId,
              credentialId,
              symbol: brokerPos.symbol,
              assetType: brokerPos.assetType as AssetType,
              quantity: brokerPos.quantity,
              avgCost: brokerPos.avgCost,
              currency: brokerPos.currency,
              broker: brokerPos.broker as BrokerType,
              source: "BROKER_SYNC",
              lastSyncedAt: new Date(),
              metadata: brokerPos.metadata,
            },
          });
          summary.added++;
        } else {
          // Existing position - check if update needed
          const needsUpdate =
            Math.abs(existing.quantity - brokerPos.quantity) > 0.000001 ||
            Math.abs(existing.avgCost - brokerPos.avgCost) > 0.000001;

          if (needsUpdate) {
            await this.prisma.position.update({
              where: { id: existing.id },
              data: {
                quantity: brokerPos.quantity,
                avgCost: brokerPos.avgCost,
                lastSyncedAt: new Date(),
                metadata: brokerPos.metadata,
              },
            });
            summary.updated++;
          } else {
            summary.unchanged++;
          }
        }
      } catch (error: any) {
        this.logger.error(`Error syncing position ${key}: ${error.message}`);
        errors.push({ symbol: brokerPos.symbol, message: error.message });
        summary.errors++;
      }
    }

    // Close positions that no longer exist at broker
    for (const [key, pos] of existingMap) {
      if (!seenKeys.has(key) && pos.quantity !== 0) {
        try {
          await this.prisma.position.update({
            where: { id: pos.id },
            data: {
              quantity: 0, // Mark as closed
              lastSyncedAt: new Date(),
              metadata: {
                ...pos.metadata,
                closedAt: new Date().toISOString(),
                closeReason: "BROKER_NO_LONGER_HOLDS",
              },
            },
          });
          summary.closed++;
        } catch (error: any) {
          this.logger.error(`Error closing position ${key}: ${error.message}`);
          errors.push({ symbol: pos.symbol, message: error.message });
          summary.errors++;
        }
      }
    }

    return { summary, errors };
  }
}
```

**Step 3: Commit**

```bash
git add apps/portfolio/src/modules/sync/
git commit -m "feat(portfolio): add sync service for broker position sync"
```

---

## Task 4: Create SyncController and Module

**Files:**
- Create: `apps/portfolio/src/modules/sync/sync.controller.ts`
- Create: `apps/portfolio/src/modules/sync/sync.module.ts`
- Modify: `apps/portfolio/src/modules/portfolio/portfolio.module.ts`

**Step 1: Create SyncController**

Create `apps/portfolio/src/modules/sync/sync.controller.ts`:

```typescript
import { Controller, Post, Get, Put, Param, Body, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { SyncService } from "./sync.service";
import { SyncResultDto, SyncStatusDto, UpdateSyncConfigDto } from "./dto/sync.dto";

@Controller("api/v1/portfolios/:id/sync")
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
```

**Step 2: Create SyncModule**

Create `apps/portfolio/src/modules/sync/sync.module.ts`:

```typescript
import { Module } from "@nestjs/common";
import { SyncController } from "./sync.controller";
import { SyncService } from "./sync.service";
import { PrismaModule } from "@investment-ai/database";
import { CredentialModule } from "../credential/credential.module";

@Module({
  imports: [PrismaModule, CredentialModule],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
```

**Step 3: Update PortfolioModule to import SyncModule**

Modify `apps/portfolio/src/modules/portfolio/portfolio.module.ts`, add to imports:

```typescript
import { SyncModule } from "../sync/sync.module";

@Module({
  imports: [
    PrismaModule,
    CredentialModule,
    SyncModule,  // ADD THIS
  ],
  // ... rest
})
```

**Step 4: Commit**

```bash
git add apps/portfolio/src/modules/sync/
git add apps/portfolio/src/modules/portfolio/portfolio.module.ts
git commit -m "feat(portfolio): add sync controller and module"
```

---

## Task 5: Seed BrokerProvider Data

**Files:**
- Modify: `packages/database/src/seed.ts`

**Step 1: Add broker provider seeding**

Add to `packages/database/src/seed.ts` (after existing seed logic):

```typescript
// Seed broker providers
const brokerProviders = [
  {
    name: "BINANCE",
    type: "crypto",
    baseUrl: "https://api.binance.com",
    authType: "api_key",
    rateLimitRpm: 1200,
    supportedFeatures: { spot: true, futures: true, options: false },
    isActive: true,
  },
  {
    name: "OKX",
    type: "crypto",
    baseUrl: "https://www.okx.com",
    authType: "api_key",
    rateLimitRpm: 600,
    supportedFeatures: { spot: true, futures: true, options: true },
    isActive: true,
  },
  {
    name: "BITGET",
    type: "crypto",
    baseUrl: "https://api.bitget.com",
    authType: "api_key",
    rateLimitRpm: 600,
    supportedFeatures: { spot: true, futures: true, options: false },
    isActive: true,
  },
  {
    name: "IBKR",
    type: "traditional",
    baseUrl: "https://api.ibkr.com",
    authType: "api_key",
    rateLimitRpm: 100,
    supportedFeatures: { spot: true, futures: true, options: true },
    isActive: true,
  },
  {
    name: "FUTU",
    type: "traditional",
    baseUrl: "https://openapi.futunn.com",
    authType: "certificate",
    rateLimitRpm: 300,
    supportedFeatures: { spot: true, futures: false, options: false },
    isActive: true,
  },
];

for (const broker of brokerProviders) {
  await prisma.brokerProvider.upsert({
    where: { name: broker.name },
    update: broker,
    create: broker,
  });
}

console.log("Seeded broker providers");
```

**Step 2: Run seed**

```bash
cd /Volumes/Dev/workspace/investment-ai-agent/packages/database
bun run seed
```

**Step 3: Commit**

```bash
git add packages/database/src/seed.ts
git commit -m "feat(database): add broker provider seeding"
```

---

## Task 6: Add Auth Guard and Current User Decorator

**Files:**
- Create: `apps/portfolio/src/modules/auth/jwt-auth.guard.ts`
- Create: `apps/portfolio/src/modules/auth/current-user.decorator.ts`
- Create: `apps/portfolio/src/modules/auth/auth.module.ts`
- Create: `apps/portfolio/src/modules/auth/jwt.strategy.ts`

**Step 1: Create JWT Strategy**

Create `apps/portfolio/src/modules/auth/jwt.strategy.ts`:

```typescript
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { PrismaService } from "@investment-ai/database";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKeyProvider: (request, rawJwtToken, done) => {
        const secret = process.env.JWT_SECRET || "dev-secret-key";
        done(null, secret);
      },
    });
  }

  async validate(payload: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    return { userId: user.id, email: user.email };
  }
}
```

**Step 2: Create JWT Auth Guard**

Create `apps/portfolio/src/modules/auth/jwt-auth.guard.ts`:

```typescript
import { Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";

@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {}
```

**Step 3: Create Current User Decorator**

Create `apps/portfolio/src/modules/auth/current-user.decorator.ts`:

```typescript
import { createParamDecorator, ExecutionContext } from "@nestjs/common";

export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  }
);
```

**Step 4: Create Auth Module**

Create `apps/portfolio/src/modules/auth/auth.module.ts`:

```typescript
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { JwtStrategy } from "./jwt.strategy";

@Module({
  imports: [
    PassportModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || "dev-secret-key",
      signOptions: { expiresIn: "7d" },
    }),
  ],
  providers: [JwtStrategy],
  exports: [JwtModule, PassportModule],
})
export class AuthModule {}
```

**Step 5: Update PortfolioModule to import AuthModule**

Modify `apps/portfolio/src/modules/portfolio/portfolio.module.ts`:

```typescript
import { AuthModule } from "../auth/auth.module";

@Module({
  imports: [
    PrismaModule,
    AuthModule,      // ADD THIS
    CredentialModule,
    SyncModule,
  ],
  // ... rest
})
```

**Step 6: Install dependencies**

```bash
cd /Volumes/Dev/workspace/investment-ai-agent/apps/portfolio
bun add @nestjs/jwt @nestjs/passport passport passport-jwt
bun add -D @types/passport-jwt
```

**Step 7: Commit**

```bash
git add apps/portfolio/src/modules/auth/
git add apps/portfolio/src/modules/portfolio/portfolio.module.ts
git add apps/portfolio/package.json
git commit -m "feat(portfolio): add JWT authentication"
```

---

## Task 7: Build and Test

**Step 1: Build connectors**

```bash
cd /Volumes/Dev/workspace/investment-ai-agent/packages/connectors
bun run build
```

**Step 2: Build database package**

```bash
cd /Volumes/Dev/workspace/investment-ai-agent/packages/database
bun run build
```

**Step 3: Build portfolio service**

```bash
cd /Volumes/Dev/workspace/investment-ai-agent/apps/portfolio
bun run build
```

**Step 4: Fix any build errors**

Check for TypeScript errors, missing imports, etc.

**Step 5: Test the API manually**

Start the portfolio service:
```bash
cd /Volumes/Dev/workspace/investment-ai-agent/apps/portfolio
DATABASE_URL=postgresql://investment_user:investment_password@localhost:15432/investment_ai \
JWT_SECRET=dev-secret-key-change-in-production-please \
CREDENTIAL_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef \
bun run start:dev
```

Test with curl (get valid JWT from auth-service first):
```bash
# 1. Create credential
curl -X POST http://localhost:3008/api/v1/credentials \
  -H "Authorization: Bearer YOUR_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "broker": "BINANCE",
    "apiKey": "your-api-key",
    "apiSecret": "your-api-secret",
    "isTestnet": true
  }'

# 2. Create portfolio with sync (you'll need to extend createPortfolio)
# For now, sync can be linked to existing portfolio via DB

# 3. Trigger sync
curl -X POST http://localhost:3008/api/v1/portfolios/PORTFOLIO_ID/sync \
  -H "Authorization: Bearer YOUR_JWT"
```

**Step 6: Commit any fixes**

```bash
git add -A
git commit -m "fix: resolve build errors and add testing notes"
```

---

## Task 8: Documentation

**Files:**
- Modify: `docs/plans/2025-01-14-binance-broker-sync.md` (this file)

**Step 1: Add API documentation section**

Add to this plan after Task 8:

```markdown
## API Documentation

### POST /api/v1/credentials
Store broker credentials (encrypted).

**Request:**
```json
{
  "broker": "BINANCE",
  "apiKey": "your-api-key",
  "apiSecret": "your-api-secret",
  "isTestnet": false
}
```

**Response:**
```json
{
  "id": "uuid",
  "broker": "BINANCE",
  "isActive": true,
  "isTestnet": false,
  "maskedKey": "••••••••••••••••",
  "createdAt": "2025-01-14T00:00:00Z"
}
```

### POST /api/v1/portfolios/:id/sync
Trigger manual sync.

**Response:**
```json
{
  "portfolioId": "uuid",
  "status": "SUCCESS",
  "syncedAt": "2025-01-14T00:00:00Z",
  "summary": {
    "added": 5,
    "updated": 2,
    "closed": 1,
    "unchanged": 3,
    "errors": 0
  },
  "nextSyncAt": "2025-01-14T01:00:00Z"
}
```

### GET /api/v1/portfolios/:id/sync/status
Get sync configuration and status.

**Response:**
```json
{
  "portfolioId": "uuid",
  "isConfigured": true,
  "isActive": true,
  "autoSync": true,
  "syncInterval": 3600,
  "lastSyncAt": "2025-01-14T00:00:00Z",
  "nextSyncAt": "2025-01-14T01:00:00Z",
  "broker": {
    "name": "BINANCE",
    "type": "BINANCE"
  }
}
```

### PUT /api/v1/portfolios/:id/sync/config
Update sync settings.

**Request:**
```json
{
  "syncInterval": 1800,
  "autoSync": false
}
```
```

**Step 2: Final commit**

```bash
git add docs/plans/2025-01-14-binance-broker-sync.md
git commit -m "docs: add Binance broker sync API documentation"
```

---

## API Documentation

### POST /api/v1/credentials
Store broker credentials (encrypted).

**Request:**
```json
{
  "broker": "BINANCE",
  "apiKey": "your-api-key",
  "apiSecret": "your-api-secret",
  "isTestnet": false
}
```

**Response:**
```json
{
  "id": "uuid",
  "broker": "BINANCE",
  "isActive": true,
  "isTestnet": false,
  "maskedKey": "••••••••••••••••",
  "createdAt": "2025-01-14T00:00:00Z"
}
```

### POST /api/v1/portfolios/:id/sync
Trigger manual sync.

**Response:**
```json
{
  "portfolioId": "uuid",
  "status": "SUCCESS",
  "syncedAt": "2025-01-14T00:00:00Z",
  "summary": {
    "added": 5,
    "updated": 2,
    "closed": 1,
    "unchanged": 3,
    "errors": 0
  },
  "nextSyncAt": "2025-01-14T01:00:00Z"
}
```

### GET /api/v1/portfolios/:id/sync/status
Get sync configuration and status.

**Response:**
```json
{
  "portfolioId": "uuid",
  "isConfigured": true,
  "isActive": true,
  "autoSync": true,
  "syncInterval": 3600,
  "lastSyncAt": "2025-01-14T00:00:00Z",
  "nextSyncAt": "2025-01-14T01:00:00Z",
  "broker": {
    "name": "BINANCE",
    "type": "BINANCE"
  }
}
```

### PUT /api/v1/portfolios/:id/sync/config
Update sync settings.

**Request:**
```json
{
  "syncInterval": 1800,
  "autoSync": false
}
```

### GET /api/v1/credentials
List user's stored credentials (masked).

**Response:**
```json
[
  {
    "id": "uuid",
    "broker": "BINANCE",
    "isActive": true,
    "isTestnet": false,
    "maskedKey": "••••••••••••••••",
    "createdAt": "2025-01-14T00:00:00Z"
  }
]
```

### DELETE /api/v1/credentials/:id
Remove credentials and disable associated syncs.

---

## Summary

After completing all tasks, you will have:

1. ✅ BinanceConnector that fetches spot + futures positions
2. ✅ CredentialService with encryption/decryption
3. ✅ SyncService that compares and updates positions
4. ✅ SyncController with REST endpoints
5. ✅ Auth guards to protect endpoints
6. ✅ Seeded broker provider data

**Next phases:**
- Add OKX connector implementation
- Add Bitget connector implementation
- Add background job scheduler for auto-sync
- Frontend integration

**Total estimated time:** 2-3 hours for all tasks

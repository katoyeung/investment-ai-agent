# Futu Broker Integration Plan

**Date**: January 27, 2026
**Status**: 📋 Planning Phase
**Priority**: High - Multi-market support (HK, US, A-share)

---

## Executive Summary

This document outlines the plan to integrate **Futu Broker** (Futu OpenAPI) into the Investment AI Agent platform. Futu provides access to Hong Kong, US, A-share (China), Singapore, and Japanese markets through a unified API.

**Key Benefits:**
- ✅ Access to 5 major markets through single broker
- ✅ Support for stocks, ETFs, options, and futures
- ✅ Low latency (0.0014s order execution)
- ✅ Paper trading environment for testing
- ✅ Official JavaScript SDK available

---

## Architecture Overview

### Current Broker Integration Pattern

```
┌─────────────────────────────────────────────────────────────┐
│                    Broker Sync Service                       │
│  (apps/portfolio/src/modules/broker-sync/)                   │
└─────────────────────────────────────────────────────────────┘
                            │
                            ├──────────────┬──────────────┬──────────────┐
                            ▼              ▼              ▼              ▼
                      ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐
                      │ Binance  │  │   IBKR   │  │   Futu   │  │  Future  │
                      │ Adapter  │  │ Adapter  │  │ Adapter  │  │ Brokers  │
                      └──────────┘  └──────────┘  └──────────┘  └──────────┘
                            │              │              │
                            ▼              ▼              ▼
                      ┌────────────────────────────────────────┐
                      │         Database (Prisma)              │
                      │  - BrokerCredential (encrypted)        │
                      │  - Position (synced positions)         │
                      └────────────────────────────────────────┘
```

### Futu-Specific Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Futu Adapter                             │
│  (apps/portfolio/src/modules/broker-sync/adapters/)        │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
                      ┌────────────────────────────────────────┐
                      │         OpenD Gateway                  │
                      │  (Local: localhost:11111)             │
                      │  (Cloud: api.futunn.com)              │
                      └────────────────────────────────────────┘
                            │
                            ▼
                      ┌────────────────────────────────────────┐
                      │      Futu API Server                   │
                      │  - Market Data                         │
                      │  - Order Management                    │
                      │  - Position Queries                    │
                      │  - Account Information                 │
                      └────────────────────────────────────────┘
```

---

## Futu API Key Concepts

### 1. OpenD Gateway

**OpenD** is the gateway client that connects to Futu's trading servers. There are two ways to connect:

#### Option A: Cloud OpenD (Recommended - Default)

```
┌─────────────────────────────────────────────────────────────┐
│              Investment AI Agent (Our App)                   │
│                                                              │
│  User enters credentials → Connects to api.futunn.com       │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
                      ┌────────────────────────────────────────┐
                      │      Futu Cloud OpenD Gateway          │
                      │      (api.futunn.com:3333)             │
                      └────────────────────────────────────────┘
                            │
                            ▼
                      ┌────────────────────────────────────────┐
                      │      Futu Trading Servers              │
                      └────────────────────────────────────────┘
```

**User Experience:**
1. User enters Futu credentials in our UI (Niuniu ID, passwords)
2. Our app directly authenticates with Futu's cloud gateway
3. Positions are fetched automatically on schedule

**Pros:**
- ✅ **Zero installation** - No separate software needed
- ✅ **Cloud-native** - Works on any server/VPS/Docker container
- ✅ **Simple UX** - Like other brokers (Binance, IBKR)
- ✅ **Automated sync** - Runs 24/7 without user's machine
- ✅ **Production-ready** - Scales horizontally

**Cons:**
- Slightly higher latency (~50-100ms vs ~10ms local)
- Depends on Futu's cloud gateway availability

**Recommended for:** Production use, most users, cloud deployment

---

#### Option B: Local OpenD (Advanced)

```
┌─────────────────────────────────────────────────────────────┐
│              User's Machine                                  │
│                                                              │
│  1. Download OpenD from Futu website                        │
│  2. Install and run OpenD                                   │
│  3. Login with Futu account in OpenD                        │
│  4. OpenD listens on localhost:11111                        │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼ localhost:11111
┌─────────────────────────────────────────────────────────────┐
│              Investment AI Agent (Our App)                   │
│                                                              │
│  Connects to localhost:11111 to fetch positions             │
└─────────────────────────────────────────────────────────────┘
```

**User Experience:**
1. User downloads OpenD from https://openapi.futunn.com/
2. Installs and runs OpenD on their machine
3. Logs into OpenD with their Futu account (Niuniu ID)
4. OpenD starts listening on `localhost:11111`
5. Our app connects to `localhost:11111` to fetch data

**Pros:**
- Lowest latency (~10ms)
- User controls OpenD startup/shutdown
- No dependency on cloud gateway

**Cons:**
- ❌ **High friction** - Requires separate software installation
- ❌ **Not cloud-friendly** - Won't work on VPS/servers
- ❌ **Complex setup** - Technical knowledge required
- ❌ **Manual operation** - OpenD must be running 24/7 for sync
- ❌ **Maintenance** - User must update OpenD manually

**Recommended for:** Advanced users, local development, ultra-low-latency trading

---

#### Implementation Strategy: Support Both

**UI Configuration:**

```typescript
// User chooses connection mode
{
  "useCloudOpenD": true  // Default: true (cloud mode)
}

// Cloud Mode (Default)
{
  "useCloudOpenD": true,
  "userName": "12345678",
  "password": "***",
  "tradePwd": "***",
  "tradePwdEnc": "***"
}

// Local Mode (Advanced)
{
  "useCloudOpenD": false,
  "opendHost": "127.0.0.1",  // Default: localhost
  "opendPort": 11111,
  // No credentials needed - OpenD handles auth
}
```

**Implementation:**

```typescript
async connect(credentials: FutuCredentials): Promise<void> {
  if (credentials.useCloudOpenD) {
    // Cloud Mode: Authenticate with credentials
    this.api = new OpenApi({
      host: 'api.futunn.com',
      port: 3333,  // Cloud OpenD port
    });

    await this.api.login(
      credentials.userName,
      credentials.password
    );

    await this.api.unlockTrade(
      credentials.tradePwd,
      credentials.tradePwdEnc
    );

  } else {
    // Local Mode: Connect to local OpenD
    this.api = new OpenApi({
      host: credentials.opendHost || '127.0.0.1',
      port: credentials.opendPort || 11111,
    });

    // No auth needed - OpenD already logged in
    // Just test connection
    await this.api.getGlobalState();
  }

  this.isConnected = true;
}
```

**Recommendation: Implement Cloud Mode First (MVP), Add Local Mode Later**

Phase 1 (MVP): Cloud OpenD only - simpler UX, production-ready
Phase 2: Add Local OpenD support - for advanced users and local development

### 2. Account Types

Futu uses **two separate accounts**:

1. **Platform Account (Niuniu ID)**:
   - For login and market data
   - Required: `loginHost`, `loginPort`, `userName` (Niuniu ID), `password`

2. **Comprehensive Account (Trading Account)**:
   - For placing orders and positions
   - Required: `tradeHost`, `tradePort`, `tradePwd`, `tradePwdEnc` (encrypted)

**Important**: Both accounts must be authenticated separately.

### 3. Supported Markets

| Market | Code | Instruments | Currency |
|--------|------|-------------|----------|
| Hong Kong | HK | Stocks, ETFs, Warrants, Options | HKD |
| United States | US | Stocks, ETFs, Options | USD |
| China A-Share | SH/SZ | Stocks, ETFs | CNY |
| Singapore | SG | Stocks, ETFs | SGD |
| Japan | JP | Stocks, ETFs | JPY |

### 4. Position Data Structure

Futu returns positions with these fields:
- `position_id`: Unique position identifier
- `symbol`: Instrument symbol (e.g., "AAPL", "00700.HK")
- `qty`: Quantity (can be negative for short positions)
- `can_buy_qty`: Available quantity to sell
- `cost_price`: Average cost price
- `cost_price_valid`: Boolean indicating if cost is valid
- `market_value`: Current market value
- `currency`: Position currency
- `nominal_price`: Current price

---

## Implementation Plan

### Phase 1: Database Schema Updates

**File**: `packages/database/prisma/schema.prisma`

Add Futu to the `BrokerProvider` enum/table:

```prisma
model BrokerProvider {
  id         String   @id @default(uuid())
  name       String   @unique // binance, ibkr, futu
  type       String // crypto, traditional
  authType   String // api_key, oauth, custom

  // Add Futu-specific fields
  configSchema Json? // {
                    //   loginHost: string,
                    //   loginPort: number,
                    //   tradeHost: string,
                    //   tradePort: number,
                    //   useCloudOpenD: boolean
                    // }
}

model BrokerCredential {
  id                 String   @id @default(uuid())
  userId             String
  brokerId           String   // Reference to BrokerProvider

  // Futu-specific credentials
  userName           String?  // Niuniu ID (Platform Account)
  passwordEncrypted  String?  // Platform Account password
  tradePwdEncrypted  String?  // Trading Account password
  tradePwdEnc        String?  // Encrypted trade password

  // OpenD configuration
  additionalConfig   Json?    // {
                               //   loginHost: string,
                               //   loginPort: number,
                               //   tradeHost: string,
                               //   tradePort: number,
                               //   useCloudOpenD: boolean,
                               //   lang: 'en' | 'zh_CN'
                               // }
  isTestnet          Boolean  @default(false) // Paper trading
}
```

**Migration Required**:
```bash
cd packages/database
bunx prisma migrate dev --name add_futu_broker
```

### Phase 2: Futu Connector Implementation

**File**: `packages/connectors/src/futu-connector.ts`

Create a TypeScript wrapper for Futu API:

```typescript
import { OpenApi } from 'futu-api-open'; // Hypothetical JS SDK
import { Injectable, Logger } from '@nestjs/common';

export interface FutuCredentials {
  userName: string;          // Niuniu ID
  password: string;          // Platform Account password
  tradePwd: string;          // Trading Account password
  tradePwdEnc: string;       // Encrypted trade password
  loginHost?: string;        // Default: 127.0.0.1
  loginPort?: number;        // Default: 11111
  tradeHost?: string;        // Default: 127.0.0.1
  tradePort?: number;        // Default: 11111
  useCloudOpenD?: boolean;   // Use cloud gateway
  lang?: 'en' | 'zh_CN';     // Language
}

export interface FutuPosition {
  positionId: string;
  symbol: string;
  qty: number;
  canBuyQty: number;
  costPrice: number;
  costPriceValid: boolean;
  marketValue: number;
  currency: string;
  nominalPrice: number;
}

@Injectable()
export class FutuConnector {
  private readonly logger = new Logger(FutuConnector.name);
  private api?: any;
  private isConnected = false;

  async connect(credentials: FutuCredentials): Promise<void> {
    try {
      // Initialize OpenD connection
      this.api = new OpenApi({
        host: credentials.useCloudOpenD ? undefined : credentials.loginHost,
        port: credentials.loginPort || 11111,
        lang: credentials.lang || 'en',
      });

      // Login with Platform Account
      await this.api.login(
        credentials.userName,
        credentials.password,
      );

      // Unlock Trading Account
      await this.api.unlockTrade(
        credentials.tradePwd,
        credentials.tradePwdEnc,
      );

      this.isConnected = true;
      this.logger.log('✅ Connected to Futu OpenAPI');
    } catch (error) {
      this.logger.error('Failed to connect to Futu', error);
      throw error;
    }
  }

  async getOpenPositions(): Promise<FutuPosition[]> {
    if (!this.isConnected) {
      throw new Error('Not connected to Futu');
    }

    try {
      // Get positions for all markets
      const response = await this.api.acpositionQuery();

      return response.positionList || [];
    } catch (error) {
      this.logger.error('Failed to fetch positions', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.api) {
      await this.api.close();
      this.isConnected = false;
      this.logger.log('Disconnected from Futu');
    }
  }

  // Helper method to map Futu symbols to standard format
  normalizeSymbol(futuSymbol: string): string {
    // Convert "00700.HK" to "HK:0700" or "0700.HK"
    // Convert "AAPL" to "US:AAPL" or "AAPL"
    const parts = futuSymbol.split('.');
    if (parts.length === 2) {
      const [symbol, market] = parts;
      return `${market}:${symbol}`;
    }
    return futuSymbol;
  }

  // Helper to determine asset type from symbol
  getAssetType(symbol: string): 'STOCK' | 'ETF' | 'OPTION' | 'FUTURE' {
    if (symbol.includes(' ')) return 'OPTION'; // Options have spaces in strike
    if (symbol.endsWith('.HK')) return 'STOCK';
    // Add more logic as needed
    return 'STOCK';
  }
}
```

**Note**: The actual JavaScript SDK API may differ. We'll need to reference the official documentation during implementation.

### Phase 3: Futu Adapter Implementation

**File**: `apps/portfolio/src/modules/broker-sync/adapters/futu.adapter.ts`

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { BrokerAdapter, BrokerPosition } from '../interfaces/broker-adapter.interface';
import { FutuConnector, FutuPosition } from '@investment-ai/connectors';

@Injectable()
export class FutuAdapter implements BrokerAdapter {
  readonly name = 'futu';
  private readonly logger = new Logger(FutuAdapter.name);
  private connector?: FutuConnector;

  validateConfig(credentials: any): boolean {
    // Required fields for Futu
    return !!(
      credentials?.userNameEncrypted &&
      credentials?.passwordEncrypted &&
      credentials?.tradePwdEncrypted &&
      credentials?.tradePwdEnc
    );
  }

  async fetchPositions(credentials: any): Promise<BrokerPosition[]> {
    try {
      this.logger.log('🔍 Fetching positions from Futu...');

      // Decrypt credentials
      const decryptedCreds = {
        userName: this.decrypt(credentials.userNameEncrypted),
        password: this.decrypt(credentials.passwordEncrypted),
        tradePwd: this.decrypt(credentials.tradePwdEncrypted),
        tradePwdEnc: credentials.tradePwdEnc,
        ...credentials.additionalConfig,
      };

      // Connect to Futu
      this.connector = new FutuConnector();
      await this.connector.connect(decryptedCreds);

      // Fetch positions
      const futuPositions = await this.connector.getOpenPositions();

      this.logger.log(`✅ Found ${futuPositions.length} positions`);

      // Map to standard format
      return futuPositions.map(pos => this.mapToStandardFormat(pos));
    } catch (error) {
      this.logger.error('Failed to fetch positions from Futu', error);
      throw error;
    } finally {
      await this.connector?.disconnect();
    }
  }

  mapToStandardFormat(position: FutuPosition): BrokerPosition {
    return {
      symbol: this.connector!.normalizeSymbol(position.symbol),
      quantity: Math.abs(position.qty), // Store as positive
      avgCost: position.costPriceValid ? position.costPrice : 0,
      currentPrice: position.nominalPrice,
      currency: position.currency,
      assetType: this.connector!.getAssetType(position.symbol),
    };
  }

  private decrypt(encrypted: string): string {
    // Use the same decryption logic as Binance/IBKR adapters
    // Implementation depends on your encryption scheme
    return encrypted; // Placeholder
  }
}
```

### Phase 4: Update Broker Sync Service

**File**: `apps/portfolio/src/modules/broker-sync/broker-sync.service.ts`

Add Futu to the adapter registry:

```typescript
import { FutuAdapter } from './adapters/futu.adapter';

@Injectable()
export class BrokerSyncService {
  private adapters = new Map<string, BrokerAdapter>();

  constructor(
    private binanceAdapter: BinanceAdapter,
    private ibkrAdapter: IbkrAdapter,
    private futuAdapter: FutuAdapter, // Add Futu
  ) {
    // Register adapters
    this.adapters.set('binance', binanceAdapter);
    this.adapters.set('ibkr', ibkrAdapter);
    this.adapters.set('futu', futuAdapter); // Add Futu
  }
}
```

### Phase 5: UI Updates

**File**: `apps/dashboard/src/components/AddBrokerModal.tsx`

Add Futu form fields:

```typescript
const brokerConfigFields = {
  futu: [
    { name: 'userName', label: 'Niuniu ID', type: 'text', required: true },
    { name: 'password', label: 'Platform Password', type: 'password', required: true },
    { name: 'tradePwd', label: 'Trade Password', type: 'password', required: true },
    { name: 'tradePwdEnc', label: 'Trade Password Encryption', type: 'text', required: true, hint: 'Generated from Futu app' },
    { name: 'useCloudOpenD', label: 'Use Cloud Gateway', type: 'checkbox', default: true },
  ],
};
```

---

## Step-by-Step Implementation Roadmap

### Week 1: Foundation

**Day 1-2: Database Schema & Migration**
- [ ] Add Futu to BrokerProvider enum
- [ ] Add Futu-specific fields to BrokerCredential model
- [ ] Create and run migration
- [ ] Seed Futu broker provider

**Day 3-4: Futu Connector**
- [ ] Install Futu JavaScript/TypeScript SDK
- [ ] Implement `FutuConnector` class in `packages/connectors/`
- [ ] Add connection logic (Platform Account + Trading Account)
- [ ] Implement position query
- [ ] Add unit tests for connector

**Day 5: Futu Adapter**
- [ ] Create `FutuAdapter` class
- [ ] Implement `validateConfig()`
- [ ] Implement `fetchPositions()`
- [ ] Implement `mapToStandardFormat()`
- [ ] Add encryption/decryption for credentials

### Week 2: Integration & Testing

**Day 1-2: Service Integration**
- [ ] Register FutuAdapter in BrokerSyncService
- [ ] Test position sync flow end-to-end
- [ ] Add error handling and logging
- [ ] Test with paper trading account

**Day 3-4: UI Implementation**
- [ ] Add Futu to broker selection dropdown
- [ ] Create Futu credential form
- [ ] Add broker connection test button
- [ ] Implement manual sync trigger

**Day 5: Testing & Documentation**
- [ ] Test with real Futu account (optional)
- [ ] Test position sync for multiple markets (HK, US, CN)
- [ ] Write integration documentation
- [ ] Create user guide for setting up Futu

---

## Testing Strategy

### Unit Tests

```typescript
// futu.adapter.spec.ts
describe('FutuAdapter', () => {
  it('should validate config with required fields', () => {
    const adapter = new FutuAdapter();
    expect(adapter.validateConfig({
      userNameEncrypted: 'xxx',
      passwordEncrypted: 'xxx',
      tradePwdEncrypted: 'xxx',
      tradePwdEnc: 'xxx',
    })).toBe(true);
  });

  it('should map Futu position to standard format', () => {
    const adapter = new FutuAdapter();
    const futuPosition = {
      symbol: '00700.HK',
      qty: 100,
      costPrice: 350.5,
      currency: 'HKD',
      nominalPrice: 380.2,
    };
    const mapped = adapter.mapToStandardFormat(futuPosition);
    expect(mapped.symbol).toBe('HK:0700');
    expect(mapped.quantity).toBe(100);
  });
});
```

### Integration Tests

```bash
# Test with paper trading account
curl -X POST http://localhost:3007/api/brokers/futu/sync \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json"

# Expected response:
{
  "success": true,
  "positionsSynced": 5,
  "markets": ["HK", "US", "CN"],
  "errors": []
}
```

### Manual Testing Checklist

- [ ] Connect to Futu with paper trading account
- [ ] Fetch positions from Hong Kong market
- [ ] Fetch positions from US market
- [ ] Fetch positions from A-share market
- [ ] Verify cost price accuracy
- [ ] Verify currency handling (HKD, USD, CNY)
- [ ] Test error handling (invalid credentials)
- [ ] Test position sync with zero positions
- [ ] Test position sync with multiple portfolios

---

## Known Challenges & Solutions

### Challenge 1: Dual Account Authentication

**Problem**: Futu requires separate authentication for Platform Account and Trading Account.

**Solution**:
- Store both sets of credentials in `BrokerCredential` table
- Authenticate sequentially: Platform Account first, then Trading Account
- Handle errors at each step with clear error messages

### Challenge 2: Symbol Format Differences

**Problem**: Futu uses different symbol formats (e.g., "00700.HK" vs "HK:0700").

**Solution**:
- Implement `normalizeSymbol()` in FutuConnector
- Create mapping table for common symbols
- Store original Futu symbol in database for reference

### Challenge 3: Market-Specific Logic

**Problem**: Different markets have different trading rules, lot sizes, currencies.

**Solution**:
- Store market code in position record
- Implement market-specific validation in connector
- Add market metadata to Instrument model

### Challenge 4: SDK Availability

**Problem**: Official JavaScript SDK may be limited compared to Python SDK.

**Solutions** (in order of preference):
1. Use official JavaScript SDK (if available and maintained)
2. Create TypeScript wrapper around Futu's REST API
3. Use Node.js child process to call Python SDK
4. Implement custom WebSocket connector to OpenD

### Challenge 5: Trade Password Encryption

**Problem**: Futu requires encrypted trade password (`tradePwdEnc`).

**Solution**:
- Document how users can obtain encrypted password from Futu desktop app
- Alternatively, implement RSA encryption in the adapter
- Store both raw and encrypted versions securely

---

## Security Considerations

### Credential Storage

- ✅ All credentials encrypted at rest in database
- ✅ Never log credentials or API keys
- ✅ Use environment variables for encryption keys
- ✅ Implement credential rotation mechanism

### Network Security

- ✅ Use TLS for all API communications
- ✅ Support both local and cloud OpenD
- ✅ Implement timeout and retry logic
- ✅ Validate SSL certificates

### Access Control

- ✅ Validate user ownership of broker credentials
- ✅ Audit all position sync operations
- ✅ Implement rate limiting per user
- ✅ Log all authentication failures

---

## Future Enhancements

### Phase 2: Order Placement (Post-MVP)

- [ ] Implement `placeOrder()` method in FutuAdapter
- [ ] Add order validation
- [ ] Support order types: Market, Limit, Stop, Stop-Limit
- [ ] Handle partial fills and order status updates

### Phase 3: Real-Time Data (Post-MVP)

- [ ] Subscribe to real-time quotes via OpenD
- [ ] Stream position updates via WebSocket
- [ ] Implement order status streaming
- [ ] Add market depth (L2) data support

### Phase 4: Advanced Features

- [ ] Options trading support
- [ ] Futures trading support
- [ ] Margin account information
- [ ] Buying power calculation
- [ ] Order history retrieval
- [ ] Trade execution reports

---

## Success Criteria

The Futu integration will be considered successful when:

- ✅ User can add Futu broker credentials via UI
- ✅ System successfully authenticates with Futu OpenAPI
- ✅ Positions are synced from at least 3 markets (HK, US, CN)
- ✅ Synced positions display correct cost prices and quantities
- ✅ Position sync completes within 10 seconds
- ✅ Errors are handled gracefully with clear messages
- ✅ Integration works with paper trading accounts
- ✅ Documentation is complete and user-friendly

---

## Dependencies

### External Packages

```json
{
  "dependencies": {
    "futu-api-open": "^1.0.0", // Hypothetical JS SDK
    "crypto-js": "^4.2.0"      // For password encryption
  }
}
```

### System Dependencies

- Node.js >= 18
- OpenD client (if using local gateway)
- Futu paper trading or real trading account
- Valid Platform Account (Niuniu ID)
- Valid Comprehensive Trading Account

---

## References

- **Futu OpenAPI Documentation**: https://openapi.futunn.com/futu-api-doc/en/
- **Futu GitHub (Python SDK)**: https://github.com/FutunnOpen/py-futu-api
- **Futu Account Setup**: https://www.futunn.com/
- **Broker Adapter Interface**: `apps/portfolio/src/modules/broker-sync/interfaces/broker-adapter.interface.ts`
- **Binance Adapter Reference**: `apps/portfolio/src/modules/broker-sync/adapters/binance.adapter.ts`

---

## Appendix: Futu Symbol Examples

| Market | Symbol Format | Examples |
|--------|---------------|----------|
| Hong Kong | `{code}.HK` | 00700.HK, 00941.HK, 01810.HK |
| United States | `{symbol}` | AAPL, TSLA, NVDA |
| China Shanghai | `{code}.SH` | 600519.SH, 601318.SH |
| China Shenzhen | `{code}.SZ` | 000858.SZ, 002594.SZ |
| Singapore | `{code}.SG` | O39.SG, D05.SG |
| Japan | `{code}.JP` | 7203.JP, 9984.JP |

---

**Status**: 📋 Ready for Implementation
**Estimated Completion**: 2 weeks
**Next Step**: Begin Phase 1 (Database Schema Updates)

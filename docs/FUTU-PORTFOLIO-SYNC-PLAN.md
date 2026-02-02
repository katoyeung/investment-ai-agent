# Futu Portfolio Sync - Task 1

**Date**: January 27, 2026
**Status**: 📋 Planning Phase
**Focus**: Portfolio position synchronization (first task)

---

## What Data We CAN Get from Futu

Based on the [Futu OpenAPI documentation](https://openapi.futunn.com/futu-api-doc/en/trade/overview.html), we have access to:

### ✅ Available Data (Task 1 - Portfolio Sync)

| Endpoint | Protocol ID | Purpose | Data Fields |
|----------|-------------|---------|-------------|
| **GetAccList** | 2001 | Get account list | Account IDs, trading environment (REAL/SIMULATE), market authorizations |
| **GetFunds** | 2101 | Get account funds | Total assets, cash, buying power, available funds |
| **GetPositionList** | 2102 | Get positions | Position details (see below) |
| **GetOrderList** | 2201 | Get order list | Order status, pending orders |
| **GetOrderFillList** | 2211 | Get executed trades | Today's filled orders |

### Position Data Fields (from GetPositionList)

```typescript
interface FutuPosition {
  // Basic Position Info
  positionID: string;           // Unique position identifier
  positionSide: number;          // 0=LONG, 1=SHORT
  code: string;                 // Security code (e.g., "00700", "AAPL")
  name: string;                 // Security name (e.g., "Tencent")
  secMarket: number;            // Security market (1=HK, 2=US, 3=CN, etc.)

  // Quantity & Pricing
  qty: number;                  // Quantity held (can be negative for short)
  canSellQty: number;           // Available quantity to sell
  price: number;                // Current market price (nominal_price)
  costPrice: number;            // Average cost / Diluted cost
  costPriceValid: boolean;      // Whether cost price is valid

  // Valuation & P/L
  val: number;                  // Market value (qty * price)
  plVal: number;                // Profit/Loss value
  plRatio: number;              // P/L ratio (percentage, e.g., 20 = 20%)
  plValValid: boolean;          // Whether P/L is valid

  // Today's Activity
  todayPlVal: number;           // Today's P/L
  todayTrdVal: number;          // Today's transaction amount
  todayBuyQty: number;          // Today's buy quantity
  todayBuyVal: number;          // Today's buy amount
  todaySellQty: number;         // Today's sell quantity
  todaySellVal: number;         // Today's sell amount

  // Futures-specific
  unrealized_pl: number;        // Unrealized P/L (futures only)
  realized_pl: number;          // Realized P/L (futures only)

  // Currency
  currency: string;             // HKD, USD, CNY, etc.
}
```

### Account Funds Data (from GetFunds)

```typescript
interface FutuAccountFunds {
  // Basic Account Info
  accID: string;                // Account ID
  trdEnv: number;               // Trading environment (0=REAL, 1=SIMULATE)
  trdMarket: number;            // Market (1=HK, 2=US, 3=CN, etc.)

  // Assets & Cash
  totalAssets: number;          // Total assets
  cash: number;                 // Cash available
  availableFunds: number;       // Available funds for trading
  maxWithdrawCash: number;      // Maximum withdrawable cash
  currency: string;             // Account currency

  // Market Values
  longMarketVal: number;        // Long positions market value
  shortMarketVal: number;       // Short positions market value
  pendingAsset: number;         // Pending order assets
}
```

---

## Data Mapping: Futu → Our Database

### Mapping to Position Model

| Futu Field | Our DB Field | Notes |
|------------|--------------|-------|
| `code` | `symbol` | Format: "00700" → "HK:0700" or "0700.HK" |
| `name` | Not stored | Only for display |
| `qty` | `quantity` | Use absolute value (store as positive) |
| `costPrice` | `avgCost` | Only if `costPriceValid === true` |
| `price` / `nominal_price` | `currentPrice` | Real-time market price |
| `currency` | `currency` | HKD, USD, CNY, etc. |
| `secMarket` | Determine `assetType` | Map to STOCK/ETF/OPTION/FUTURE |
| - | `source` | Set to "FUTU" |
| - | `lastSyncedAt` | Set to current timestamp |

### Asset Type Mapping

```typescript
function mapAssetType(secMarket: number, code: string): AssetType {
  // secMarket: 1=HK, 2=US, 3=CN_SH, 4=CN_SZ, 5=SG, 6=JP
  // Detect options: codes with spaces (e.g., "AAPL 240117C00150000")
  if (code.includes(' ')) return 'OPTION';

  // Detect futures: codes with specific patterns or market
  if (code.includes('-HSI') || code.includes('-HI')) return 'FUTURE';

  // Everything else is STOCK or ETF
  // (We'd need additional logic to distinguish STOCK vs ETF)
  return 'STOCK';
}
```

### Symbol Format Normalization

```typescript
function normalizeSymbol(code: string, secMarket: number): string {
  const markets = {
    1: 'HK',   // Hong Kong
    2: 'US',   // United States
    3: 'SH',   // Shanghai
    4: 'SZ',   // Shenzhen
    5: 'SG',   // Singapore
    6: 'JP',   // Japan
  };

  const market = markets[secMarket];
  if (!market) return code;

  // Format: HK.00700 → HK:0700
  if (code.includes('.')) {
    const [symbol, mk] = code.split('.');
    return `${mk}:${symbol}`;
  }

  // Format: 00700 → HK:0700
  return `${market}:${code}`;
}
```

---

## Implementation Plan: Task 1 - Portfolio Sync

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│              User's Machine (localhost)                      │
│                                                              │
│  1. Download OpenD from Futu website                        │
│  2. Install and run OpenD                                   │
│  3. Login with Futu ID (Niuniu ID)                          │
│  4. OpenD listens on localhost:11111                        │
└─────────────────────────────────────────────────────────────┘
                            │ TCP connection
                            ▼
┌─────────────────────────────────────────────────────────────┐
│         Investment AI Agent (portfolio service)              │
│                                                              │
│  FutuAdapter connects to localhost:11111                    │
│  ↓                                                           │
│  1. GetAccList - Fetch trading accounts                     │
│  2. GetFunds - Fetch account balance                        │
│  3. GetPositionList - Fetch all positions                   │
│  ↓                                                           │
│  Map to standard format                                      │
│  ↓                                                           │
│  Upsert to database (Position table)                        │
└─────────────────────────────────────────────────────────────┘
```

### Phase 1: Futu Connector (Week 1)

**File**: `packages/connectors/src/futu-connector.ts`

**Requirements**:
- Use official Futu JavaScript SDK (npm package)
- Implement TCP connection to OpenD on localhost:11111
- Handle connection lifecycle (connect, disconnect, reconnect)
- Implement retry logic for connection failures

**Methods to Implement**:
```typescript
class FutuConnector {
  // Connection
  async connect(host: string, port: number): Promise<void>
  async disconnect(): Promise<void>
  isConnected(): boolean

  // Data fetching
  async getAccountList(): Promise<FutuAccount[]>
  async getAccountFunds(accId: string): Promise<FutuAccountFunds>
  async getPositions(accId: string, market?: number): Promise<FutuPosition[]>

  // Helpers
  normalizeSymbol(code: string, secMarket: number): string
  mapAssetType(secMarket: number, code: string): AssetType
}
```

### Phase 2: Database Schema (Week 1)

**File**: `packages/database/prisma/schema.prisma`

**Updates Needed**:
```prisma
// Add Futu to broker providers
model BrokerProvider {
  id         String   @id @default(uuid())
  name       String   @unique // binance, ibkr, futu
  type       String   // crypto, traditional
  authType   String   // api_key, opend_connection
}

// Futu stores OpenD host:port in additionalConfig
model BrokerCredential {
  id                 String   @id @default(uuid())
  userId             String
  brokerId           String

  // OpenD connection config
  opendHost          String?  // Default: host.docker.internal (Docker) or 127.0.0.1 (local)
  opendPort          Int?     // Default: 11111
  additionalConfig   Json?    // { market: number, env: 'REAL'|'SIMULATE' }

  isTestnet          Boolean  @default(false) // Paper trading
}

// Update Position model
model Position {
  id            String   @id @default(uuid())
  symbol        String
  quantity      Float
  avgCost       Float
  currentPrice  Float?
  currency      String
  assetType     String
  source        String   @default("MANUAL") // Add "FUTU"
  broker        String?  // Add broker name

  // Add Futu-specific fields (optional)
  externalPositionId String? // Store Futu's positionID
  lastSyncedAt  DateTime?
  lastPriceUpdatedAt DateTime?
}
```

**Migration**:
```bash
cd packages/database
bunx prisma migrate dev --name add_futu_broker
```

### Phase 3: Futu Adapter (Week 2)

**File**: `apps/portfolio/src/modules/broker-sync/adapters/futu.adapter.ts`

```typescript
@Injectable()
export class FutuAdapter implements BrokerAdapter {
  readonly name = 'futu';
  private connector?: FutuConnector;

  validateConfig(credentials: BrokerCredential): boolean {
    // For Futu, we just need OpenD connection details
    return !!(credentials.opendHost && credentials.opendPort);
  }

  async fetchPositions(credentials: BrokerCredential): Promise<BrokerPosition[]> {
    try {
      this.connector = new FutuConnector();

      // Connect to OpenD (no auth needed, OpenD handles it)
      // Use host.docker.internal when running in Docker to reach host's OpenD
      await this.connector.connect(
        credentials.opendHost || 'host.docker.internal',
        credentials.opendPort || 11111
      );

      // Get account list
      const accounts = await this.connector.getAccountList();

      // Fetch positions from all enabled accounts
      const allPositions: BrokerPosition[] = [];
      for (const account of accounts) {
        const positions = await this.connector.getPositions(account.accId);
        allPositions.push(...positions.map(p => this.mapToStandardFormat(p)));
      }

      return allPositions;
    } finally {
      await this.connector?.disconnect();
    }
  }

  mapToStandardFormat(futuPosition: FutuPosition): BrokerPosition {
    return {
      symbol: this.connector.normalizeSymbol(futuPosition.code, futuPosition.secMarket),
      quantity: Math.abs(futuPosition.qty), // Store as positive
      avgCost: futuPosition.costPriceValid ? futuPosition.costPrice : 0,
      currentPrice: futuPosition.price,
      currency: futuPosition.currency,
      assetType: this.connector.mapAssetType(futuPosition.secMarket, futuPosition.code),
    };
  }
}
```

### Phase 4: Service Integration (Week 2)

**File**: `apps/portfolio/src/modules/broker-sync/broker-sync.service.ts`

```typescript
@Injectable()
export class BrokerSyncService {
  private adapters = new Map<string, BrokerAdapter>();

  constructor(
    private binanceAdapter: BinanceAdapter,
    private ibkrAdapter: IbkrAdapter,
    private futuAdapter: FutuAdapter, // Add Futu
  ) {
    this.adapters.set('binance', binanceAdapter);
    this.adapters.set('ibkr', ibkrAdapter);
    this.adapters.set('futu', futuAdapter); // Register Futu
  }

  async syncPortfolio(userId: string, portfolioId: string, brokerId: string) {
    // 1. Get broker credentials
    const credentials = await this.getCredentials(userId, brokerId);

    // 2. Get adapter
    const adapter = this.adapters.get(credentials.broker.name);
    if (!adapter) throw new Error(`No adapter for ${credentials.broker.name}`);

    // 3. Fetch positions from broker
    const positions = await adapter.fetchPositions(credentials);

    // 4. Sync to database
    for (const position of positions) {
      await this.upsertPosition(portfolioId, position, {
        source: 'FUTU',
        broker: 'futu',
        lastSyncedAt: new Date(),
      });
    }

    return { synced: positions.length };
  }
}
```

### Phase 5: API Endpoint (Week 2)

**File**: `apps/portfolio/src/modules/broker-sync/broker-sync.controller.ts`

```typescript
@Controller('brokers')
export class BrokerSyncController {
  @Post('futu/sync')
  @UseGuards(JwtAuthGuard)
  async syncFutuPortfolio(
    @Request() req,
    @Body() dto: SyncPortfolioDto,
  ) {
    return this.brokerSyncService.syncPortfolio(
      req.user.userId,
      dto.portfolioId,
      'futu', // broker name
    );
  }
}
```

---

## Rate Limits & Constraints

### API Rate Limits (from documentation)

| Endpoint | Limit | Notes |
|----------|-------|-------|
| GetPositionList | 10 requests / 30 seconds | Only when `refresh_cache=true` |
| GetOrderList | 10 requests / 30 seconds | Only when `refresh_cache=true` |
| GetFunds | 10 requests / 30 seconds | Only when `refresh_cache=true` |

**Important**: OpenD caches data locally. When `refresh_cache=false` (default), requests use the cache and are NOT rate-limited.

**Recommendation**: Use `refresh_cache=false` for most sync operations. Only set `refresh_cache=true` when user explicitly requests fresh data.

---

## What We CANNOT Get (Limitations)

### ❌ Not Available via Futu OpenAPI

1. **Historical Prices** - Need to use Quote API separately (not included in Task 1)
2. **Real-time Price Streaming** - Need to subscribe to Quote API push (not included in Task 1)
3. **Order Placement** - Available in API but not in Task 1 scope
4. **Corporate Actions** - Not available via OpenAPI
5. **Dividend History** - Not available via OpenAPI
6. **Transaction History** - Only `GetOrderFillList` (today's trades)
7. **Options Chain Data** - Need separate Quote API calls (not included in Task 1)

### Workarounds for Task 1

- **Historical Prices**: Use our existing market-data service (Yahoo/Polygon) after syncing positions
- **Real-time Prices**: Subscribe to market-data WebSocket for synced symbols
- **Transaction History**: Store our own trade records in database

---

## Step-by-Step Implementation (2-Week Timeline)

### Week 1: Foundation

**Day 1-2: Setup**
- [ ] Install Futu JavaScript SDK (`npm install futu-api` or similar)
- [ ] Create `FutuConnector` class in `packages/connectors/`
- [ ] Implement TCP connection to OpenD (localhost:11111)
- [ ] Test connection with local OpenD installation

**Day 3-4: Data Fetching**
- [ ] Implement `getAccountList()` method
- [ ] Implement `getPositions()` method
- [ ] Implement `getAccountFunds()` method
- [ ] Add error handling and retry logic
- [ ] Add connection state management

**Day 5: Helper Methods**
- [ ] Implement `normalizeSymbol()` for all markets
- [ ] Implement `mapAssetType()` (STOCK/ETF/OPTION/FUTURE)
- [ ] Add unit tests for helper methods
- [ ] Test with real Futu paper trading account

### Week 2: Integration

**Day 1-2: Database**
- [ ] Add Futu to `BrokerProvider` enum
- [ ] Update `BrokerCredential` model for OpenD config
- [ ] Add `externalPositionId` to `Position` model
- [ ] Create and run migration

**Day 3-4: Adapter & Service**
- [ ] Create `FutuAdapter` implementing `BrokerAdapter` interface
- [ ] Implement `fetchPositions()` method
- [ ] Implement `mapToStandardFormat()` method
- [ ] Register Futu adapter in `BrokerSyncService`
- [ ] Test full sync flow end-to-end

**Day 5: API & UI**
- [ ] Add `/api/brokers/futu/sync` endpoint
- [ ] Update UI to allow Futu broker configuration
- [ ] Add OpenD connection status indicator
- [ ] Test with multiple markets (HK, US, CN)

---

## Testing Strategy

### Unit Tests

```typescript
describe('FutuConnector', () => {
  it('should normalize symbols correctly', () => {
    expect(connector.normalizeSymbol('00700', 1)).toBe('HK:0700');
    expect(connector.normalizeSymbol('AAPL', 2)).toBe('US:AAPL');
    expect(connector.normalizeSymbol('600519', 3)).toBe('SH:600519');
  });

  it('should map asset types correctly', () => {
    expect(connector.mapAssetType(1, '00700')).toBe('STOCK');
    expect(connector.mapAssetType(2, 'AAPL 240117C00150000')).toBe('OPTION');
  });
});
```

### Integration Tests

```bash
# Manual testing with OpenD running locally

# 1. Start OpenD on localhost:11111
# 2. Login to OpenD with Futu ID

# 3. Test sync endpoint
curl -X POST http://localhost:3007/api/brokers/futu/sync \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "portfolioId": "portfolio-uuid",
    "opendHost": "127.0.0.1",
    "opendPort": 11111
  }'

# Expected response:
{
  "success": true,
  "synced": 5,
  "positions": [
    {
      "symbol": "HK:0700",
      "quantity": 1000,
      "avgCost": 350.5,
      "currentPrice": 380.2,
      "currency": "HKD",
      "assetType": "STOCK"
    }
  ]
}
```

### Test Checklist

- [ ] Connect to OpenD on localhost:11111
- [ ] Fetch positions from Hong Kong market
- [ ] Fetch positions from US market
- [ ] Fetch positions from A-share market (SH/SZ)
- [ ] Handle connection failures gracefully
- [ ] Handle rate limiting (10 req / 30 sec)
- [ ] Map symbols correctly for all markets
- [ ] Sync positions to database
- [ ] Update existing positions (not create duplicates)
- [ ] Set `lastSyncedAt` timestamp

---

## Success Criteria

Task 1 will be considered successful when:

- ✅ User can configure Futu broker in UI (host, port)
- ✅ System connects to local OpenD successfully
- ✅ Positions are fetched from at least 3 markets (HK, US, CN)
- ✅ Positions are synced to database correctly
- ✅ Symbol format is normalized (e.g., "HK:0700")
- ✅ Asset type is detected correctly (STOCK/ETF/OPTION/FUTURE)
- ✅ Sync completes within 10 seconds
- ✅ Errors are handled gracefully with clear messages
- ✅ Works with both REAL and SIMULATE trading environments

---

## Next Steps (After Task 1)

### Task 2: Order Placement (Future)
- Implement `placeOrder()` in FutuAdapter
- Add order validation
- Support order types: Market, Limit, Stop-Limit

### Task 3: Real-time Data (Future)
- Subscribe to Quote API for price updates
- Stream position updates via WebSocket
- Implement price alerts

### Task 4: Account Management (Future)
- Display account funds/balance
- Show buying power
- Display margin information

---

## References

- [Futu OpenAPI Overview](https://openapi.futunn.com/futu-api-doc/en/trade/overview.html)
- [Get Positions Documentation](https://openapi.futunn.com/futu-api-doc/en/trade/get-position-list.html)
- [OpenD Introduction](https://openapi.futunn.com/futu-api-doc/en/opend/opend-intro.html)
- [Broker Adapter Interface](../investment-ai-agent/apps/portfolio/src/modules/broker-sync/interfaces/broker-adapter.interface.ts)
- [Binance Adapter Reference](../investment-ai-agent/apps/portfolio/src/modules/broker-sync/adapters/binance.adapter.ts)

---

**Status**: 📋 Ready for Implementation
**Estimated Timeline**: 2 weeks
**Dependencies**:
- OpenD installed and running on user's machine
- User has Futu trading account (REAL or SIMULATE)
- Node.js >= 18

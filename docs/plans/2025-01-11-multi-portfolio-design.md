# Multi-Portfolio System Design

**Date:** 2025-01-11
**Author:** Claude Code
**Status:** Design

## Overview

A multi-portfolio system allowing users to create custom portfolios or sync with external brokers. Users can CRUD positions in any portfolio with full control. Positions are validated against the instrument-service and can be auto-added if missing.

## Requirements

1. **Multiple Portfolios** - Users can create unlimited portfolios
2. **Broker Sync** - Portfolios can sync with Binance, IBKR, etc.
3. **Full Control** - Manual positions can coexist with synced positions
4. **Instrument Validation** - Strict validation against instrument-service
5. **Auto-Add Instruments** - If symbol not found, fetch from third-party API

## Database Schema Changes

### Position Model (Updates)

```prisma
model Position {
  id                String   @id @default(uuid())
  userId            String
  portfolioId       String?
  credentialId      String?
  instrumentId      String?  // NEW: Link to instrument-service
  source            String   @default("MANUAL") // NEW: BROKER_SYNC, MANUAL, IMPORT
  broker            String?
  assetType         String   // STOCK, CRYPTO, ETF, OPTION
  symbol            String
  quantity          Float
  avgCost           Float
  currentPrice      Float?
  currency          String
  marketValue       Float?
  unrealizedPnl     Float?
  lastSyncedAt      DateTime? // NEW: For broker-synced positions
  metadata          Json?
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  @@index([portfolioId])
  @@index([instrumentId])
  @@map("positions")
}
```

### PortfolioSync Model (New)

```prisma
model PortfolioSync {
  id                String   @id @default(uuid())
  portfolioId       String   @unique
  brokerCredentialId String
  syncInterval      Int      @default(3600) // seconds
  lastSyncAt        DateTime?
  isActive          Boolean  @default(true)
  autoSync          Boolean  @default(true)
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  portfolio         Portfolio @relation(fields: [portfolioId], references: [id])

  @@map("portfolio_syncs")
}
```

## API Endpoints

### Portfolio Service (port 3008)

```
# Portfolios
GET    /api/v1/portfolios                      - List user's portfolios
POST   /api/v1/portfolios                      - Create portfolio
GET    /api/v1/portfolios/:id                  - Get portfolio with positions
PUT    /api/v1/portfolios/:id                  - Update portfolio
DELETE /api/v1/portfolios/:id                  - Delete portfolio
POST   /api/v1/portfolios/:id/sync             - Trigger manual sync

# Positions
GET    /api/v1/portfolios/:id/positions        - List positions
POST   /api/v1/portfolios/:id/positions        - Add position
GET    /api/v1/portfolios/:id/positions/:posId
PUT    /api/v1/portfolios/:id/positions/:posId
DELETE /api/v1/portfolios/:id/positions/:posId
POST   /api/v1/portfolios/:id/positions/import - Import from CSV

# Sync Config
GET    /api/v1/portfolios/:id/sync/config      - Get sync config
PUT    /api/v1/portfolios/:id/sync/config      - Update sync settings

# Summary
GET    /api/v1/portfolios/:id/summary          - Total value, P&L, etc.
```

### Instrument Service Integration (port 3010)

```
# Instrument lookup
GET    /api/v1/instruments/search?q={query}    - Search instruments
GET    /api/v1/instruments?symbol={symbol}     - Get by symbol

# Dynamic instrument addition
POST   /api/v1/instruments/sync                 - Add missing instruments
Body: { symbols: string[], provider?: string }
Response: { added: Instrument[], notFound: string[] }
```

## Broker Sync Architecture

### Sync Flow

```
1. Manual Sync (user clicks "Sync now")
   POST /api/v1/portfolios/:id/sync
   → Fetch positions from broker API
   → Compare with existing (symbol + broker)
   → Update existing, add new, mark closed
   → Set source=BROKER_SYNC, lastSyncedAt=now

2. Auto Sync (background job)
   → Check portfolios with autoSync=true
   → Sync based on syncInterval (default: 1 hour)
   → Run every 15 minutes
```

### Broker Adapters

```typescript
interface BrokerAdapter {
  name: string;
  fetchPositions(credentials: BrokerCredential): Promise<BrokerPosition[]>;
  mapToStandardFormat(pos: BrokerPosition): PositionInput;
}

// Implementations:
// - BinanceAdapter (crypto)
// - IBKRAdapter (stocks/ETFs/options)
// - GenericAdapter (extensible)
```

### Conflict Resolution

| Scenario | Behavior |
|----------|----------|
| Synced position updated by user | Change `source` to MANUAL, exclude from sync |
| Sync removes position | Mark `closed=true`, don't delete |
| Manual position exists for same symbol | Keep both (differentiate by source) |

## Frontend Components

### Portfolio Page Structure

```
/dashboard/portfolio
├── PortfolioSelector (dropdown/tabs)
├── PortfolioHeader
│   ├── Name, description, actions
│   ├── Summary cards (total value, P&L, count)
│   └── Sync status indicator
├── PositionsTable
│   ├── Columns: Symbol, Name, Qty, Avg Cost, Price, P&L, Source
│   ├── Source badge (Synced/Manual/Import)
│   └── Actions (edit, delete)
└── Add/Edit Position Modal
    ├── Symbol input (autocomplete)
    ├── "Not found? Add to instruments" flow
    ├── Quantity, Avg Cost inputs
    └── Submit validates via instrument-service
```

### Symbol Input Flow

```
User types symbol
       ↓
Search instrument-service
       ↓
Found? → Show autocomplete (symbol, name, exchange)
       ↓
Not found? → Show "Add {symbol} to instruments?"
       ↓
Click Add → POST /api/v1/instruments/sync
       ↓
Instrument service queries third-party API
       ↓
Returns new instrument data
       ↓
Form auto-fills, user continues
```

### Provider Auto-Detection

| Symbol Pattern | Provider |
|----------------|----------|
| Ends with `/USDT`, `/BTC` | Binance (crypto) |
| 4-letter caps (e.g., TSLA) | Polygon (stocks) |
| Contains `^` (e.g., SPY^) | Option (skip for now) |

## Error Handling

### Instrument Validation

| Error | Handling |
|-------|----------|
| Symbol not found | Offer to add via third-party API |
| Instrument inactive | Warning, but allow |
| Multiple matches | Show all, user selects |

### Sync Failures

| Error | Handling |
|-------|----------|
| API timeout | Log, retry on next scheduled sync |
| Invalid credentials | Notify user to re-connect |
| Rate limit | Exponential backoff, notify user |

### Edge Cases

| Scenario | Behavior |
|----------|----------|
| Duplicate symbols (different brokers) | Allow, differentiate by credentialId |
| Zero quantity positions | Filter from display, keep in DB |
| Negative quantity (shorts) | Support via quantity field |
| Portfolio deletion | Cascade positions, archive snapshots |

## Implementation Order

1. **Phase 1:** Database migration, Position CRUD endpoints
2. **Phase 2:** Instrument validation integration
3. **Phase 3:** Broker sync infrastructure (adapters)
4. **Phase 4:** Frontend portfolio page
5. **Phase 5:** Background sync jobs, polish

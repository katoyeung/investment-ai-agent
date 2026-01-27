# Instrument Management Module Design

## Overview

A unified asset/instrument management system that provides a single source of truth for all tradeable assets across the entire Investment AI Agent platform. The system serves both the screener functionality and portfolio management, ensuring consistent instrument representation throughout.

## Architecture

### Hybrid Architecture

The instrument management system consists of two main components:

**Master Instrument Catalog** (`instrument-service`):
- Stores the global source of truth for all tradeable assets
- Supports crypto, stocks, ETFs, options, futures, and forex
- Extended attributes: symbol, name, type, exchange, base/quote currencies, tick size, lot size, trading hours, sector, industry, market cap, description, ISIN/FIGI identifiers
- Seeded from external data sources (CoinGecko, Yahoo Finance)
- Periodic updates via polling

**User Instrument Service** (same `instrument-service`):
- Stores user-specific watchlists and saved screeners
- Watchlists: simple collections of instruments users want to track
- Screeners: filter presets + custom filter criteria
- References instruments from master catalog by ID

**Market Data Integration**:
- Real-time WebSocket for actively watched instruments
- Master catalog refreshes pricing on slower interval (30 seconds) via REST polling
- Market-data service provides price feeds

### Service Placement

- **New**: `instrument-service` (port 3010)
  - Master catalog of instruments
  - User watchlists and screeners
- **Existing**: `market-data-service` provides price feeds
- **Existing**: `portfolio-service` consumes instruments via references

## Data Model

### Instrument Table (Master Catalog)

```sql
CREATE TABLE instruments (
  id UUID PRIMARY KEY,
  symbol VARCHAR(50) NOT NULL,
  name VARCHAR(255) NOT NULL,
  type VARCHAR(20) NOT NULL, -- STOCK, CRYPTO, ETF, OPTION, FUTURE, FOREX
  exchange VARCHAR(50) NOT NULL,
  base_currency VARCHAR(10),
  quote_currency VARCHAR(10),
  tick_size DECIMAL(20, 8),
  lot_size DECIMAL(20, 8),
  trading_hours JSONB,
  sector VARCHAR(100),
  industry VARCHAR(100),
  market_cap BIGINT,
  description TEXT,
  identifiers JSONB, -- ISIN, FIGI, CUSIP, etc.
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(symbol, exchange)
);

CREATE INDEX idx_instruments_symbol ON instruments(symbol);
CREATE INDEX idx_instruments_type ON instruments(type);
CREATE INDEX idx_instruments_exchange ON instruments(exchange);
```

### Watchlist Table

```sql
CREATE TABLE watchlists (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  name VARCHAR(100) NOT NULL,
  description TEXT,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE watchlist_instruments (
  watchlist_id UUID REFERENCES watchlists(id) ON DELETE CASCADE,
  instrument_id UUID REFERENCES instruments(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (watchlist_id, instrument_id)
);
```

### Screener Table

```sql
CREATE TABLE screeners (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  name VARCHAR(100) NOT NULL,
  preset VARCHAR(50), -- custom, oversold, overbought, high_vol, trending, etc.
  filters JSONB NOT NULL, -- {rsi: {lt: 30}, price: {gt: 100, lt: 1000}}
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

## API Design

```typescript
// Master Catalog
GET  /instruments              - List all instruments (paginated)
GET  /instruments/:id          - Get single instrument
GET  /instruments/search?q=    - Search by symbol/name
POST /instruments              - Admin endpoint to add instruments

// Watchlists
GET    /watchlists                      - User's watchlists
POST   /watchlists                      - Create watchlist
GET    /watchlists/:id                  - Get watchlist with instruments
POST   /watchlists/:id/instruments       - Add instrument to watchlist
DELETE /watchlists/:id/instruments/:id   - Remove instrument
DELETE /watchlists/:id                  - Delete watchlist

// Screeners
GET  /screeners             - User's saved screeners
POST /screeners             - Create screener
GET  /screeners/:id/run     - Run screener, return matching instruments
PUT  /screeners/:id         - Update screener
DELETE /screeners/:id       - Delete screener

// Real-time prices
WebSocket /ws/instruments    - Subscribe to price updates
```

## Screener UI Layout

TradingView-style layout with filter sidebar and results table:

```
┌────────────────────────────────────────────────────────────┐
│  [Market] [Crypto] [Stocks] [ETFs]  Search: [_______]     │
├──────────────┬─────────────────────────────────────────────┤
│ Filters      │ Symbol │ Price   │ Change │ RSI │ Vol    │
│              │────────────────────────────────────────────│
│ Type ▼       │ AAPL   │ 182.50  │ +1.2%  │ 45  │ High   │
│  ☑ Stocks    │ BTC    │ 95,000  │ +2.5%  │ 72  │ High   │
│  ☑ Crypto    │ TSLA   │ 245.80  │ -0.8%  │ 38  │ Med    │
│  ☑ ETFs      │ ETH    │ 3,500   │ +3.1%  │ 68  │ Med    │
│              │ NVDA   │ 128.90  │ +1.5%  │ 82  │ High   │
│ Price Range  │                                             │
│  $10 - $1000 │ [Load More]                                 │
│              │                                             │
│ RSI          │ Save results as: [Watchlist ▼]             │
│  [0]───●───100│                                             │
│ Market Cap   │                                             │
│  ☐ Mega      │                                             │
│  ☐ Large     │                                             │
│  ☐ Mid       │                                             │
│  ☐ Small     │                                             │
│              │ [Save Filter as Screener]                   │
└──────────────┴─────────────────────────────────────────────┘
```

## Portfolio Integration

### Position Table Schema

```sql
CREATE TABLE positions (
  id UUID PRIMARY KEY,
  portfolio_id UUID NOT NULL,
  instrument_id UUID REFERENCES instruments(id),

  -- Cached display data (denormalized for performance)
  cached_symbol VARCHAR(50),
  cached_name VARCHAR(255),
  cached_type VARCHAR(20),

  -- Position-specific data
  quantity DECIMAL(20, 8),
  avg_cost DECIMAL(20, 8),
  current_price DECIMAL(20, 8),
  -- ...
);
```

### Synchronization Strategy

1. **Adding a position**:
   - Lookup instrument by symbol + exchange
   - Create position with `instrumentId` + cached display fields
   - Return 404 if instrument not found (user must add to watchlist first)

2. **Cached data sync**:
   - Background job updates cached fields when instrument data changes
   - Handles corporate actions, name changes, etc.

3. **Benefits**:
   - Referential integrity via `instrumentId`
   - Fast queries without joins
   - Single source of truth
   - Enriched data (sector, industry) from catalog

## Implementation Phases

### Phase 1 - Instrument Service Foundation
1. Create `instrument-service` (NestJS, port 3010)
2. Define Prisma schema for instruments, watchlists, screeners
3. Build CRUD APIs for master catalog
4. Seed initial data from CoinGecko + Yahoo Finance

### Phase 2 - Watchlist & Screener APIs
1. Watchlist CRUD endpoints with user authentication
2. Screener CRUD + run/execute endpoints
3. Filter engine for querying instruments by criteria
4. WebSocket endpoint for real-time price subscriptions

### Phase 3 - Frontend Screener Page
1. Create `/screener` page in dashboard
2. Filter sidebar component with collapsible sections
3. Results table with sorting, pagination
4. Watchlist management (create, add/remove)
5. Save screener presets

### Phase 4 - Portfolio Integration
1. Update portfolio schema to use `instrumentId` references
2. Migration script for existing positions
3. Position creation API validates against instrument catalog
4. Cached display data sync mechanism

### Phase 5 - Real-time Updates
1. Connect WebSocket for watched instruments
2. Live price updates in screener results
3. Watchlist sidebar showing real-time changes

## Watchlist vs Screener

**Watchlist** = Static, manually curated list
- User explicitly adds/removes instruments
- Results don't change unless modified
- Example: "Tech Giants" with AAPL, MSFT, GOOGL, NVDA

**Screener** = Dynamic, filter-based results
- User defines criteria, results update with market
- Instruments appear/disappear based on conditions
- Example: "Oversold Tech Stocks" with `sector = Technology AND RSI < 30`

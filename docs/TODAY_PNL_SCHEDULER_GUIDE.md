# Today's P&L Scheduler - Complete Data Flow Guide

## Overview

The Today's P&L system uses **two different approaches** depending on the broker:

1. **FUTU**: Native broker API (most accurate)
2. **Other Brokers** (Binance, Manual, etc.): Daily snapshots

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                     4:00 PM ET (8:00 PM UTC)                    │
│                  Daily Snapshot Scheduler Runs                  │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
        ┌───────────────────────────────────────┐
        │  Daily Snapshot Service              │
        │  - Fetch current prices             │
        │  - Store previous close data        │
        │  - Update position records          │
        └───────────────────────────────────────┘
                            │
        ┌───────────────────┴──────────────────┐
        │                                       │
        ▼                                       ▼
┌──────────────┐                    ┌──────────────┐
│   FUTU       │                    │   Binance    │
│   Positions   │                    │   Positions   │
└──────────────┘                    └──────────────┘
        │                                       │
        │                                       │
        ▼                                       ▼
┌─────────────────────────────────────────────────────────────┐
│                    User Views Portfolio                        │
│                    (Backend calculates todayPnl)              │
└─────────────────────────────────────────────────────────────┘
```

---

## Schedule Timeline

### Daily Schedule (Every Trading Day)

```
Time (ET)     Event
──────────────────────────────────────────────────────────────
9:30 AM        Market Opens
               - Positions start trading
               - Prices fluctuate throughout day

4:00 PM        ┌─────────────────────────────────────┐
               │  SNAPSHOT SCHEDULE RUNS              │
               │  snapshotPositionsAtClose()         │
               │                                     │
               │  For ALL positions:                 │
               │  1. Get current price                │
               │  2. Store snapshot                   │
               │  3. Update previousClosePrice       │
               │  4. Update previousDayUnrealizedPnl │
               └─────────────────────────────────────┘

4:01 PM        Market Closes
               - No more trading today

Next Day       User views portfolio
               - Backend calculates todayPnl
               - Uses snapshot data from yesterday
```

---

## Data Flow: FUTU Broker (Native Data)

### Step 1: Broker Sync (User clicks "Sync" or auto-sync)
```
┌─────────────┐     sync      ┌──────────────┐     fetch     ┌─────────────┐
│   Frontend  │ ───────────→ │   Portfolio  │ ──────────→ │  FUTU API   │
│   (Browser) │              │   Service    │             │  (OpenD)    │
└─────────────┘              └──────────────┘             └─────────────┘
                                      │                       │
                                      ▼                       ▼
                                ┌─────────────────────────┐
                                │  FUTU API Response:      │
                                │  {                       │
                                │    code: "SOFI",        │
                                │    qty: 197,            │
                                │    todayPlVal: 72.89,   │ ← NATIVE!
                                │    todayBuyQty: 0,      │
                                │    todaySellQty: 5,     │
                                │    costPrice: 145.20    │
                                │  }                       │
                                └─────────────────────────┘
                                      │
                                      ▼
                                ┌─────────────────────────┐
                                │  Database: positions     │
                                │  todayPlVal: 72.89      │ ← STORED
                                │  todayBuyQty: 5         │
                                │  todaySellQty: 0        │
                                └─────────────────────────┘
```

### Step 2: User Views Portfolio (Next Day)
```
┌─────────────┐     GET       ┌──────────────┐     calculate  ┌──────────────┐
│   Frontend  │ ───────────→ │   Portfolio  │ ──────────→ │  Snapshot   │
│   (Browser) │              │   Service    │             │   Service    │
└─────────────┘              └──────────────┘             └──────────────┘
                                                            │
                                                            ▼
                                        ┌─────────────────────────────┐
                                        │  Backend Logic:                │
                                        │  calculateTodayPnl(position)  │
                                        │  {                              │
                                        │    broker: "FUTU",            │
                                        │    todayPlVal: 72.89          │ ← USE NATIVE
                                        │  }                              │
                                        │                                 │
                                        │  Result: todayPnl = 72.89       │
                                        └─────────────────────────────┘
                                                            │
                                                            ▼
                                        ┌─────────────────────────────┐
                                        │  Frontend Displays:            │
                                        │  PLTR Today's P&L: +$336.00  │
                                        │  SOFI Today's P&L: +$72.89   │
                                        │  INTC Today's P&L: +$638.00  │
                                        └─────────────────────────────┘
```

### FUTU Data Fields Provided

```typescript
FUTU API Response {
  todayPlVal: number        // Today's trading P&L (native)
  todayBuyQty: number       // Today's buy quantity
  todayBuyVal: number       // Today's buy value
  todaySellQty: number      // Today's sell quantity
  todaySellVal: number      // Today's sell value
  todayTrdVal: number       // Today's total traded value
  costPrice: number         // Average cost price
  nominalPrice: number      // Current market price
  qty: number              // Position quantity
}

// All stored in database during sync
// Used directly for Today's P&L calculation
```

---

## Data Flow: Binance Broker (Snapshot Method)

### Step 1: Daily Snapshot Runs (4:00 PM ET)
```
┌─────────────────────────────────────────────────────────────────┐
│  4:00 PM ET - Cron Job: @Cron('0 20 * * 1-5')                   │
│  Daily Snapshot Service                                      │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
        ┌───────────────────────────────────────────┐
        │  For each active position:                │
        │                                             │
        │  Position: BTCUSDT                         │
        │  - Quantity: 0.5                           │
        │  - Current Price: $45,000                   │
        │  - Unrealized P&L: $2,500                   │
        └───────────────────────────────────────────┘
                            │
                            ▼
        ┌───────────────────────────────────────────┐
        │  Fetch current quote from Market Data API  │
        │                                             │
        │  GET /market-data/quotes/BTCUSDT            │
        │  Response: {                                │
        │    price: 45,000,                           │
        │    previousClose: 44,500,                   │ ← YESTERDAY'S CLOSE
        │    regularMarketPrice: 45,000,              │
        │  }                                          │
        └───────────────────────────────────────────┘
                            │
                            ▼
        ┌───────────────────────────────────────────┐
        │  Create Snapshot Record:                    │
        │  daily_position_snapshots {                 │
        │    closePrice: 45,000,                      │
        │    marketValue: 22,500,                     │
        │    unrealizedPnl: 2,500,                    │
        │    date: 2026-01-29 16:00:00              │
        │  }                                          │
        └───────────────────────────────────────────┘
                            │
                            ▼
        ┌───────────────────────────────────────────┐
        │  Update Position with Previous Day Data:    │
        │  positions {                                 │
        │    previousClosePrice: 44,500,               │ ← STORED
        │    previousDayMarketValue: 22,250,           │ ← STORED
        │    previousDayUnrealizedPnl: 2,250,          │ ← STORED
        │    lastSnapshottedAt: 2026-01-29 16:00:00    │
        │  }                                          │
        └───────────────────────────────────────────┘
```

### Step 2: Next Day - Price Changes
```
Day 1 (4:00 PM): Snapshot taken
  - BTC price: $44,500
  - Unrealized P&L: $2,250
  - Stored as: previousDayUnrealizedPnl = 2,250

Day 2 (10:00 AM): User views portfolio
  - BTC price: $46,000
  - Current Unrealized P&L: $3,000

  CALCULATION:
  todayPnl = currentUnrealizedPnl - previousDayUnrealizedPnl
           = 3,000 - 2,250
           = 750

  DISPLAY: "BTC Today's P&L: +$750.00"
```

### Step 3: Multiple Day Example

```
Day    Price     Unrealized    Previous     Today's P&L
        (Close)   P&L          Close        (Change)
─────────────────────────────────────────────────
Mon    $44,000   $2,000       NULL         +$2,000
Tue    $44,500   $2,500       $44,000      +$500      ← Snapshot stored previousDayUnrealized
Wed    $45,000   $3,000       $44,500      +$500      ← 3000 - 2500 = 500
Thu    $46,000   $4,000       $45,000      +$1,000     ← 4000 - 3000 = 1000
```

---

## Data Flow: Manual Positions (Snapshot Method)

Same as Binance - uses daily snapshots since there's no broker API.

### Example: Manual AAPL Position

```
User adds position:
  Symbol: AAPL
  Quantity: 100
  Avg Cost: $150
  Manual entry

Day 1 (added):
  AAPL closes at: $155
  Unrealized P&L: (155 - 150) × 100 = $500
  Today's P&L shows: $500 (no previous data, uses current)

Day 2 (4:00 PM): Snapshot runs
  AAPL closes at: $158
  Unrealized P&L: (158 - 150) × 100 = $800
  Stores: previousDayUnrealizedPnl = 500
  Stores: previousClosePrice = 155

Day 3 (10:00 AM): User views portfolio
  AAPL trading at: $160
  Current Unrealized P&L: (160 - 150) × 100 = $1,000

  CALCULATION:
  todayPnl = currentUnrealizedPnl - previousDayUnrealizedPnl
           = 1,000 - 800
           = $200

  DISPLAY: "AAPL Today's P&L: +$200.00"
```

---

## Comparison: What Each Broker Provides

### FUTU (Broker API)
```typescript
Sync Response {
  symbol: "SOFI",
  qty: 197,
  todayPlVal: 72.89,        // ← NATIVE TODAY'S P&L
  todayBuyQty: 0,
  todaySellQty: 5,
  todayTrdVal: 298.47,
  costPrice: 145.20,
  nominalPrice: 146.31
}

Database Storage:
  - todayPlVal: 72.89 (from API)
  - todayBuyQty: 0
  - todaySellQty: 5
  - No snapshot needed!

Today's P&L Calculation:
  todayPnl = position.todayPlVal = 72.89
  todayPnlPercent = (72.89 / previousDayMarketValue) × 100
```

### Binance (Broker API)
```typescript
Sync Response {
  symbol: "BTCUSDT",
  free: "0.5",
  locked: "0",
  avgPrice: "42000"      // Only average cost
}

Database Storage:
  - quantity: 0.5
  - avgCost: 42,000
  - todayPlVal: NULL      // ← NOT PROVIDED BY BINANCE
  - todayBuyQty: NULL
  - todaySellQty: NULL

After 4PM Snapshot:
  - previousClosePrice: 44,500
  - previousDayUnrealizedPnl: 2,250
  - previousDayMarketValue: 22,250

Today's P&L Calculation:
  currentUnrealized = (45,000 - 42,000) × 0.5 = 1,500
  todayPnl = 1,500 - 2,250 = -750  ← Change from yesterday
```

### Manual Entry
```typescript
User Input:
  symbol: "AAPL"
  quantity: 100
  avgCost: 150

Database Storage:
  - quantity: 100
  - avgCost: 150
  - todayPlVal: NULL      // ← NO BROKER API

After 4PM Snapshot:
  - previousClosePrice: 155
  - previousDayUnrealizedPnl: 500
  - previousDayMarketValue: 15,500

Today's P&L Calculation:
  currentUnrealized = (158 - 150) × 100 = 800
  todayPnl = 800 - 500 = 300  ← Change from yesterday
```

---

## Complete Data Table

| Broker | Data Source | todayPlVal | Snapshot Needed | Calculation Method | Accuracy |
|--------|-------------|------------|----------------|-------------------|----------|
| **FUTU** | FUTU API | ✅ Provided | ❌ No | Use native `todayPlVal` | ⭐⭐⭐⭐⭐ Most accurate |
| **Binance** | Binance API | ❌ Not provided | ✅ Yes | `currentUnrealized - previousDayUnrealized` | ⭐⭐⭐⭐ Very accurate |
| **IBKR** | IBKR API | ❌ Not provided | ✅ Yes | `currentUnrealized - previousDayUnrealized` | ⭐⭐⭐⭐ Very accurate |
| **Manual** | User input | ❌ N/A | ✅ Yes | `currentUnrealized - previousDayUnrealized` | ⭐⭐⭐⭐ Very accurate |

---

## Cron Schedule Configuration

### Current State (COMMENTED OUT)
```typescript
// daily-snapshot.service.ts (lines 194-207)

// @Cron('0 20 * * 1-5')  // ← 8:00 PM UTC = 4:00 PM ET
// async scheduledSnapshotAtMarketClose() {
//   await this.snapshotPositionsAtClose();
// }

// @Cron('0 0 * * *')  // ← Midnight backup
// async scheduledMidnightSnapshot() {
//   await this.snapshotPositionsAtClose();
// }
```

### To Enable:
```typescript
// Uncomment to enable:
@Cron('0 20 * * 1-5')
async scheduledSnapshotAtMarketClose() {
  this.logger.log('Running scheduled market close snapshot...');
  await this.snapshotPositionsAtClose();
}

@Cron('0 0 * * *')
async scheduledMidnightSnapshot() {
  this.logger.log('Running scheduled midnight backup snapshot...');
  await this.snapshotPositionsAtClose();
}
```

### Schedule Explanation:
```
Cron Expression: '0 20 * * 1-5'
│  │  │  │  │  └─ Day of week (1-5 = Monday-Friday)
│  │  │  │  └──── Month (* = every month)
│  │  │  └─────── Day of month (* = every day)
│  │  └────────── Hour (0-23)
│  └───────────── Minute (0-59)

= 8:00 PM UTC every Monday-Friday
= 4:00 PM Eastern Time (US Market Close)
= 3:00 PM Central Time
= 1:00 PM Pacific Time
```

---

## Real-World Example: Your Portfolio

### Your FUTU US Market Portfolio
```
Symbol  | Shares | todayPlVal (API) | Display
────────────────────────────────────────────
SOFI    | 197    | $72.89         | +$72.89
PLTR    | 100    | $336.00        | +$336.00
INTC    | 1160   | $638.00        | +$638.00
FUTU    | 40     | $67.20         | +$67.20
AMD     | 30     | $57.90         | +$57.90

All working now without snapshots ✅
```

### Your Binance Portfolio (After Enabling Snapshots)
```
Day 1 - First time (no snapshot yet):
  Symbol    | Today's P&L | Calculation
  ──────────────────────────────────────────
  BTCUSDT   | +$2,500    | current unrealized (no baseline)

Day 2 - After snapshot:
  Symbol    | Today's P&L | Calculation
  ──────────────────────────────────────────
  BTCUSDT   | +$750      | 3,000 - 2,250 (from yesterday)

Day 3 - Another snapshot:
  Symbol    | Today's P&L | Calculation
  ──────────────────────────────────────────
  BTCUSDT   | +$1,000    | 4,000 - 3,000 (from yesterday)
```

---

## Key Takeaways

1. **FUTU works now** - No scheduler needed, uses native API data
2. **Binance needs scheduler** - Requires daily snapshots at market close
3. **Scheduler runs once per day** - At 4:00 PM ET (market close)
4. **Snapshots enable yesterday comparison** - Shows change from previous close
5. **Accuracy increases over time** - First day uses current P&L, then accurate day-over-day

---

## Next Steps

To enable Today's P&L for Binance and Manual positions:

1. ✅ Snapshot service exists (`daily-snapshot.service.ts`)
2. ✅ Database schema ready (`daily_position_snapshots` table)
3. ⚠️ **Cron jobs commented out** (lines 194-207)

**Want me to enable the scheduler?** It will:
- Run automatically every trading day at 4:00 PM ET
- Store yesterday's close price and unrealized P&L for all positions
- Make Today's P&L work for Binance, Manual, IBKR, etc.
- Enable accurate day-over-day P&L tracking

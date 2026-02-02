# Instrument Management Guide

## Current State

Your database currently has **limited instruments** (the seed file has only 22 instruments):
- **Crypto**: 5 (BTC, ETH, BNB, SOL, XRP)
- **Stocks**: 8 (AAPL, MSFT, GOOGL, NVDA, TSLA, META, AMZN, AMD)
- **ETFs**: 4 (SPY, QQQ, IWM, GLD)
- **Forex**: 3 (EURUSD, GBPUSD, USDJPY)

The system has a built-in **Instrument Sync Service** that can fetch thousands of instruments from external providers!

---

## Quick Solution: Fetch More Instruments

### Method 1: Via API (Recommended)

The instrument service has a sync endpoint that can fetch instruments from external providers:

```bash
# Sync from Binance (will fetch 1000+ crypto pairs)
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"providers": ["binance"], "mode": "full"}'

# Sync from Polygon (will fetch 1000+ US stocks)
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"providers": ["polygon"], "mode": "full"}'

# Sync from all providers
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"mode": "full"}'
```

### Method 2: Via Dashboard (If Available)

Check if there's an admin interface at:
- `http://localhost:3000/admin/instruments`
- `http://localhost:3009/sync`

### Method 3: Add Instruments Manually

You can add instruments directly via API:

```bash
# Add a single stock
curl -X POST http://localhost:3009/api/v1/instruments \
  -H "Content-Type: application/json" \
  -d '{
    "symbol": "NFLX",
    "name": "Netflix Inc.",
    "type": "STOCK",
    "exchange": "NASDAQ",
    "sector": "Technology",
    "industry": "Internet Content",
    "marketCap": 250000000000
  }'
```

---

## Understanding the Sync System

### Available Providers

| Provider | Type | Instruments Fetch | API Source |
|----------|------|-------------------|-------------|
| **Binance** | Crypto | 1000+ USDT pairs | Binance Public API |
| **Polygon** | Stocks | 1000+ US stocks | Polygon.io |
| **Forex** | Forex | Major currency pairs | Calculation based |

### Sync Modes

- **`full`**: Fetch all instruments from provider and create new ones
- **`price`**: Update existing instruments with latest prices (default)

### Check Sync Status

```bash
# Check available providers
curl http://localhost:3009/api/v1/sync/providers

# Check last sync status
curl http://localhost:3009/api/v1/sync/status
```

---

## Step-by-Step: Add More Instruments

### Step 1: Sync Binance (Crypto)

This will add 1000+ crypto trading pairs:

```bash
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"providers": ["binance"], "mode": "full"}'
```

**Expected Output:**
```json
{
  "success": true,
  "results": [
    {
      "provider": "binance",
      "status": "success",
      "created": 1200,
      "updated": 0,
      "skipped": 0
    }
  ],
  "total": {
    "created": 1200,
    "updated": 0,
    "skipped": 0
  }
}
```

### Step 2: Sync Polygon (US Stocks)

This will add 1000+ US stocks (requires Polygon API key):

```bash
# First, add your Polygon API key to .env
echo "POLYGON_API_KEY=your_key_here" >> .env

# Then sync
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"providers": ["polygon"], "mode": "full"}'
```

### Step 3: Verify Instruments

```bash
# Count total instruments
curl -X POST http://localhost:3009/api/v1/screeners/run \
  -H "Content-Type: application/json" \
  -d '{"filters": {}}' | jq '.total'

# Check instrument types
curl http://localhost:3009/api/v1/instruments | jq '[.[] | .type] | group_by(.) | map({type: .[0], count: length})'
```

---

## Custom Instrument Seed File

If you want to add specific instruments, edit the seed file:

```bash
cd /workspace/investment-ai-agent/apps/instrument-service/src/seed
```

Edit `instruments.seed.ts` and add your instruments to the arrays.

**Example: Add more stocks**

```typescript
const moreStocks = [
  {
    symbol: 'NFLX',
    name: 'Netflix Inc.',
    type: 'STOCK',
    exchange: 'NASDAQ',
    baseCurrency: 'USD',
    quoteCurrency: 'USD',
    tickSize: 0.01,
    lotSize: 1,
    sector: 'Technology',
    industry: 'Internet Content',
    marketCap: 250000000000,
    description: 'Netflix is a streaming entertainment service.',
    active: true,
  },
  {
    symbol: 'DIS',
    name: 'The Walt Disney Company',
    type: 'STOCK',
    exchange: 'NYSE',
    baseCurrency: 'USD',
    quoteCurrency: 'USD',
    tickSize: 0.01,
    lotSize: 1,
    sector: 'Communication Services',
    industry: 'Entertainment',
    marketCap: 180000000000,
    description: 'Disney is an entertainment conglomerate.',
    active: true,
  },
  // ... add more
];
```

Then re-run the seed:
```bash
cd apps/instrument-service
bun run seed:instruments
```

---

## Bulk Import from CSV

Create a script to import instruments from CSV:

### 1. Create CSV File (`instruments.csv`)

```csv
symbol,name,type,exchange,sector,industry,marketCap
JPM,JPMorgan Chase & Co.,STOCK,NYSE,Financials,Banks,500000000000
BAC,Bank of America Corp,STOCK,NYSE,Financials,Banks,250000000000
WMT,Walmart Inc.,STOCK,NYSE,Consumer Defensive,Discount Stores,450000000000
```

### 2. Create Import Script

```typescript
// apps/instrument-service/src/seed/import-csv.ts
import { PrismaClient } from '@prisma/client';
import { readFile } from 'fs/promises';

const prisma = new PrismaClient();

async function importFromCSV() {
  const csv = await readFile('instruments.csv', 'utf-8');
  const lines = csv.split('\n').slice(1); // Skip header

  for (const line of lines) {
    const [symbol, name, type, exchange, sector, industry, marketCap] = line.split(',');

    await prisma.instrument.upsert({
      where: { symbol },
      update: {},
      create: {
        symbol,
        name,
        type,
        exchange,
        sector,
        industry,
        marketCap: marketCap ? BigInt(marketCap) : null,
        isActive: true,
      },
    });
  }

  console.log('✅ Import complete');
}

importFromCSV();
```

---

## Maintenance Tasks

### Regular Price Updates

The market-data service already handles this, but you can manually trigger:

```bash
# Trigger price update for specific symbols
curl -X POST http://localhost:3002/api/market-data/queue/fetch-batch \
  -H "Content-Type: application/json" \
  -d '{"symbols": ["BTCUSDT", "ETHUSDT", "AAPL"]}'
```

### Remove Inactive Instruments

```sql
-- Via Prisma Studio or direct SQL
UPDATE instruments SET isActive = false WHERE symbol IN ['DELISTED1', 'DELISTED2'];
```

### Update Instrument Metadata

```bash
# Sync will update prices and metadata
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"mode": "price"}'
```

---

## Recommended Instrument Sets

### For Crypto Trading
```bash
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"providers": ["binance"], "mode": "full"}'
```

### For US Stock Trading
```bash
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"providers": ["polygon"], "mode": "full"}'
```

### For Forex Trading
```bash
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"providers": ["forex"], "mode": "full"}'
```

### For All Markets (Production)
```bash
curl -X POST http://localhost:3009/api/v1/sync \
  -H "Content-Type: application/json" \
  -d '{"mode": "full"}'
```

---

## Troubleshooting

### Issue: Sync returns 0 instruments

**Check:**
1. Is the instrument service running? `lsof -i :3009`
2. Check the sync service logs: `tail -f /tmp/instrument-service.log`
3. Verify API endpoints are accessible

**Fix:**
```bash
cd apps/instrument-service
bun run dev
```

### Issue: Polygon sync fails

**Cause:** Missing Polygon API key

**Fix:**
```bash
# Get free API key from https://polygon.io/
echo "POLYGON_API_KEY=your_key_here" >> .env
```

### Issue: Instruments not showing in screener

**Check:**
1. Are they marked as active? `isActive: true`
2. Are they filtered out by screener filters?
3. Check database directly:

```bash
# Use Prisma Studio
cd packages/database
bunx prisma studio
# Browse Instruments table
```

---

## Quick Reference

| Task | Command |
|------|---------|
| **Count instruments** | `bun run prisma studio` (browse table) |
| **Add 1000+ crypto** | `curl -X POST http://localhost:3009/api/v1/sync -d '{"providers": ["binance"], "mode": "full"}'` |
| **Add US stocks** | `curl -X POST http://localhost:3009/api/v1/sync -d '{"providers": ["polygon"], "mode": "full"}'` |
| **Run screener** | Go to http://localhost:3000/screener |
| **Check sync status** | `curl http://localhost:3009/api/v1/sync/status` |
| **View in database** | `bunx prisma studio` from packages/database |

---

## Best Practices

1. **Start Small**: Add instruments incrementally (100-500 at a time)
2. **Test After Sync**: Run screener after each sync to verify
3. **Regular Updates**: Set up scheduled sync (currently disabled in code)
4. **Monitor Performance**: Large datasets (>5000) may need pagination
5. **Back Up Database**: Before bulk operations
6. **Use Categories**: Organize by sector, industry, market cap

---

## Next Steps

1. **Run Binance sync** to get 1000+ crypto pairs
2. **Test the screener** with more data
3. **Add Polygon sync** if you need US stocks (requires API key)
4. **Set up scheduled sync** for automatic updates

This should give you a much richer dataset for the screener! 🎯

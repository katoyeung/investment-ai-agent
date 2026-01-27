# Enterprise Market Data Platform - Architecture Design

## Overview
Build a complete market data infrastructure that aggregates data from multiple sources (Binance, Yahoo Finance, Polygon, etc.), normalizes it into a unified format, stores comprehensive historical data, and serves it via a high-performance API for both internal and external consumption.

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                    EXTERNAL DATA SOURCES                        │
├──────────────┬──────────────┬──────────────┬────────────────────┤
│   Binance    │ Yahoo Finance│   Polygon    │   Future Sources    │
│  (Crypto)    │  (Stocks)    │ (US Stocks)  │                     │
└──────┬───────┴──────┬───────┴──────┬───────┴────────────────────┘
       │              │              │
       ▼              ▼              ▼
┌─────────────────────────────────────────────────────────────────┐
│              DATA INGESTION LAYER (market-data)                 │
├─────────────────────────────────────────────────────────────────┤
│  • Source Adapters (normalize to common schema)                 │
│  • Real-time WebSocket connections                              │
│  • REST API pollers                                             │
│  • Quality scoring & validation                                 │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│              DATA AGGREGATION LAYER                             │
├─────────────────────────────────────────────────────────────────┤
│  • Multi-source quote comparison                                │
│  • Best price selection (mid-weighted, best bid/ask)           │
│  • Arbitrage detection                                         │
│  • Data quality scoring                                         │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│              TIMESCALEDB STORAGE LAYER                          │
├─────────────────────────────────────────────────────────────────┤
│  Quotes          │ OHLCV Bars    │ Order Book    │ Trades        │
│  (tick-level)    │ (m1/h1/d1)    │ (L2 depth)    │ (tick-by-tick) │
│                  │               │               │               │
│  Corporate       │ Dividends     │ Splits        │ Earnings      │
│  Actions         │               │               │               │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│              API GATEWAY LAYER                                  │
├─────────────────────────────────────────────────────────────────┤
│  REST API        │ WebSocket    │ GraphQL       │ gRPC (future)  │
│  • /v1/quotes    │ • /ws/stream │ • /graphql    │                │
│  • /v1/bars      │               │               │                │
│  • /v1/orderbook │               │               │                │
│  • /v1/trades    │               │               │                │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                    CONSUMERS                                    │
├──────────────┬──────────────┬──────────────┬────────────────────┤
│  Analysis    │  Backtesting │   Dashboard  │   External API     │
│  Service     │  Engine      │   (Next.js)  │   (Customers)      │
└──────────────┴──────────────┴──────────────┴────────────────────┘
```

---

## Database Schema (TimescaleDB)

### Core Tables

```sql
-- 1. UNIVERSE (Master list of all tradable instruments)
CREATE TABLE instruments (
  id SERIAL PRIMARY KEY,
  symbol VARCHAR(50) NOT NULL,
  name VARCHAR(255),
  type VARCHAR(20) NOT NULL, -- 'CRYPTO', 'STOCK', 'ETF', 'FOREX', 'FUTURE', 'OPTION', 'INDEX'
  exchange VARCHAR(50) NOT NULL,
  base_currency VARCHAR(10), -- For crypto pairs
  quote_currency VARCHAR(10),
  sector VARCHAR(100),
  industry VARCHAR(100),
  market_cap BIGINT,
  is_active BOOLEAN DEFAULT true,
  listing_date DATE,
  delisting_date DATE,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(symbol, exchange)
);

CREATE INDEX idx_instruments_symbol ON instruments(symbol);
CREATE INDEX idx_instruments_type ON instruments(type);
CREATE INDEX idx_instruments_active ON instruments(is_active);

-- Convert to hypertable for time-series metadata
SELECT create_hypertable('instruments', 'created_at', if_not_exists => TRUE);


-- 2. REAL-TIME QUOTES (Tick-level data)
CREATE TABLE quotes (
  time TIMESTAMPTZ NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id),
  source VARCHAR(50) NOT NULL, -- 'binance', 'yahoo_finance', 'polygon'
  price NUMERIC(20, 8) NOT NULL,
  bid_price NUMERIC(20, 8),
  ask_price NUMERIC(20, 8),
  bid_size NUMERIC(20, 8),
  ask_size NUMERIC(20, 8),
  volume_24h NUMERIC(20, 2),
  change_24h NUMERIC(20, 8),
  change_pct_24h NUMERIC(10, 4),
  quality_score INTEGER, -- 0-100, based on source reliability
  latency_ms INTEGER, -- Time from source to DB
  metadata JSONB,
  PRIMARY KEY (time, instrument_id, source)
);

CREATE INDEX idx_quotes_instrument_time ON quotes(instrument_id, time DESC);
CREATE INDEX idx_quotes_source_time ON quotes(source, time DESC);
SELECT create_hypertable('quotes', 'time', if_not_exists => TRUE);


-- 3. OHLCV BARS (Aggregated candlestick data)
CREATE TABLE bars_1m (
  time TIMESTAMPTZ NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id),
  source VARCHAR(50) NOT NULL,
  open NUMERIC(20, 8) NOT NULL,
  high NUMERIC(20, 8) NOT NULL,
  low NUMERIC(20, 8) NOT NULL,
  close NUMERIC(20, 8) NOT NULL,
  volume NUMERIC(20, 2) NOT NULL,
  vwap NUMERIC(20, 8), -- Volume-weighted average price
  trades_count INTEGER, -- Number of trades in this bar
  PRIMARY KEY (time, instrument_id, source)
);

CREATE INDEX idx_bars_1m_instrument_time ON bars_1m(instrument_id, time DESC);
SELECT create_hypertable('bars_1m', 'time', if_not_exists => TRUE,
  chunk_time_interval => INTERVAL '1 day');

-- Create other timeframes
CREATE TABLE bars_5m (LIKE bars_1m INCLUDING ALL);
CREATE TABLE bars_15m (LIKE bars_1m INCLUDING ALL);
CREATE TABLE bars_1h (LIKE bars_1m INCLUDING ALL);
CREATE TABLE bars_4h (LIKE bars_1m INCLUDING ALL);
CREATE TABLE bars_1d (LIKE bars_1m INCLUDING ALL);
CREATE TABLE bars_1w (LIKE bars_1m INCLUDING ALL);

SELECT create_hypertable('bars_5m', 'time', if_not_exists => TRUE);
SELECT create_hypertable('bars_15m', 'time', if_not_exists => TRUE);
SELECT create_hypertable('bars_1h', 'time', if_not_exists => TRUE);
SELECT create_hypertable('bars_4h', 'time', if_not_exists => TRUE);
SELECT create_hypertable('bars_1d', 'time', if_not_exists => TRUE);
SELECT create_hypertable('bars_1w', 'time', if_not_exists => TRUE);


-- 4. ORDER BOOK (L2 depth data)
CREATE TABLE order_book_snapshots (
  time TIMESTAMPTZ NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id),
  source VARCHAR(50) NOT NULL,
  bids JSONB NOT NULL, -- [{"price": "92300.50", "size": "1.5"}, ...]
  asks JSONB NOT NULL,
  bid_levels INTEGER, -- Number of bid levels stored
  ask_levels INTEGER,
  spread NUMERIC(20, 8), -- Best ask - Best bid
  spread_pct NUMERIC(10, 6), -- Spread as percentage
  total_bid_volume NUMERIC(20, 8),
  total_ask_volume NUMERIC(20, 8),
  PRIMARY KEY (time, instrument_id, source)
);

CREATE INDEX idx_orderbook_instrument_time ON order_book_snapshots(instrument_id, time DESC);
SELECT create_hypertable('order_book_snapshots', 'time', if_not_exists => TRUE,
  chunk_time_interval => INTERVAL '1 hour');


-- 5. TRADES (Tick-by-tick execution data)
CREATE TABLE trades (
  time TIMESTAMPTZ NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id),
  source VARCHAR(50) NOT NULL,
  trade_id VARCHAR(100),
  price NUMERIC(20, 8) NOT NULL,
  size NUMERIC(20, 8) NOT NULL,
  side VARCHAR(4), -- 'BUY', 'SELL', or null for derived
  is_buyer_maker BOOLEAN,
  -- For crypto exchanges that provide this
  PRIMARY KEY (time, instrument_id, source, trade_id)
);

CREATE INDEX idx_trades_instrument_time ON trades(instrument_id, time DESC);
CREATE INDEX idx_trades_price ON trades(instrument_id, price);
SELECT create_hypertable('trades', 'time', if_not_exists => TRUE,
  chunk_time_interval => INTERVAL '1 day');


-- 6. CORPORATE ACTIONS
CREATE TABLE corporate_actions (
  id SERIAL PRIMARY KEY,
  instrument_id INTEGER REFERENCES instruments(id),
  action_type VARCHAR(20) NOT NULL, -- 'DIVIDEND', 'SPLIT', 'MERGER', 'SPINOFF', 'EARNINGS'
  declaration_date DATE,
  ex_date DATE,
  record_date DATE,
  payment_date DATE,
  ratio NUMERIC(10, 6), -- For splits
  amount NUMERIC(20, 8), -- For dividends
  metadata JSONB,
  source VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_corp_actions_instrument ON corporate_actions(instrument_id, ex_date DESC);


-- 7. DATA SOURCE METRICS (Quality tracking)
CREATE TABLE data_source_metrics (
  time TIMESTAMPTZ NOT NULL,
  source VARCHAR(50) NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id),
  -- Latency metrics
  avg_latency_ms INTEGER,
  p95_latency_ms INTEGER,
  p99_latency_ms INTEGER,
  -- Reliability metrics
  success_rate NUMERIC(5, 4), -- 0.0000 to 1.0000
  error_count INTEGER,
  timeout_count INTEGER,
  -- Data quality metrics
  staleness_ms INTEGER, -- How old is the data compared to now
  completeness_score INTEGER, -- 0-100, how many fields are populated
  accuracy_score INTEGER, -- 0-100, compared to other sources
  PRIMARY KEY (time, source, instrument_id)
);

SELECT create_hypertable('data_source_metrics', 'time', if_not_exists => TRUE);


-- 8. AGGREGATED QUOTES (Multi-source combined view)
CREATE MATERIALIZED VIEW aggregated_quotes AS
SELECT
  time,
  instrument_id,
  -- Price aggregation
  AVG(price) AS avg_price,
  MIN(price) AS min_price,
  MAX(price) AS max_price,
  STDDEV(price) AS price_stddev,
  -- Mid-weighted price (best bid + best ask / 2)
  AVG(CASE WHEN bid_price IS NOT NULL AND ask_price IS NOT NULL
    THEN (bid_price + ask_price) / 2
    ELSE price END) AS mid_price,
  -- Best prices from all sources
  MAX(bid_price) AS best_bid,
  MIN(ask_price) AS best_ask,
  -- Volume aggregation
  SUM(volume_24h) AS total_volume_24h,
  -- Quality-weighted price (higher quality = more weight)
  SUM(price * quality_score) / NULLIF(SUM(quality_score), 0) AS qw_price,
  -- Source count
  COUNT(DISTINCT source) AS source_count,
  -- Arbitrage opportunity (max price - min price)
  MAX(price) - MIN(price) AS arbitrage_spread,
  (MAX(price) - MIN(price)) / MIN(price) * 100 AS arbitrage_spread_pct
FROM quotes
WHERE time > NOW() - INTERVAL '1 minute'
GROUP BY time, instrument_id;

CREATE UNIQUE INDEX idx_aggregated_quotes_time ON aggregated_quotes(time DESC, instrument_id);


-- Retention Policies
-- Keep tick data for 7 days, aggregate to 1-minute bars
SELECT add_retention_policy('quotes', INTERVAL '7 days');

-- Keep 1-minute bars for 1 month
SELECT add_retention_policy('bars_1m', INTERVAL '30 days');

-- Keep 5-minute bars for 6 months
SELECT add_retention_policy('bars_5m', INTERVAL '6 months');

-- Keep 15-minute bars for 1 year
SELECT add_retention_policy('bars_15m', INTERVAL '1 year');

-- Keep hourly bars for 5 years
SELECT add_retention_policy('bars_1h', INTERVAL '5 years');

-- Keep daily bars forever (no retention)
-- (don't add retention policy for bars_1d)

-- Keep order book for 1 day
SELECT add_retention_policy('order_book_snapshots', INTERVAL '1 day');

-- Keep trades for 1 month
SELECT add_retention_policy('trades', INTERVAL '30 days');

-- Keep source metrics for 1 year
SELECT add_retention_policy('data_source_metrics', INTERVAL '1 year');
```

---

## API Design

### REST API Endpoints

```typescript
// QUOTES
GET  /v1/quotes/:symbol
// Query params:
//   - source: 'binance' | 'yahoo_finance' | 'polygon' | 'aggregate'
//   - fields: 'price,bid,ask,volume_24h' (default all)
//   - timeout: 5000 (ms, default 5000)
// Response: { symbol, price, bid, ask, sources: [...] }

GET  /v1/quotes/batch?symbols=BTCUSDT,ETHUSDT,AAPL
// Response: { BTCUSDT: {...}, ETHUSDT: {...}, AAPL: {...} }

GET  /v1/quotes/:symbol/history?start=2024-01-01&end=2024-01-31&interval=1h
// Response: [{ time, open, high, low, close, volume }]


// BARS (OHLCV)
GET  /v1/bars/:symbol?timeframe=1m&start=2024-01-20&end=2024-01-21&limit=1000
// timeframes: 1m, 5m, 15m, 1h, 4h, 1d, 1w
// Response: {
//   symbol: "BTCUSDT",
//   timeframe: "1m",
//   bars: [
//     { time: "2024-01-20T00:00:00Z", open: 92300, high: 92400, low: 92250, close: 92350, volume: 123.45 },
//     ...
//   ]
// }


// ORDER BOOK
GET  /v1/orderbook/:symbol?levels=10
// Response: {
//   symbol: "BTCUSDT",
//   bids: [[92300.50, 1.5], [92300.00, 2.3], ...],
//   asks: [[92301.00, 1.2], [92301.50, 3.4], ...],
//   spread: 0.50,
//   spread_pct: 0.0054,
//   timestamp: "2024-01-20T05:00:00Z"
// }


// TRADES
GET  /v1/trades/:symbol?limit=100&start=2024-01-20T04:00:00Z
// Response: {
//   trades: [
//     { time: "...", price: 92300.50, size: 1.5, side: "BUY" },
//     ...
//   ]
// }


// MARKET STATUS
GET  /v1/market/status
// Response: {
//   status: "open", // 'open', 'closed', 'pre-market', 'after-hours'
//   next_open: "2024-01-20T09:30:00Z",
//   next_close: "2024-01-20T16:00:00Z",
//   exchanges: {
//     binance: { status: "open", latency_ms: 45 },
//     nyse: { status: "closed", open_time: "09:30", close_time: "16:00" }
//   }
// }


// INSTRUMENT SEARCH
GET  /v1/instruments/search?q=BTC&type=CRYPTO&limit=10
// Response: {
//   instruments: [
//     { symbol: "BTCUSDT", name: "Bitcoin", type: "CRYPTO", exchange: "binance" },
//     ...
//   ]
// }


// CORPORATE ACTIONS
GET  /v1/instruments/:symbol/actions?type=DIVIDEND&start=2023-01-01
// Response: {
//   actions: [
//     { type: "DIVIDEND", ex_date: "2024-03-15", amount: 0.92 },
//     ...
//   ]
// }


// DATA QUALITY METRICS
GET  /v1/metrics/quality?symbol=BTCUSDT&source=binance&period=1h
// Response: {
//   symbol: "BTCUSDT",
//   source: "binance",
//   period: "1h",
//   metrics: {
//     success_rate: 0.9987,
//     avg_latency_ms: 45,
//     p99_latency_ms: 120,
//     completeness_score: 95,
//     accuracy_score: 98
//   }
// }
```

### WebSocket API

```typescript
// Connect
ws://localhost:3002/ws

// Subscribe to quotes
{
  "action": "subscribe",
  "channel": "quotes",
  "symbols": ["BTCUSDT", "ETHUSDT", "AAPL"]
}

// Server pushes real-time updates
{
  "channel": "quotes",
  "data": {
    "symbol": "BTCUSDT",
    "price": 92300.50,
    "bid": 92300.00,
    "ask": 92301.00,
    "volume_24h": 1234567.89,
    "change_24h": -250.00,
    "change_pct_24h": -0.27,
    "timestamp": "2024-01-20T05:00:00.123Z"
  }
}

// Subscribe to order book updates
{
  "action": "subscribe",
  "channel": "orderbook",
  "symbol": "BTCUSDT",
  "levels": 10
}

// Server pushes order book snapshots
{
  "channel": "orderbook",
  "data": {
    "symbol": "BTCUSDT",
    "bids": [[92300.50, 1.5], [92300.00, 2.3], ...],
    "asks": [[92301.00, 1.2], [92301.50, 3.4], ...],
    "timestamp": "2024-01-20T05:00:00.123Z"
  }
}

// Subscribe to trades
{
  "action": "subscribe",
  "channel": "trades",
  "symbol": "BTCUSDT"
}

// Server pushes individual trades
{
  "channel": "trades",
  "data": {
    "symbol": "BTCUSDT",
    "price": 92300.50,
    "size": 1.5,
    "side": "BUY",
    "timestamp": "2024-01-20T05:00:00.123Z"
  }
}
```

---

## Data Flow

### 1. Real-Time Quote Ingestion

```
Binance WebSocket → Source Adapter → Normalization → Quality Check → Database
                                                                   ↓
                                                             Aggregation Engine
                                                                   ↓
                                                             WebSocket Broadcast
```

### 2. Multi-Source Aggregation

```typescript
// Example: BTCUSDT from 3 sources
{
  sources: {
    binance: { price: 92300.50, bid: 92300.00, ask: 92301.00, quality: 95 },
    yahoo: { price: 92301.20, bid: null, ask: null, quality: 85 },
    polygon: { price: 92300.80, bid: 92300.30, ask: 92301.30, quality: 90 }
  },
  aggregated: {
    price: 92300.83, // Quality-weighted average
    min: 92300.50,
    max: 92301.20,
    spread: 0.70,
    best_bid: 92300.30,
    best_ask: 92301.00,
    confidence: 0.93 // Based on source agreement
  }
}
```

---

## Implementation Phases

### Phase 1: Database & Core Storage (Week 1)
- [ ] Create database migration with all tables
- [ ] Set up TimescaleDB hypertables
- [ ] Configure retention policies
- [ ] Create indexes for performance

### Phase 2: Data Ingestion (Week 2)
- [ ] Source adapters for Binance, Yahoo, Polygon
- [ ] Real-time WebSocket connections
- [ ] Normalization layer
- [ ] Quality scoring system

### Phase 3: Aggregation Engine (Week 3)
- [ ] Multi-source quote comparison
- [ ] Quality-weighted pricing
- [ ] Arbitrage detection
- [ ] Source reliability tracking

### Phase 4: API Layer (Week 4)
- [ ] REST API endpoints
- [ ] WebSocket streaming
- [ ] GraphQL schema (optional)
- [ ] API authentication

### Phase 5: Advanced Features (Week 5+)
- [ ] Order book aggregation
- [ ] Trade streaming
- [ ] Corporate actions tracking
- [ ] Backtesting data export

---

## Performance Optimization

### Database Optimizations
1. **Partitioning**: TimescaleDB chunks by day/week/month
2. **Compression**: Columnar compression for old data
3. **Continuous Aggregates**: Pre-computed OHLCV views
4. **Materialized Views**: Fast access to aggregated quotes

### API Optimizations
1. **Response Caching**: Redis for recent queries
2. **Batch Processing**: Aggregate multiple symbols in one query
3. **Connection Pooling**: PgBouncer for high concurrency
4. **Query Optimization**: Use materialized views for common queries

### Monitoring
1. **Data Freshness**: Track age of latest data per source
2. **Success Rates**: Monitor API success/failure rates
3. **Latency**: Track time from source to database
4. **Storage**: Monitor disk usage and retention

---

## Next Steps

1. **Review this architecture** - Does it meet your requirements?
2. **Prioritize features** - What to build first?
3. **Set up development environment** - Database, APIs
4. **Start implementation** - Begin with Phase 1

Would you like me to start implementing this design?

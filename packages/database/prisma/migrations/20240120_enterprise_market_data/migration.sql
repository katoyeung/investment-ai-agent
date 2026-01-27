-- Enterprise Market Data Platform Migration
-- Creates comprehensive market data infrastructure for multi-source aggregation,
-- historical storage, and real-time data serving

-- ============================================================================
-- 1. INSTRUMENTS TABLE (Master list of all tradable assets)
-- ============================================================================
CREATE TABLE IF NOT EXISTS instruments (
  id SERIAL PRIMARY KEY,
  symbol VARCHAR(50) NOT NULL,
  name VARCHAR(255),
  type VARCHAR(20) NOT NULL CHECK (type IN ('CRYPTO', 'STOCK', 'ETF', 'FOREX', 'FUTURE', 'OPTION', 'INDEX', 'MUTUAL_FUND')),
  exchange VARCHAR(50) NOT NULL,
  base_currency VARCHAR(10),
  quote_currency VARCHAR(10),
  sector VARCHAR(100),
  industry VARCHAR(100),
  market_cap BIGINT,
  is_active BOOLEAN DEFAULT true,
  listing_date DATE,
  delisting_date DATE,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_symbol_exchange UNIQUE(symbol, exchange)
);

-- Indexes for instrument lookups
CREATE INDEX IF NOT EXISTS idx_instruments_symbol ON instruments(symbol);
CREATE INDEX IF NOT EXISTS idx_instruments_type ON instruments(type);
CREATE INDEX IF NOT EXISTS idx_instruments_exchange ON instruments(exchange);
CREATE INDEX IF NOT EXISTS idx_instruments_active ON instruments(is_active);
CREATE INDEX IF NOT EXISTS idx_instruments_sector ON instruments(sector);

-- Create TimescaleDB hypertable (for time-based partitioning if needed)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'instruments') THEN
    PERFORM create_hypertable('instruments', 'created_at', if_not_exists => TRUE);
  END IF;
END $$;

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_instruments_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_instruments_updated_at
BEFORE UPDATE ON instruments
FOR EACH ROW
EXECUTE FUNCTION update_instruments_updated_at();


-- ============================================================================
-- 2. REAL-TIME QUOTES TABLE (Tick-level data)
-- ============================================================================
CREATE TABLE IF NOT EXISTS quotes (
  time TIMESTAMPTZ NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id) ON DELETE CASCADE,
  source VARCHAR(50) NOT NULL CHECK (source IN ('binance', 'yahoo_finance', 'polygon', 'alpha_vantage', 'coingecko')),
  price NUMERIC(20, 8) NOT NULL,
  bid_price NUMERIC(20, 8),
  ask_price NUMERIC(20, 8),
  bid_size NUMERIC(20, 8),
  ask_size NUMERIC(20, 8),
  volume_24h NUMERIC(20, 2),
  change_24h NUMERIC(20, 8),
  change_pct_24h NUMERIC(10, 4),
  quality_score INTEGER CHECK (quality_score BETWEEN 0 AND 100),
  latency_ms INTEGER,
  metadata JSONB DEFAULT '{}'::jsonb,
  PRIMARY KEY (time, instrument_id, source)
);

-- Indexes for quote queries
CREATE INDEX IF NOT EXISTS idx_quotes_instrument_time ON quotes(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_source_time ON quotes(source, time DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_time ON quotes(time DESC);

-- Convert to hypertable for efficient time-series queries
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'quotes') THEN
    PERFORM create_hypertable('quotes', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '1 day');
  END IF;
END $$;

-- ============================================================================
-- 3. OHLCV BARS TABLES (Aggregated candlestick data)
-- ============================================================================

-- Base table structure for all timeframes
CREATE TABLE IF NOT EXISTS bars_1m (
  time TIMESTAMPTZ NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id) ON DELETE CASCADE,
  source VARCHAR(50) NOT NULL,
  open NUMERIC(20, 8) NOT NULL,
  high NUMERIC(20, 8) NOT NULL,
  low NUMERIC(20, 8) NOT NULL,
  close NUMERIC(20, 8) NOT NULL,
  volume NUMERIC(20, 2) NOT NULL,
  vwap NUMERIC(20, 8),
  trades_count INTEGER,
  metadata JSONB DEFAULT '{}'::jsonb,
  PRIMARY KEY (time, instrument_id, source)
);

CREATE INDEX IF NOT EXISTS idx_bars_1m_instrument_time ON bars_1m(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_bars_1m_time ON bars_1m(time DESC);

-- Create hypertable for 1-minute bars
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'bars_1m') THEN
    PERFORM create_hypertable('bars_1m', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '1 day');
  END IF;
END $$;

-- Create other timeframes by inheriting from 1m
CREATE TABLE IF NOT EXISTS bars_5m (LIKE bars_1m INCLUDING ALL);
CREATE TABLE IF NOT EXISTS bars_15m (LIKE bars_1m INCLUDING ALL);
CREATE TABLE IF NOT EXISTS bars_1h (LIKE bars_1m INCLUDING ALL);
CREATE TABLE IF NOT EXISTS bars_4h (LIKE bars_1m INCLUDING ALL);
CREATE TABLE IF NOT EXISTS bars_1d (LIKE bars_1m INCLUDING ALL);
CREATE TABLE IF NOT EXISTS bars_1w (LIKE bars_1m INCLUDING ALL);

-- Indexes for other timeframes
CREATE INDEX IF NOT EXISTS idx_bars_5m_instrument_time ON bars_5m(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_bars_15m_instrument_time ON bars_15m(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_bars_1h_instrument_time ON bars_1h(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_bars_4h_instrument_time ON bars_4h(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_bars_1d_instrument_time ON bars_1d(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_bars_1w_instrument_time ON bars_1w(instrument_id, time DESC);

-- Convert to hypertables
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'bars_5m') THEN
    PERFORM create_hypertable('bars_5m', 'time', if_not_exists => TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'bars_15m') THEN
    PERFORM create_hypertable('bars_15m', 'time', if_not_exists => TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'bars_1h') THEN
    PERFORM create_hypertable('bars_1h', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '1 week');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'bars_4h') THEN
    PERFORM create_hypertable('bars_4h', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '1 month');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'bars_1d') THEN
    PERFORM create_hypertable('bars_1d', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '1 year');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'bars_1w') THEN
    PERFORM create_hypertable('bars_1w', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '5 years');
  END IF;
END $$;


-- ============================================================================
-- 4. ORDER BOOK SNAPSHOTS TABLE (L2 market depth)
-- ============================================================================
CREATE TABLE IF NOT EXISTS order_book_snapshots (
  time TIMESTAMPTZ NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id) ON DELETE CASCADE,
  source VARCHAR(50) NOT NULL,
  bids JSONB NOT NULL, -- [{"price": "92300.50", "size": "1.5"}, ...]
  asks JSONB NOT NULL,
  bid_levels INTEGER,
  ask_levels INTEGER,
  spread NUMERIC(20, 8),
  spread_pct NUMERIC(10, 6),
  total_bid_volume NUMERIC(20, 8),
  total_ask_volume NUMERIC(20, 8),
  metadata JSONB DEFAULT '{}'::jsonb,
  PRIMARY KEY (time, instrument_id, source)
);

CREATE INDEX IF NOT EXISTS idx_orderbook_instrument_time ON order_book_snapshots(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_orderbook_source_time ON order_book_snapshots(source, time DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'order_book_snapshots') THEN
    PERFORM create_hypertable('order_book_snapshots', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '1 hour');
  END IF;
END $$;


-- ============================================================================
-- 5. TRADES TABLE (Tick-by-tick execution data)
-- ============================================================================
CREATE TABLE IF NOT EXISTS trades (
  time TIMESTAMPTZ NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id) ON DELETE CASCADE,
  source VARCHAR(50) NOT NULL,
  trade_id VARCHAR(100),
  price NUMERIC(20, 8) NOT NULL,
  size NUMERIC(20, 8) NOT NULL,
  side VARCHAR(4) CHECK (side IN ('BUY', 'SELL')),
  is_buyer_maker BOOLEAN,
  metadata JSONB DEFAULT '{}'::jsonb,
  PRIMARY KEY (time, instrument_id, source, trade_id)
);

CREATE INDEX IF NOT EXISTS idx_trades_instrument_time ON trades(instrument_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_trades_price ON trades(instrument_id, price);
CREATE INDEX IF NOT EXISTS idx_trades_time ON trades(time DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'trades') THEN
    PERFORM create_hypertable('trades', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '1 day');
  END IF;
END $$;


-- ============================================================================
-- 6. CORPORATE ACTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS corporate_actions (
  id SERIAL PRIMARY KEY,
  instrument_id INTEGER REFERENCES instruments(id) ON DELETE CASCADE,
  action_type VARCHAR(20) NOT NULL CHECK (action_type IN ('DIVIDEND', 'SPLIT', 'MERGER', 'SPINOFF', 'EARNINGS', 'BUYBACK', 'DIVIDEND_REINVESTMENT')),
  declaration_date DATE,
  ex_date DATE,
  record_date DATE,
  payment_date DATE,
  ratio NUMERIC(10, 6),
  amount NUMERIC(20, 8),
  metadata JSONB DEFAULT '{}'::jsonb,
  source VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_corp_actions_instrument ON corporate_actions(instrument_id, ex_date DESC);
CREATE INDEX IF NOT EXISTS idx_corp_actions_type ON corporate_actions(action_type);
CREATE INDEX IF NOT EXISTS idx_corp_actions_ex_date ON corporate_actions(ex_date);

-- Trigger to update updated_at
CREATE OR REPLACE FUNCTION update_corp_actions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_corp_actions_updated_at
BEFORE UPDATE ON corporate_actions
FOR EACH ROW
EXECUTE FUNCTION update_corp_actions_updated_at();


-- ============================================================================
-- 7. DATA SOURCE METRICS TABLE (Quality tracking)
-- ============================================================================
CREATE TABLE IF NOT EXISTS data_source_metrics (
  time TIMESTAMPTZ NOT NULL,
  source VARCHAR(50) NOT NULL,
  instrument_id INTEGER REFERENCES instruments(id) ON DELETE CASCADE,
  -- Latency metrics
  avg_latency_ms INTEGER,
  p95_latency_ms INTEGER,
  p99_latency_ms INTEGER,
  -- Reliability metrics
  success_rate NUMERIC(5, 4) CHECK (success_rate BETWEEN 0 AND 1),
  error_count INTEGER,
  timeout_count INTEGER,
  -- Data quality metrics
  staleness_ms INTEGER,
  completeness_score INTEGER CHECK (completeness_score BETWEEN 0 AND 100),
  accuracy_score INTEGER CHECK (accuracy_score BETWEEN 0 AND 100),
  metadata JSONB DEFAULT '{}'::jsonb,
  PRIMARY KEY (time, source, instrument_id)
);

CREATE INDEX IF NOT EXISTS idx_metrics_source_time ON data_source_metrics(source, time DESC);
CREATE INDEX IF NOT EXISTS idx_metrics_instrument_time ON data_source_metrics(instrument_id, time DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'data_source_metrics') THEN
    PERFORM create_hypertable('data_source_metrics', 'time', if_not_exists => TRUE,
      chunk_time_interval => INTERVAL '1 day');
  END IF;
END $$;


-- ============================================================================
-- 8. AGGREGATED QUOTES MATERIALIZED VIEW (Multi-source combined view)
-- ============================================================================
CREATE MATERIALIZED VIEW IF NOT EXISTS aggregated_quotes AS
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
    THEN (bid_price + ask_price) / 2.0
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
  -- Arbitrage opportunity
  MAX(price) - MIN(price) AS arbitrage_spread,
  (MAX(price) - MIN(price)) / NULLIF(MIN(price), 0) * 100 AS arbitrage_spread_pct
FROM quotes
WHERE time > NOW() - INTERVAL '1 minute'
GROUP BY time, instrument_id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_aggregated_quotes_time ON aggregated_quotes(time DESC, instrument_id);


-- ============================================================================
-- RETENTION POLICIES (Data aging)
-- ============================================================================

-- Drop old data based on retention policy

-- Keep tick data for 7 days
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'quotes') THEN
    SELECT add_retention_policy('quotes', INTERVAL '7 days', if_not_exists => TRUE);
  END IF;
END $$;

-- Keep 1-minute bars for 30 days
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'bars_1m') THEN
    SELECT add_retention_policy('bars_1m', INTERVAL '30 days', if_not_exists => TRUE);
  END IF;
END $$;

-- Keep 5-minute bars for 6 months
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'bars_5m') THEN
    SELECT add_retention_policy('bars_5m', INTERVAL '6 months', if_not_exists => TRUE);
  END IF;
END $$;

-- Keep 15-minute bars for 1 year
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'bars_15m') THEN
    SELECT add_retention_policy('bars_15m', INTERVAL '1 year', if_not_exists => TRUE);
  END IF;
END $$;

-- Keep hourly bars for 5 years
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'bars_1h') THEN
    SELECT add_retention_policy('bars_1h', INTERVAL '5 years', if_not_exists => TRUE);
  END IF;
END $$;

-- Keep 4-hour bars for 5 years
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'bars_4h') THEN
    SELECT add_retention_policy('bars_4h', INTERVAL '5 years', if_not_exists => TRUE);
  END IF;
END $$;

-- Keep daily and weekly bars forever (no retention policy)
-- (don't add retention policy for bars_1d, bars_1w)

-- Keep order book for 1 day
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'order_book_snapshots') THEN
    SELECT add_retention_policy('order_book_snapshots', INTERVAL '1 day', if_not_exists => TRUE);
  END IF;
END $$;

-- Keep trades for 30 days
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'trades') THEN
    SELECT add_retention_policy('trades', INTERVAL '30 days', if_not_exists => TRUE);
  END IF;
END $$;

-- Keep source metrics for 1 year
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM timescaledb_information.tables WHERE table_name = 'data_source_metrics') THEN
    SELECT add_retention_policy('data_source_metrics', INTERVAL '1 year', if_not_exists => TRUE);
  END IF;
END $$;


-- ============================================================================
-- CONTINUOUS AGGREGATES (Pre-computed OHLCV for faster queries)
-- ============================================================================

-- Create continuous aggregate for 5-minute bars from 1-minute data
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.continuous_aggregates WHERE view_name = 'bars_5m_ca') THEN
    PERFORM create_continuous_aggregate(
      'bars_5m_ca',
      'SELECT
         time_bucket('5 minutes', time) AS time,
         instrument_id,
         source,
         FIRST(open, time) AS open,
         MAX(high) AS high,
         MIN(low) AS low,
         LAST(close, time) AS close,
         SUM(volume) AS volume,
         AVG(vwap) AS vwap,
         SUM(trades_count) AS trades_count
       FROM bars_1m
       GROUP BY time_bucket('5 minutes', time), instrument_id, source',
      if_not_exists => TRUE
    );
  END IF;
END $$;

-- Create continuous aggregate for 1-hour bars from 5-minute data
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.continuous_aggregates WHERE view_name = 'bars_1h_ca') THEN
    PERFORM create_continuous_aggregate(
      'bars_1h_ca',
      'SELECT
         time_bucket('1 hour', time) AS time,
         instrument_id,
         source,
         FIRST(open, time) AS open,
         MAX(high) AS high,
         MIN(low) AS low,
         LAST(close, time) AS close,
         SUM(volume) AS volume,
         AVG(vwap) AS vwap,
         SUM(trades_count) AS trades_count
       FROM bars_5m
       GROUP BY time_bucket('1 hour', time), instrument_id, source',
      if_not_exists => TRUE
    );
  END IF;
END $$;

-- Create continuous aggregate for daily bars from hourly data
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.continuous_aggregates WHERE view_name = 'bars_1d_ca') THEN
    PERFORM create_continuous_aggregate(
      'bars_1d_ca',
      'SELECT
         time_bucket('1 day', time) AS time,
         instrument_id,
         source,
         FIRST(open, time) AS open,
         MAX(high) AS high,
         MIN(low) AS low,
         LAST(close, time) AS close,
         SUM(volume) AS volume,
         AVG(vwap) AS vwap,
         SUM(trades_count) AS trades_count
       FROM bars_1h
       GROUP BY time_bucket('1 day', time), instrument_id, source',
      if_not_exists => TRUE
    );
  END IF;
END $$;


-- ============================================================================
-- FUNCTIONS FOR COMMON OPERATIONS
-- ============================================================================

-- Function to get latest aggregated quote for an instrument
CREATE OR REPLACE FUNCTION get_latest_quote(p_instrument_id INTEGER)
RETURNS TABLE (
  time TIMESTAMPTZ,
  avg_price NUMERIC,
  min_price NUMERIC,
  max_price NUMERIC,
  mid_price NUMERIC,
  best_bid NUMERIC,
  best_ask NUMERIC,
  source_count BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    time,
    avg_price,
    min_price,
    max_price,
    mid_price,
    best_bid,
    best_ask,
    source_count
  FROM aggregated_quotes
  WHERE instrument_id = p_instrument_id
  ORDER BY time DESC
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- Function to get OHLCV bars for a timeframe
CREATE OR REPLACE FUNCTION get_bars(
  p_instrument_id INTEGER,
  p_timeframe VARCHAR,
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ,
  p_limit INTEGER DEFAULT 1000
)
RETURNS TABLE (
  time TIMESTAMPTZ,
  open NUMERIC,
  high NUMERIC,
  low NUMERIC,
  close NUMERIC,
  volume NUMERIC
) AS $$
DECLARE
  table_name TEXT;
BEGIN
  -- Determine which table to query based on timeframe
  table_name := 'bars_' || p_timeframe;

  RETURN QUERY EXECUTE format(
    'SELECT time, open, high, low, close, volume
     FROM %I
     WHERE instrument_id = $1
       AND time >= $2
       AND time <= $3
     ORDER BY time DESC
     LIMIT $4',
    table_name, p_instrument_id, p_start, p_end, p_limit
  );
END;
$$ LANGUAGE plpgsql;


-- ============================================================================
-- SEED INITIAL INSTRUMENT DATA
-- ============================================================================

-- Insert common crypto instruments
INSERT INTO instruments (symbol, name, type, exchange, base_currency, quote_currency, sector, is_active)
VALUES
  ('BTCUSDT', 'Bitcoin TetherUS', 'CRYPTO', 'binance', 'BTC', 'USDT', 'Cryptocurrency', true),
  ('ETHUSDT', 'Ethereum TetherUS', 'CRYPTO', 'binance', 'ETH', 'USDT', 'Cryptocurrency', true),
  ('BNBUSDT', 'Binance Coin TetherUS', 'CRYPTO', 'binance', 'BNB', 'USDT', 'Cryptocurrency', true),
  ('SOLUSDT', 'Solana TetherUS', 'CRYPTO', 'binance', 'SOL', 'USDT', 'Cryptocurrency', true),
  ('ADAUSDT', 'Cardano TetherUS', 'CRYPTO', 'binance', 'ADA', 'USDT', 'Cryptocurrency', true),
  ('XRPUSDT', 'XRP TetherUS', 'CRYPTO', 'binance', 'XRP', 'USDT', 'Cryptocurrency', true),
  ('DOGEUSDT', 'Dogecoin TetherUS', 'CRYPTO', 'binance', 'DOGE', 'USDT', 'Cryptocurrency', true)
ON CONFLICT (symbol, exchange) DO NOTHING;

-- Insert common stock instruments
INSERT INTO instruments (symbol, name, type, exchange, sector, industry, is_active)
VALUES
  ('AAPL', 'Apple Inc.', 'STOCK', 'yahoo_finance', 'Technology', 'Consumer Electronics', true),
  ('MSFT', 'Microsoft Corporation', 'STOCK', 'yahoo_finance', 'Technology', 'Software', true),
  ('GOOGL', 'Alphabet Inc.', 'STOCK', 'yahoo_finance', 'Technology', 'Internet Services', true),
  ('AMZN', 'Amazon.com Inc.', 'STOCK', 'yahoo_finance', 'Consumer Cyclical', 'Internet Retail', true),
  ('TSLA', 'Tesla Inc.', 'STOCK', 'yahoo_finance', 'Consumer Cyclical', 'Auto Manufacturers', true),
  ('NVDA', 'NVIDIA Corporation', 'STOCK', 'yahoo_finance', 'Technology', 'Semiconductors', true),
  ('META', 'Meta Platforms Inc.', 'STOCK', 'yahoo_finance', 'Technology', 'Internet Services', true),
  ('INTC', 'Intel Corporation', 'STOCK', 'yahoo_finance', 'Technology', 'Semiconductors', true)
ON CONFLICT (symbol, exchange) DO NOTHING;

-- Insert ETF instruments
INSERT INTO instruments (symbol, name, type, exchange, sector, is_active)
VALUES
  ('SPY', 'SPDR S&P 500 ETF Trust', 'ETF', 'yahoo_finance', 'Large Cap', true),
  ('QQQ', 'Invesco QQQ Trust', 'ETF', 'yahoo_finance', 'Large Cap', true),
  ('IWM', 'iShares Russell 2000 ETF', 'ETF', 'yahoo_finance', 'Small Cap', true),
  ('VTI', 'Vanguard Total Stock Market ETF', 'ETF', 'yahoo_finance', 'Large Cap', true)
ON CONFLICT (symbol, exchange) DO NOTHING;


-- ============================================================================
-- GRANT PERMISSIONS
-- ============================================================================
-- Grant necessary permissions to the database user
-- (Adjust username as needed)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
    -- All tables are owned by postgres, no grants needed
    NULL;
  END IF;
END $$;


-- ============================================================================
-- REFRESH MATERIALIZED VIEW
-- ============================================================================
-- Initial refresh and set up auto-refresh
REFRESH MATERIALIZED VIEW CONCURRENTLY aggregated_quotes;

-- Set up refresh every minute
ALTER MATERIALIZED VIEW aggregated_quotes SET (timescaledb.materialized_view_with_refresh = '1m');


-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
-- Enterprise market data platform database schema created successfully.
-- Tables: 8 (instruments, quotes, bars_1m through bars_1w, order_book_snapshots, trades, corporate_actions, data_source_metrics)
-- Hypertables: All time-series tables converted to TimescaleDB hypertables
-- Retention policies: Configured for optimal storage
-- Continuous aggregates: Created for faster queries
-- Views: Aggregated quotes materialized view
-- Functions: Helper functions for common operations

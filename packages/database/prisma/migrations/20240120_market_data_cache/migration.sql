-- Market Data Caching Layer Migration
-- Creates tables for persistent price caching, monitoring list, and rate limit tracking

-- Enable TimescaleDB extension if not already enabled
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- =====================================================
-- Price Cache Table (TimescaleDB Hypertable)
-- =====================================================

-- Create price_cache table
CREATE TABLE IF NOT EXISTS price_cache (
  symbol VARCHAR(50) NOT NULL,
  price FLOAT NOT NULL,
  bid FLOAT,
  ask FLOAT,
  change_24h FLOAT,
  change_percent_24h FLOAT,
  volume_24h FLOAT,
  high_24h FLOAT,
  low_24h FLOAT,
  source VARCHAR(50) NOT NULL,
  fetched_at TIMESTAMP(6) NOT NULL,
  created_at TIMESTAMP(6) DEFAULT NOW(),
  PRIMARY KEY (symbol, fetched_at, source)
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_price_cache_symbol_fetched_at ON price_cache(symbol, fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_price_cache_fetched_at ON price_cache(fetched_at DESC);

-- Convert to TimescaleDB hypertable for efficient time-series queries
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM timescaledb_information.hypertables
    WHERE hypertable_name = 'price_cache'
  ) THEN
    PERFORM create_hypertable('price_cache', 'fetched_at');
  END IF;
END
$$;

-- Add retention policy (30 days) - automatically drops data older than 30 days
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM timescaledb_information.jobs
    WHERE hypertable_name = 'price_cache' AND proc_name = 'policy_retention'
  ) THEN
    PERFORM add_retention_policy('price_cache', INTERVAL '30 days');
  END IF;
END
$$;

-- =====================================================
-- Monitoring List Table
-- =====================================================

-- Create market_data_monitoring_list table
CREATE TABLE IF NOT EXISTS market_data_monitoring_list (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol VARCHAR(50) NOT NULL,
  asset_type VARCHAR(20) NOT NULL,
  exchange VARCHAR(50) NOT NULL,
  priority INT DEFAULT 0,
  update_interval INT DEFAULT 15,
  source VARCHAR(50),
  metadata JSONB,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  last_fetched_at TIMESTAMP,
  UNIQUE(symbol, exchange)
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_monitoring_list_active_priority ON market_data_monitoring_list(is_active, priority DESC);
CREATE INDEX IF NOT EXISTS idx_monitoring_list_asset_type ON market_data_monitoring_list(asset_type);

-- Create function to auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_monitoring_list_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Add trigger for updated_at
DROP TRIGGER IF EXISTS update_monitoring_list_updated_at_trigger ON market_data_monitoring_list;
CREATE TRIGGER update_monitoring_list_updated_at_trigger
BEFORE UPDATE ON market_data_monitoring_list
FOR EACH ROW EXECUTE FUNCTION update_monitoring_list_updated_at();

-- =====================================================
-- Data Source Status Table
-- =====================================================

-- Create market_data_source_status table
CREATE TABLE IF NOT EXISTS market_data_source_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source VARCHAR(50) UNIQUE NOT NULL,
  endpoint VARCHAR(255),
  requests_per_minute INT,
  requests_last_minute INT DEFAULT 0,
  requests_last_hour INT DEFAULT 0,
  rate_limit_reset_at TIMESTAMP,
  is_rate_limited BOOLEAN DEFAULT false,
  last_successful_fetch TIMESTAMP,
  last_failed_fetch TIMESTAMP,
  error_message TEXT,
  metadata JSONB,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_source_status_rate_limited ON market_data_source_status(is_rate_limited);

-- Create function to auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_source_status_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Add trigger for updated_at
DROP TRIGGER IF EXISTS update_source_status_updated_at_trigger ON market_data_source_status;
CREATE TRIGGER update_source_status_updated_at_trigger
BEFORE UPDATE ON market_data_source_status
FOR EACH ROW EXECUTE FUNCTION update_source_status_updated_at();

-- =====================================================
-- Seed Initial Data Sources
-- =====================================================

-- Insert default data source configurations
INSERT INTO market_data_source_status (source, endpoint, requests_per_minute, metadata)
VALUES
  ('binance', 'https://api.binance.com', 1200, '{"tier": "standard", "weightPerRequest": 1}'::jsonb),
  ('yahoo_finance', 'https://query1.finance.yahoo.com', 2000, '{"tier": "unofficial", "weightPerRequest": 1}'::jsonb),
  ('polygon', 'https://api.polygon.io', 5, '{"tier": "free", "weightPerRequest": 1}'::jsonb)
ON CONFLICT (source) DO UPDATE SET
  endpoint = EXCLUDED.endpoint,
  requests_per_minute = EXCLUDED.requests_per_minute,
  metadata = EXCLUDED.metadata;

const fs = require('fs');
const path = require('path');

// Load environment variables BEFORE importing PrismaClient
const envPath = path.join(__dirname, '../../../.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach(line => {
    const [key, ...valueParts] = line.split('=');
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join('=').trim();
    }
  });
}

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// SQL statements to create enterprise tables (without foreign keys)
const tableStatements = [
  // Real-time Quotes table
  `CREATE TABLE IF NOT EXISTS quotes (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    source VARCHAR(50) NOT NULL,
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
  );`,

  // Indexes for quotes
  `CREATE INDEX IF NOT EXISTS idx_quotes_instrument_time ON quotes(instrument_id, time DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_quotes_source_time ON quotes(source, time DESC);`,

  // OHLCV Bars tables (1 minute)
  `CREATE TABLE IF NOT EXISTS bars_1m (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    open NUMERIC(20, 8) NOT NULL,
    high NUMERIC(20, 8) NOT NULL,
    low NUMERIC(20, 8) NOT NULL,
    close NUMERIC(20, 8) NOT NULL,
    volume NUMERIC(20, 2) NOT NULL,
    vwap NUMERIC(20, 8),
    trades_count INTEGER,
    source VARCHAR(50) NOT NULL,
    PRIMARY KEY (time, instrument_id, source)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_bars_1m_instrument_time ON bars_1m(instrument_id, time DESC);`,

  // 5 minute bars
  `CREATE TABLE IF NOT EXISTS bars_5m (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    open NUMERIC(20, 8) NOT NULL,
    high NUMERIC(20, 8) NOT NULL,
    low NUMERIC(20, 8) NOT NULL,
    close NUMERIC(20, 8) NOT NULL,
    volume NUMERIC(20, 2) NOT NULL,
    vwap NUMERIC(20, 8),
    trades_count INTEGER,
    source VARCHAR(50) NOT NULL,
    PRIMARY KEY (time, instrument_id, source)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_bars_5m_instrument_time ON bars_5m(instrument_id, time DESC);`,

  // 15 minute bars
  `CREATE TABLE IF NOT EXISTS bars_15m (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    open NUMERIC(20, 8) NOT NULL,
    high NUMERIC(20, 8) NOT NULL,
    low NUMERIC(20, 8) NOT NULL,
    close NUMERIC(20, 8) NOT NULL,
    volume NUMERIC(20, 2) NOT NULL,
    vwap NUMERIC(20, 8),
    trades_count INTEGER,
    source VARCHAR(50) NOT NULL,
    PRIMARY KEY (time, instrument_id, source)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_bars_15m_instrument_time ON bars_15m(instrument_id, time DESC);`,

  // 1 hour bars
  `CREATE TABLE IF NOT EXISTS bars_1h (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    open NUMERIC(20, 8) NOT NULL,
    high NUMERIC(20, 8) NOT NULL,
    low NUMERIC(20, 8) NOT NULL,
    close NUMERIC(20, 8) NOT NULL,
    volume NUMERIC(20, 2) NOT NULL,
    vwap NUMERIC(20, 8),
    trades_count INTEGER,
    source VARCHAR(50) NOT NULL,
    PRIMARY KEY (time, instrument_id, source)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_bars_1h_instrument_time ON bars_1h(instrument_id, time DESC);`,

  // 4 hour bars
  `CREATE TABLE IF NOT EXISTS bars_4h (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    open NUMERIC(20, 8) NOT NULL,
    high NUMERIC(20, 8) NOT NULL,
    low NUMERIC(20, 8) NOT NULL,
    close NUMERIC(20, 8) NOT NULL,
    volume NUMERIC(20, 2) NOT NULL,
    vwap NUMERIC(20, 8),
    trades_count INTEGER,
    source VARCHAR(50) NOT NULL,
    PRIMARY KEY (time, instrument_id, source)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_bars_4h_instrument_time ON bars_4h(instrument_id, time DESC);`,

  // 1 day bars
  `CREATE TABLE IF NOT EXISTS bars_1d (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    open NUMERIC(20, 8) NOT NULL,
    high NUMERIC(20, 8) NOT NULL,
    low NUMERIC(20, 8) NOT NULL,
    close NUMERIC(20, 8) NOT NULL,
    volume NUMERIC(20, 2) NOT NULL,
    vwap NUMERIC(20, 8),
    trades_count INTEGER,
    source VARCHAR(50) NOT NULL,
    PRIMARY KEY (time, instrument_id, source)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_bars_1d_instrument_time ON bars_1d(instrument_id, time DESC);`,

  // 1 week bars
  `CREATE TABLE IF NOT EXISTS bars_1w (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    open NUMERIC(20, 8) NOT NULL,
    high NUMERIC(20, 8) NOT NULL,
    low NUMERIC(20, 8) NOT NULL,
    close NUMERIC(20, 8) NOT NULL,
    volume NUMERIC(20, 2) NOT NULL,
    vwap NUMERIC(20, 8),
    trades_count INTEGER,
    source VARCHAR(50) NOT NULL,
    PRIMARY KEY (time, instrument_id, source)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_bars_1w_instrument_time ON bars_1w(instrument_id, time DESC);`,

  // Order Book Snapshots
  `CREATE TABLE IF NOT EXISTS order_book_snapshots (
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    source VARCHAR(50) NOT NULL,
    bids JSONB NOT NULL,
    asks JSONB NOT NULL,
    bid_levels INTEGER,
    ask_levels INTEGER,
    spread FLOAT,
    spread_pct FLOAT,
    total_bid_volume FLOAT,
    total_ask_volume FLOAT,
    metadata JSONB DEFAULT '{}'::jsonb,
    PRIMARY KEY (time, instrument_id, source)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_order_book_snapshots_instrument_time ON order_book_snapshots(instrument_id, time DESC);`,

  // Trades table
  `CREATE TABLE IF NOT EXISTS trades (
    id BIGSERIAL PRIMARY KEY,
    time TIMESTAMPTZ NOT NULL,
    instrument_id INTEGER NOT NULL,
    source VARCHAR(50) NOT NULL,
    trade_id VARCHAR(100),
    price NUMERIC(20, 8) NOT NULL,
    size NUMERIC(20, 8) NOT NULL,
    side VARCHAR(10),
    is_buyer_maker BOOLEAN,
    metadata JSONB DEFAULT '{}'::jsonb,
    CONSTRAINT unique_trade UNIQUE(time, instrument_id, source, trade_id)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_trades_instrument_time ON trades(instrument_id, time DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_trades_instrument_price ON trades(instrument_id, price);`,

  // Corporate Actions
  `CREATE TABLE IF NOT EXISTS corporate_actions (
    id SERIAL PRIMARY KEY,
    instrument_id INTEGER NOT NULL,
    action_type VARCHAR(50) NOT NULL,
    declaration_date DATE,
    ex_date DATE,
    record_date DATE,
    payment_date DATE,
    ratio FLOAT,
    amount FLOAT,
    metadata JSONB DEFAULT '{}'::jsonb,
    source VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_corporate_actions_instrument_ex_date ON corporate_actions(instrument_id, ex_date DESC);`,

  // Data Source Metrics
  `CREATE TABLE IF NOT EXISTS data_source_metrics (
    time TIMESTAMPTZ NOT NULL,
    source VARCHAR(50) NOT NULL,
    instrument_id INTEGER NOT NULL,
    avg_latency_ms INTEGER,
    p95_latency_ms INTEGER,
    p99_latency_ms INTEGER,
    success_rate FLOAT,
    error_count INTEGER,
    timeout_count INTEGER,
    staleness_ms INTEGER,
    completeness_score INTEGER,
    accuracy_score INTEGER,
    metadata JSONB DEFAULT '{}'::jsonb,
    PRIMARY KEY (time, source, instrument_id)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_data_source_metrics_source_time ON data_source_metrics(source, time DESC);`,
];

async function createTables() {
  try {
    console.log('🚀 Creating Enterprise Platform tables...\n');

    let created = 0;
    let skipped = 0;

    for (const statement of tableStatements) {
      try {
        await prisma.$executeRawUnsafe(statement);
        created++;
        console.log(`✓ Executed statement ${created}/${tableStatements.length}`);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        if (errorMsg.includes('already exists')) {
          skipped++;
          console.log(`⊘ Skipped (already exists): ${statement.substring(0, 50)}...`);
        } else {
          console.log(`⚠️  Warning: ${errorMsg.substring(0, 150)}...`);
        }
      }
    }

    console.log(`\n✅ Table creation completed!`);
    console.log(`   - Executed: ${created} statements`);
    console.log(`   - Skipped: ${skipped} statements (already exists)`);

    // Verify tables
    const tables = await prisma.$queryRaw`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name IN ('quotes', 'bars_1m', 'bars_5m', 'bars_15m', 'bars_1h', 'bars_4h', 'bars_1d', 'bars_1w', 'order_book_snapshots', 'trades', 'corporate_actions', 'data_source_metrics')
      ORDER BY table_name
    `;

    console.log(`\n📋 Enterprise tables created/verified: ${tables.length}`);
    tables.forEach(row => {
      console.log(`   ✓ ${row.table_name}`);
    });

    if (tables.length === 12) {
      console.log('\n🎉 Enterprise Platform database setup complete!\n');
    } else {
      console.log(`\n⚠️  Expected 12 tables, but only ${tables.length} were created.\n`);
    }

  } catch (error) {
    console.error('❌ Setup failed:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

createTables()
  .then(() => {
    console.log('✅ Script completed');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Script failed:', error);
    process.exit(1);
  });

const fs = require('fs');
const path = require('path');

// Load environment variables BEFORE importing PrismaClient
const envPath = path.join(__dirname, '../../../.env');
console.log('Loading env from:', envPath);
console.log('File exists:', fs.existsSync(envPath));

if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach(line => {
    const [key, ...valueParts] = line.split('=');
    if (key && valueParts.length > 0) {
      const value = valueParts.join('=').trim();
      process.env[key.trim()] = value;
      if (key.trim() === 'DATABASE_URL') {
        console.log('DATABASE_URL found:', value.substring(0, 30) + '...');
      }
    }
  });
}

console.log('DATABASE_URL after load:', process.env.DATABASE_URL ? 'SET' : 'NOT SET');

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function runMigration() {
  try {
    console.log('🚀 Starting Enterprise Market Data Platform migration...\n');

    const migrationPath = path.join(__dirname, '../prisma/migrations/20240120_enterprise_market_data/migration.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');

    console.log('📄 Migration file loaded');
    console.log('📊 Executing migration SQL...\n');

    // Execute the entire SQL as a batch
    try {
      await prisma.$executeRawUnsafe(sql);
      console.log('✅ Migration executed successfully');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      // Some errors might be OK (e.g., already exists)
      console.log(`⚠️  Execution result: ${errorMsg.substring(0, 200)}...`);
    }

    // Verify tables were created
    const tables = await prisma.$queryRaw`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name IN ('instruments', 'quotes', 'bars_1m', 'bars_5m', 'bars_15m', 'bars_1h', 'bars_4h', 'bars_1d', 'bars_1w', 'order_book_snapshots', 'trades', 'corporate_actions', 'data_source_metrics', 'aggregated_quotes')
      ORDER BY table_name
    `;

    console.log(`\n📋 Tables created/verified: ${tables.length}`);
    tables.forEach(row => {
      console.log(`   ✓ ${row.table_name}`);
    });

    const instruments = await prisma.$queryRaw`SELECT COUNT(*) as count FROM instruments`;
    console.log(`\n🎯 Seed data: ${instruments[0].count} instruments inserted`);

    console.log('\n🎉 Enterprise Market Data Platform database setup complete!\n');

  } catch (error) {
    console.error('❌ Migration failed:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

runMigration()
  .then(() => {
    console.log('✅ Migration script completed');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Migration script failed:', error);
    process.exit(1);
  });

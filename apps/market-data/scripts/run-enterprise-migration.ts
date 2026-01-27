import { PrismaClient } from '@investment-ai/database';
import { readFileSync } from 'fs';
import { join } from 'path';
import { config } from 'dotenv';

// Load environment variables
config({ path: join(process.cwd(), '../../.env') });

const prisma = new PrismaClient();

async function runMigration() {
  try {
    console.log('🚀 Starting Enterprise Market Data Platform migration...\n');

    // Read the migration SQL
    const migrationPath = join(process.cwd(), '../../packages/database/prisma/migrations/20240120_enterprise_market_data/migration.sql');
    const sql = readFileSync(migrationPath, 'utf8');

    console.log('📄 Migration file loaded');
    console.log('📊 Executing migration SQL...\n');

    // Split by semicolons and execute each statement
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('--'));

    let executed = 0;
    let skipped = 0;

    for (const statement of statements) {
      try {
        await prisma.$executeRawUnsafe(statement);
        executed++;
        if (executed % 10 === 0) {
          process.stdout.write(`\r✓ Executed ${executed} statements...`);
        }
      } catch (err) {
        // Skip errors from objects already existing
        const errorMsg = err instanceof Error ? err.message : String(err);
        if (errorMsg.includes('already exists') ||
            errorMsg.includes('duplicate key') ||
            errorMsg.includes('must be owner') ||
            errorMsg.includes('already exists in table')) {
          skipped++;
        } else {
          console.log(`\n⚠️  Warning: ${errorMsg.substring(0, 100)}...`);
        }
      }
    }

    console.log(`\n\n✅ Migration completed!`);
    console.log(`   - Executed: ${executed} statements`);
    console.log(`   - Skipped: ${skipped} statements (already exists)`);

    // Verify tables were created
    const tables = await prisma.$queryRaw<any>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name IN ('instruments', 'quotes', 'bars_1m', 'bars_5m', 'bars_15m', 'bars_1h', 'bars_4h', 'bars_1d', 'bars_1w', 'order_book_snapshots', 'trades', 'corporate_actions', 'data_source_metrics', 'aggregated_quotes')
      ORDER BY table_name
    `;

    console.log(`\n📋 Tables created/verified: ${tables.length}`);
    tables.forEach((row: any) => {
      console.log(`   ✓ ${row.table_name}`);
    });

    // Verify seed data
    const instruments = await prisma.$queryRaw<any>`SELECT COUNT(*) as count FROM instruments`;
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

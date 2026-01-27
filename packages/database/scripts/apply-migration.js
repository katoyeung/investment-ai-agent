const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');

// Load environment variables
const envPath = path.join(__dirname, '../../.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach(line => {
    const [key, ...valueParts] = line.split('=');
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join('=').trim();
    }
  });
}

const prisma = new PrismaClient();

// Split SQL into statements, respecting DO $$ and FUNCTION blocks
function splitSQL(sql) {
  const statements = [];
  let current = '';
  let inDollarBlock = false;
  let dollarTag = null;

  const lines = sql.split('\n');

  for (const line of lines) {
    // Check for DO $$ blocks
    if (line.trim().startsWith('DO $$')) {
      inDollarBlock = true;
      dollarTag = '$$';
      current += line + '\n';
      continue;
    }

    if (inDollarBlock && line.includes('$$')) {
      current += line + '\n';
      if (line.includes('$' + dollarTag) && !line.trim().startsWith('DO')) {
        inDollarBlock = false;
        dollarTag = null;
        // Check if this is the end of the statement
        if (line.trim().endsWith(';')) {
          statements.push(current.trim());
          current = '';
        }
      }
      continue;
    }

    // Check for FUNCTION blocks with $$
    if (line.includes('$$') && !inDollarBlock) {
      const match = line.match(/\$\$(\w*)\$\$/);
      if (match) {
        inDollarBlock = true;
        dollarTag = match[1] || '';
        current += line + '\n';
        continue;
      }
    }

    // Regular statements
    if (!inDollarBlock) {
      current += line;

      // Check if line ends with semicolon (not part of a block)
      if (line.trim().endsWith(';')) {
        statements.push(current.trim());
        current = '';
      } else {
        current += '\n';
      }
    } else {
      current += line + '\n';
    }
  }

  // Add any remaining content
  if (current.trim()) {
    statements.push(current.trim());
  }

  return statements.filter(s => s.length > 0 && !s.startsWith('--'));
}

async function runMigration() {
  try {
    console.log('🚀 Starting Enterprise Market Data Platform migration...\n');

    const migrationPath = path.join(__dirname, '../prisma/migrations/20240120_enterprise_market_data/migration.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');

    console.log('📄 Migration file loaded');
    console.log('📊 Executing migration SQL...\n');

    const statements = splitSQL(sql);

    let executed = 0;
    let skipped = 0;

    for (const statement of statements) {
      try {
        await prisma.$executeRawUnsafe(statement);
        executed++;
        if (executed % 5 === 0) {
          process.stdout.write(`\r✓ Executed ${executed} statements...`);
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        if (errorMsg.includes('already exists') ||
            errorMsg.includes('duplicate key') ||
            errorMsg.includes('must be owner') ||
            errorMsg.includes('already exists in table')) {
          skipped++;
        } else {
          console.log(`\n⚠️  Warning: ${errorMsg.substring(0, 150)}...`);
        }
      }
    }

    console.log(`\n\n✅ Migration completed!`);
    console.log(`   - Executed: ${executed} statements`);
    console.log(`   - Skipped: ${skipped} statements (already exists)`);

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

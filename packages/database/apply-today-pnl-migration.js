/**
 * Apply the Today's P&L migration to add missing columns
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function applyMigration() {
  console.log('Applying Today\'s P&L migration...\n');

  try {
    // Check if columns already exist
    const existingColumns = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'positions'
      AND column_name LIKE '%today%'
    `;

    console.log('Existing "today" columns:', existingColumns.map(c => c.column_name));

    // Add Today's P&L fields to positions
    const columns = [
      { name: 'previous_close_price', type: 'DOUBLE PRECISION' },
      { name: 'previous_day_market_value', type: 'DOUBLE PRECISION' },
      { name: 'previous_day_unrealized_pnl', type: 'DOUBLE PRECISION' },
      { name: 'last_snapshotted_at', type: 'TIMESTAMP(3)' },
      { name: 'today_pl_val', type: 'DOUBLE PRECISION' },
      { name: 'today_buy_qty', type: 'DOUBLE PRECISION' },
      { name: 'today_buy_val', type: 'DOUBLE PRECISION' },
      { name: 'today_sell_qty', type: 'DOUBLE PRECISION' },
      { name: 'today_sell_val', type: 'DOUBLE PRECISION' },
      { name: 'today_trd_val', type: 'DOUBLE PRECISION' },
    ];

    for (const col of columns) {
      const exists = existingColumns.some(c => c.column_name === col.name);

      if (!exists) {
        console.log(`Adding column: ${col.name}`);
        await prisma.$queryRawUnsafe(
          `ALTER TABLE "positions" ADD COLUMN "${col.name}" ${col.type}`
        );
        console.log(`✅ Added ${col.name}`);
      } else {
        console.log(`⊙ Column ${col.name} already exists, skipping`);
      }
    }

    // Create daily_position_snapshots table
    const snapshotTableExists = await prisma.$queryRaw`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_name = 'daily_position_snapshots'
    `;

    if (snapshotTableExists.length === 0) {
      console.log('\nCreating daily_position_snapshots table...');

      await prisma.$queryRawUnsafe(`
        CREATE TABLE "daily_position_snapshots" (
          "id" TEXT NOT NULL,
          "position_id" TEXT NOT NULL,
          "symbol" TEXT NOT NULL,
          "quantity" DOUBLE PRECISION NOT NULL,
          "avg_cost" DOUBLE PRECISION NOT NULL,
          "close_price" DOUBLE PRECISION NOT NULL,
          "market_value" DOUBLE PRECISION NOT NULL,
          "unrealized_pnl" DOUBLE PRECISION NOT NULL,
          "previous_close" DOUBLE PRECISION,
          "open_price" DOUBLE PRECISION,
          "high_price" DOUBLE PRECISION,
          "low_price" DOUBLE PRECISION,
          "volume" DOUBLE PRECISION,
          "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "daily_position_snapshots_pkey" PRIMARY KEY ("id")
        )
      `);

      await prisma.$queryRawUnsafe(`
        CREATE UNIQUE INDEX "daily_position_snapshots_position_id_date_key"
        ON "daily_position_snapshots"("position_id", "date")
      `);

      await prisma.$queryRawUnsafe(`
        CREATE INDEX "daily_position_snapshots_symbol_date_idx"
        ON "daily_position_snapshots"("symbol", "date" DESC)
      `);

      await prisma.$queryRawUnsafe(`
        CREATE INDEX "daily_position_snapshots_date_idx"
        ON "daily_position_snapshots"("date" DESC)
      `);

      await prisma.$queryRawUnsafe(`
        ALTER TABLE "daily_position_snapshots"
        ADD CONSTRAINT "daily_position_snapshots_position_id_fkey"
        FOREIGN KEY ("position_id") REFERENCES "positions"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
      `);

      console.log('✅ Created daily_position_snapshots table');
    } else {
      console.log('⊙ daily_position_snapshots table already exists, skipping');
    }

    // Verify columns were added
    const finalColumns = await prisma.$queryRaw`
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_name = 'positions'
      AND column_name LIKE '%today%'
      ORDER BY column_name
    `;

    console.log('\n✅ Migration completed successfully!');
    console.log('\nColumns with "today" in positions table:');
    console.table(finalColumns);

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

applyMigration()
  .then(() => {
    console.log('\n✅ Done!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Error:', error);
    process.exit(1);
  });

/**
 * Fix Futu position symbols to include market suffix
 * This will update existing positions like "02259" -> "02259.HK"
 */

import { PrismaService } from '@investment-ai/database';

async function fixFutuSymbols() {
  const prisma = new PrismaService();

  try {
    // Get all Futu positions
    const positions = await prisma.position.findMany({
      where: {
        broker: 'futu',
        source: 'BROKER_SYNC',
      },
    });

    console.log(`Found ${positions.length} Futu positions to check\n`);

    let fixed = 0;
    let skipped = 0;

    for (const pos of positions) {
      const oldSymbol = pos.symbol;

      // Skip if already has a dot (market suffix)
      if (oldSymbol.includes('.')) {
        console.log(`✓ ${oldSymbol} - already has market suffix`);
        skipped++;
        continue;
      }

      // Determine market from currency
      // HKD -> HK, USD -> US (no suffix needed), etc.
      let newSymbol = oldSymbol;
      const currency = pos.currency;

      if (currency === 'HKD') {
        newSymbol = `${oldSymbol}.HK`;
      } else if (currency === 'CNY') {
        newSymbol = `${oldSymbol}.SH`;
      } else if (currency === 'SGD') {
        newSymbol = `${oldSymbol}.SI`;
      } else if (currency === 'JPY') {
        newSymbol = `${oldSymbol}.T`;
      } else if (currency === 'USD') {
        // US stocks don't need suffix
        newSymbol = oldSymbol;
      }

      if (newSymbol !== oldSymbol) {
        await prisma.position.update({
          where: { id: pos.id! },
          data: { symbol: newSymbol },
        });
        console.log(`✓ Fixed: ${oldSymbol} -> ${newSymbol} (${currency})`);
        fixed++;
      } else {
        console.log(`- Skipped: ${oldSymbol} (${currency}) - no change needed`);
        skipped++;
      }
    }

    console.log(`\n✅ Summary:`);
    console.log(`   Fixed: ${fixed} positions`);
    console.log(`   Skipped: ${skipped} positions`);
    console.log(`   Total: ${positions.length} positions`);
  } catch (error) {
    console.error('Error fixing symbols:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

fixFutuSymbols();

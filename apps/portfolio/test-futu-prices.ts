/**
 * Test script to check what Futu positions return for price fields
 */

import { FutuConnector, TrdEnv, TrdMarket } from '@investment-ai/connectors';

async function testFutuPrices() {
  const connector = new FutuConnector();

  try {
    console.log('Connecting to Futu OpenD...');
    await connector.initConnect();
    console.log('Connected!\n');

    // Get accounts
    const accounts = await connector.getAccList(0, 1, true);
    console.log(`\nFound ${accounts.length} accounts`);

    for (const account of accounts.slice(0, 1)) { // Just check first account
      console.log(`\n=== Account: ${account.accID} ===`);
      console.log(`Trade Environment: ${account.trdEnv} (${account.trdEnv === 1 ? 'Simulate' : 'Real'})`);
      console.log(`Authorized Markets: ${account.trdMarketAuthList?.join(', ')}`);

      // Get positions for first market
      const market = account.trdMarketAuthList?.[0] || TrdMarket.HK;
      console.log(`\nFetching positions for Market ${market}...`);

      const positions = await connector.getPositionList(
        account.accID,
        account.trdEnv,
        market
      );

      console.log(`\nFound ${positions.length} positions`);
      console.log('\nFirst 5 positions with price details:');

      positions.slice(0, 5).forEach((pos, i) => {
        console.log(`\n${i + 1}. ${pos.code} (${pos.stockName})`);
        console.log(`   Quantity: ${pos.qty}`);
        console.log(`   costPrice: ${pos.costPrice} (valid: ${pos.costPriceValid})`);
        console.log(`   averageCost: ${pos.averageCost}`);
        console.log(`   dilutedCost: ${pos.dilutedCost}`);
        console.log(`   nominalPrice: ${pos.nominalPrice}`);
        console.log(`   marketVal: ${pos.marketVal}`);
        console.log(`   Calculated currentPrice: ${pos.marketVal / pos.qty}`);
        console.log(`   positionMarket: ${pos.positionMarket}`);
        console.log(`   currency: ${pos.currency}`);
      });
    }

    await connector.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

testFutuPrices();

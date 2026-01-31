/**
 * Test script for Futu OpenD Connector
 */

import { FutuConnector } from './futu-connector';
import { TrdMarket } from './futu-protocol.constant';

async function testFutuConnector() {
  console.log('='.repeat(55));
  console.log('     Futu OpenD Connector Test');
  console.log('='.repeat(55));

  const connector = new FutuConnector({
    host: '127.0.0.1',
    port: 11111,
  });

  // Listen to events
  connector.on('connected', () => {
    console.log('\n✅ Connected to OpenD');
  });

  connector.on('disconnected', () => {
    console.log('\n🔌 Disconnected from OpenD');
  });

  connector.on('error', (err) => {
    console.error(`\n❌ Error: ${err.message}`);
  });

  connector.on('push', (data) => {
    console.log('\n📨 Push message received:', data);
  });

  try {
    // Connect to OpenD
    console.log('\n[Step 1] Connecting to OpenD...');
    await connector.connect();
    console.log('   Connection established');

    // Small delay to let connection stabilize
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Test InitConnect
    console.log('\n[Step 2] Sending InitConnect request...');
    await connector.initConnect('nodejs-test', 106);
    console.log('   ✅ InitConnect successful');

    // Test GetAccList
    console.log('\n[Step 3] Sending GetAccList request...');
    const accounts = await connector.getAccList();
    console.log(`   ✅ Found ${accounts.length} account(s)`);

    // Display accounts
    if (accounts.length > 0) {
      accounts.forEach((acc, index) => {
        const envNum = typeof acc.trdEnv === 'string' ? parseInt(acc.trdEnv) : acc.trdEnv;
        const env = envNum === 0 ? 'REAL' : 'SIMULATE';
        console.log(`   Account ${index + 1}: ${acc.accID} (${env})`);
        console.log(`      Authorized markets: ${acc.trdMarketAuthList.join(', ')}`);
      });

      // Test GetFunds for each account
      console.log('\n[Step 4] Testing GetFunds (查询账户资金)...');
      for (let i = 0; i < accounts.length; i++) {
        const acc = accounts[i];
        const trdMarket = acc.trdMarketAuthList[0] || TrdMarket.HK;

        console.log(`   Getting funds for account ${acc.accID} (market: ${trdMarket})...`);
        try {
          const funds = await connector.getFunds(acc.accID, acc.trdEnv, trdMarket);
          console.log(`   ✅ Funds retrieved:`);
          console.log(`      Total Assets: ${funds.totalAssets}`);
          console.log(`      Cash: ${funds.cash}`);
          console.log(`      Available Funds: ${funds.availableFunds}`);
          console.log(`      Currency: ${funds.currency}`);
        } catch (error: any) {
          console.log(`   ❌ GetFunds failed: ${error.message}`);
        }
      }

      // Test GetPositionList
      console.log('\n[Step 5] Testing GetPositionList (查询持仓)...');
      let totalPositions = 0;
      for (let i = 0; i < accounts.length; i++) {
        const acc = accounts[i];
        const trdMarket = acc.trdMarketAuthList[0] || TrdMarket.HK;

        console.log(`   Getting positions for account ${acc.accID} (market: ${trdMarket})...`);
        try {
          const positions = await connector.getPositionList(acc.accID, acc.trdEnv, trdMarket);
          totalPositions += positions.length;
          console.log(`   ✅ Found ${positions.length} position(s)`);

          if (positions.length > 0) {
            positions.slice(0, 5).forEach((pos, index) => {
              console.log(`      ${index + 1}. ${pos.code}`);
              console.log(`         Quantity: ${pos.qty} (Can sell: ${pos.canSellQty})`);
              if (pos.costPriceValid === 1) {
                console.log(`         Cost Price: ${pos.costPrice}`);
              }
              console.log(`         Market Value: ${pos.marketVal}`);
              console.log(`         Unrealized P/L: ${pos.unrealizedPL} (${pos.plRatio}%)`);
            });

            if (positions.length > 5) {
              console.log(`      ... and ${positions.length - 5} more`);
            }
          }
        } catch (error: any) {
          console.log(`   ❌ GetPositionList failed: ${error.message}`);
        }
      }

      console.log(`\n   📊 Total positions across all accounts: ${totalPositions}`);
    } else {
      console.log('   ⚠️  No accounts found - skipping GetFunds and GetPositionList tests');
    }

    console.log('\n' + '='.repeat(55));
    console.log('✅ All tests completed!');
    console.log('='.repeat(55));

  } catch (error: any) {
    console.error(`\n❌ Test failed: ${error.message}`);
    console.error(error);
  } finally {
    connector.disconnect();
    process.exit(0);
  }
}

// Run the test
testFutuConnector().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

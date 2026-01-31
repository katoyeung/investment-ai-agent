/**
 * Show accounts and positions (Node.js with HK filter)
 */

import { FutuConnector } from './futu-connector';
import { TrdMarket } from './futu-protocol.constant';

async function showAccountsAndPositions() {
  const connector = new FutuConnector({
    host: '127.0.0.1',
    port: 11111,
    filterMarket: TrdMarket.HK,
  });

  try {
    await connector.connect();
    await connector.initConnect();

    console.log('\n' + '='.repeat(60));
    console.log('  Node.js - Accounts and Positions (HK Market)');
    console.log('='.repeat(60));

    // Get accounts
    const accounts = await connector.getAccList();
    console.log(`\n✅ Found ${accounts.length} account(s)\n`);

    for (let i = 0; i < accounts.length; i++) {
      const acc = accounts[i];
      const env = acc.trdEnv === 0 ? 'REAL' : 'SIMULATE';
      console.log(`Account ${i + 1}: ${acc.accID} (${env})`);
      console.log(`  Markets: ${acc.trdMarketAuthList.join(', ')}`);

      // Get positions for this account
      console.log(`\n  Getting positions (HK market)...`);
      const positions = await connector.getPositionList(
        acc.accID,
        acc.trdEnv,
        TrdMarket.HK
      );

      if (positions.length === 0) {
        console.log(`  ℹ️  No positions\n`);
      } else {
        console.log(`  ✅ Found ${positions.length} position(s):`);
        positions.forEach((pos, idx) => {
          const costPrice = pos.costPriceValid ? `${pos.costPrice.toFixed(2)}` : 'N/A';
          const marketCode = `${pos.positionMarket}.${pos.code}`;
          console.log(`     [${idx + 1}] ${marketCode}`);
          console.log(`         Qty: ${pos.qty} | Cost: ${costPrice} | Market Val: ${pos.marketVal.toFixed(2)}`);
          console.log(`         P/L: ${pos.unrealizedPl.toFixed(2)} (${pos.plRatio.toFixed(2)}%)`);
        });
        console.log('');
      }
    }

    // Summary
    const allPositions: any[] = [];
    for (const acc of accounts) {
      const pos = await connector.getPositionList(acc.accID, acc.trdEnv, TrdMarket.HK);
      allPositions.push(...pos);
    }

    console.log('='.repeat(60));
    console.log('  Summary');
    console.log('='.repeat(60));
    console.log(`Total Accounts: ${accounts.length}`);
    console.log(`Total Positions: ${allPositions.length}`);

    if (allPositions.length > 0) {
      const totalMarketVal = allPositions.reduce((sum, p) => sum + p.marketVal, 0);
      const totalPL = allPositions.reduce((sum, p) => sum + p.unrealizedPl, 0);
      console.log(`Total Market Value: ${totalMarketVal.toFixed(2)}`);
      console.log(`Total Unrealized P/L: ${totalPL.toFixed(2)}`);
    }
    console.log('='.repeat(60));

  } finally {
    connector.disconnect();
  }
}

showAccountsAndPositions().catch(console.error);

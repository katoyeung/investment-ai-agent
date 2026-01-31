/**
 * Test getting positions from the main account
 */

import { FutuConnector } from './futu-connector';
import { TrdMarket } from './futu-protocol.constant';

async function testPositions() {
  const connector = new FutuConnector({ host: '127.0.0.1', port: 11111 });

  try {
    await connector.connect();
    await connector.initConnect();

    // Get account 281756480633314233 positions for HK market
    const accID = '281756480633314233';
    const trdEnv = 1;  // SIMULATE based on our data
    const trdMarket = TrdMarket.HK;

    console.log(`Getting positions for account ${accID} (HK market)...`);
    const positions = await connector.getPositionList(accID, trdEnv, trdMarket);

    console.log(`\n✅ Found ${positions.length} position(s):\n`);

    positions.forEach((pos, index) => {
      console.log(`${index + 1}. ${pos.code}`);
      console.log(`   Qty: ${pos.qty} (Can sell: ${pos.canSellQty})`);
      console.log(`   Market Value: ${pos.marketVal}`);
      console.log(`   Unrealized P/L: ${pos.unrealizedPL} (${pos.plRatio}%)`);
      console.log('');
    });

  } finally {
    connector.disconnect();
  }
}

testPositions().catch(console.error);

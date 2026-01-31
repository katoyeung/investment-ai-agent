/**
 * Test with HK market filter (like Python's OpenSecTradeContext)
 */

import { FutuConnector } from './futu-connector';
import { TrdMarket } from './futu-protocol.constant';

async function testWithFilter() {
  // Create connector WITH HK market filter (like Python's filter_trdmarket=TrdMarket.HK)
  const connector = new FutuConnector({
    host: '127.0.0.1',
    port: 11111,
    filterMarket: TrdMarket.HK,  // Filter to HK accounts only
  });

  try {
    await connector.connect();
    await connector.initConnect();

    console.log('=== Node.js with HK market filter ===');
    const accounts = await connector.getAccList();
    console.log(`Total: ${accounts.length} accounts\n`);

    accounts.forEach((acc, index) => {
      const env = acc.trdEnv === 0 ? 'REAL' : 'SIMULATE';
      const marketNames: Record<number, string> = { 1: 'HK', 2: 'US', 3: 'CN', 4: 'SG', 5: 'JP' };
      const markets = acc.trdMarketAuthList.map(m => marketNames[m] || `M${m}`).join(', ');
      console.log(`Account ${index + 1}: ${acc.accID} (${env})`);
      console.log(`  Markets: ${markets}`);
    });

  } finally {
    connector.disconnect();
  }
}

testWithFilter().catch(console.error);

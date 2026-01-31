/**
 * Test - Compare raw GetAccList response with Python
 */

import { FutuConnector } from './futu-connector';

async function testRawAccounts() {
  const connector = new FutuConnector({
    host: '127.0.0.1',
    port: 11111,
  });

  try {
    await connector.connect();
    await connector.initConnect();

    // Get raw response
    const accounts = await connector.getAccList();

    console.log('\n=== Raw Account List from Node.js ===');
    console.log(`Total accounts: ${accounts.length}\n`);

    accounts.forEach((acc, index) => {
      console.log(`Account ${index + 1}:`);
      console.log(`  accID: ${acc.accID}`);
      console.log(`  trdEnv: ${acc.trdEnv} (type: ${typeof acc.trdEnv})`);
      console.log(`  trdMarketAuthList: ${JSON.stringify(acc.trdMarketAuthList)}`);
      console.log(`  accType: ${acc.accType}`);
      console.log(`  cardNum: ${acc.cardNum}`);
      console.log(`  accStatus: ${acc.accStatus}`);
      console.log('');
    });

  } finally {
    connector.disconnect();
  }
}

testRawAccounts().catch(console.error);

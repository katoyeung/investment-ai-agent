/**
 * Test with userID parameter
 */

import { FutuConnector } from './futu-connector';

async function testWithUserID() {
  const connector = new FutuConnector({ host: '127.0.0.1', port: 11111 });

  try {
    await connector.connect();
    await connector.initConnect();

    // Test with userID=0 (all accounts)
    console.log('=== With userID=0 (all accounts) ===');
    const allAccounts = await connector.getAccList(0);
    console.log(`Total: ${allAccounts.length} accounts\n`);

    // Test with userID=7908513 (Python's user ID)
    console.log('=== With userID=7908513 (Python user) ===');
    const pythonAccounts = await connector.getAccList(7908513);
    console.log(`Total: ${pythonAccounts.length} accounts\n`);

    pythonAccounts.forEach((acc, index) => {
      const env = acc.trdEnv === 0 ? 'REAL' : 'SIMULATE';
      console.log(`Account ${index + 1}: ${acc.accID} (${env})`);
      console.log(`  Markets: ${acc.trdMarketAuthList.join(', ')}`);
    });

  } finally {
    connector.disconnect();
  }
}

testWithUserID().catch(console.error);

/**
 * Debug position market field
 */

import { FutuConnector } from './futu-connector';
import { TrdMarket } from './futu-protocol.constant';
import { ProtoId } from './futu-protocol.constant';
import { encodeMessage, decodeMessage } from './futu-protobuf';

async function debugPositionMarket() {
  const connector = new FutuConnector({
    host: '127.0.0.1',
    port: 11111,
    filterMarket: TrdMarket.HK,
  });

  try {
    await connector.connect();
    await connector.initConnect();

    const accounts = await connector.getAccList();
    const acc = accounts[0]; // Main account

    console.log(`\nDebugging positions for account ${acc.accID}...\n`);

    // Get the raw response
    const body = await encodeMessage('Trd_GetPositionList.Request', {
      c2s: {
        header: { trdEnv: acc.trdEnv, accID: String(acc.accID), trdMarket: TrdMarket.HK },
      },
    });

    const response = await (connector as any).sendMessage(ProtoId.TrdGetPositionList, body);
    const decoded = await decodeMessage('Trd_GetPositionList.Response', response.body);

    if (decoded.s2c?.positionList) {
      const posList = decoded.s2c.positionList;
      console.log(`Total positions: ${posList.length}\n`);

      // Show first 5 positions with all fields
      posList.slice(0, 5).forEach((pos: any, idx: number) => {
        console.log(`Position ${idx + 1}:`);
        console.log(`  code: ${pos.code}`);
        console.log(`  positionMarket: ${pos.positionMarket} (${typeof pos.positionMarket})`);
        console.log(`  qty: ${pos.qty}`);
        console.log(`  marketVal: ${pos.marketVal}`);
        console.log(`  All fields:`, JSON.stringify(pos, null, 2));
        console.log('');
      });
    }

  } finally {
    connector.disconnect();
  }
}

debugPositionMarket().catch(console.error);

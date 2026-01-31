/**
 * Test script for FUTU GetSecuritySnapshot API
 * Tests fetching real-time quotes from FUTU OpenD
 */

import { FutuConnector } from './futu-connector';
import { decodeMessage, encodeMessage } from './futu-protobuf';
import { ProtoId } from './futu-protocol.constant';

interface SecuritySnapshot {
  basic: {
    security: {
      market: number;
      code: string;
    };
    type: number;
    isSuspend: boolean;
    listTime: string;
    lotSize: number;
    priceSpread: number;
    updateTime: string;
    highPrice: number;
    openPrice: number;
    lowPrice: number;
    lastClosePrice: number;
    curPrice: number;
    volume: bigint;
    turnover: number;
    turnoverRate: number;
    askPrice?: number;
    bidPrice?: number;
    askVol?: bigint;
    bidVol?: bigint;
  };
  equityExData?: {
    issuedShares: bigint;
    issuedMarketVal: number;
    netAsset: number;
    netProfit: number;
    earningsPershare: number;
    outstandingShares: bigint;
    outstandingMarketVal: number;
    netAssetPershare: number;
    eyRate: number;
    peRate: number;
    pbRate: number;
    peTTMRate: number;
  };
}

async function testGetSecuritySnapshot() {
  console.log('╔' + '═'.repeat(78) + '╗');
  console.log('║' + ' '.repeat(20) + "FUTU SECURITY SNAPSHOT TEST" + ' '.repeat(35) + '║');
  console.log('╚' + '═'.repeat(78) + '╝\n');

  const connector = new FutuConnector({
    host: '127.0.0.1',
    port: 11111,
  });

  // Listen to events
  connector.on('connected', () => {
    console.log('✅ Connected to OpenD\n');
  });

  connector.on('error', (err) => {
    console.error(`❌ Error: ${err.message}\n`);
  });

  try {
    // Connect to OpenD
    console.log('[Step 1] Connecting to OpenD...');
    await connector.connect();
    await new Promise((resolve) => setTimeout(resolve, 500));
    console.log('   ✅ Connected\n');

    // InitConnect
    console.log('[Step 2] Initializing connection...');
    await connector.initConnect('snapshot-test', 106);
    await new Promise((resolve) => setTimeout(resolve, 500));
    console.log('   ✅ Initialized\n');

    // Test symbols (HK market)
    const testSymbols = [
      { market: 1, code: '00700' },  // Tencent
      { market: 1, code: '00388' },  // HKEX
      { market: 1, code: '02259' },  // Zijin Gold
    ];

    console.log('[Step 3] Testing GetSecuritySnapshot API...');
    console.log(`   Requesting snapshots for ${testSymbols.length} symbols:\n`);

    // Encode request
    const requestBody = await encodeMessage('Qot_GetSecuritySnapshot.Request', {
      c2s: {
        securityList: testSymbols,
      },
    });

    // Send request
    const response = await connector.sendMessage(
      ProtoId.QotGetSecuritySnapshot,
      requestBody
    );

    // Decode response
    const decoded = await decodeMessage('Qot_GetSecuritySnapshot.Response', response.body);

    console.log('   Response received:');
    console.log(`   - retType: ${decoded.retType} (${decoded.retType === 0 ? 'SUCCESS' : 'FAILED'})`);
    if (decoded.retMsg) {
      console.log(`   - retMsg: ${decoded.retMsg}`);
    }

    if (decoded.retType === 0 && decoded.s2c?.snapshotList) {
      const snapshots = decoded.s2c.snapshotList;
      console.log(`\n   ✅ Received ${snapshots.length} snapshot(s):\n`);

      snapshots.forEach((snapshot: SecuritySnapshot, index: number) => {
        const basic = snapshot.basic;
        const code = basic.security?.code || basic.code || 'N/A';
        const market = basic.security?.market || basic.security?.market || 'N/A';
        console.log(`   [${index + 1}] ${code} (Market: ${market})`);
        console.log(`       Name: ${basic.name || 'N/A'}`);
        console.log(`       Current Price: ${basic.curPrice}`);
        console.log(`       Previous Close: ${basic.lastClosePrice}`);
        console.log(`       Open: ${basic.openPrice}`);
        console.log(`       High: ${basic.highPrice}`);
        console.log(`       Low: ${basic.lowPrice}`);
        console.log(`       Volume: ${basic.volume.toString()}`);
        console.log(`       Turnover: ${basic.turnover}`);
        console.log(`       Turnover Rate: ${basic.turnoverRate.toFixed(2)}%`);

        if (basic.bidPrice && basic.askPrice) {
          console.log(`       Bid: ${basic.bidPrice} (Vol: ${basic.bidVol?.toString() || 'N/A'})`);
          console.log(`       Ask: ${basic.askPrice} (Vol: ${basic.askVol?.toString() || 'N/A'})`);
        }

        if (snapshot.equityExData) {
          const equity = snapshot.equityExData;
          console.log(`       --- Equity Data ---`);
          console.log(`       Market Cap: ${equity.issuedMarketVal.toLocaleString()}`);
          console.log(`       PE Ratio: ${equity.peRate.toFixed(2)}`);
          console.log(`       PB Ratio: ${equity.pbRate.toFixed(2)}`);
          console.log(`       EPS: ${equity.earningsPershare.toFixed(2)}`);
        }

        console.log('');
      });

      // Calculate expected Today's P&L for a position
      console.log('   📊 Example: Today\'s P&L Calculation');
      console.log('   ─────────────────────────────────────────');
      const firstSnapshot = snapshots[0];
      if (firstSnapshot) {
        const basic = firstSnapshot.basic;
        const quantity = 500; // Example position
        const previousClose = basic.lastClosePrice;
        const currentPrice = basic.curPrice;
        const code = basic.security?.code || basic.code || 'N/A';

        const previousMarketValue = quantity * previousClose;
        const currentMarketValue = quantity * currentPrice;
        const todayPnl = currentMarketValue - previousMarketValue;
        const todayPnlPercent = (todayPnl / previousMarketValue) * 100;

        console.log(`   Symbol: ${code}`);
        console.log(`   Quantity: ${quantity} shares`);
        console.log(`   Previous Close: $${previousClose.toFixed(2)}`);
        console.log(`   Current Price: $${currentPrice.toFixed(2)}`);
        console.log(`   Previous Market Value: $${previousMarketValue.toFixed(2)}`);
        console.log(`   Current Market Value: $${currentMarketValue.toFixed(2)}`);
        console.log(`   Today's P&L: $${todayPnl.toFixed(2)} (${todayPnlPercent.toFixed(2)}%)`);
      }

    } else {
      console.log('\n   ❌ Failed to get snapshots');
      if (decoded.errCode) {
        console.log(`   Error code: ${decoded.errCode}`);
      }
    }

    console.log('\n' + '═'.repeat(80));
    console.log('✅ Test completed!');
    console.log('═'.repeat(80) + '\n');

  } catch (error: any) {
    console.error('\n❌ Test failed:', error.message);
    console.error(error);
  } finally {
    connector.disconnect();
    setTimeout(() => process.exit(0), 1000);
  }
}

// Run the test
testGetSecuritySnapshot().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

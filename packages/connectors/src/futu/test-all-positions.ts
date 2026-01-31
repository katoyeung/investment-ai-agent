/**
 * Test GetPositionList - Fetch ALL positions including general securities accounts
 */

import { Socket } from 'net';
import { ProtoId } from './futu-protocol.constant';
import { packMessage, parseMessage, generateSerialNo } from './futu-protocol.utils';
import { encodeMessage, decodeMessage } from './futu-protobuf';

const HOST = process.env.OPEND_HOST || 'host.docker.internal';
const PORT = 11111;

const pendingRequests = new Map<number, any>();
let receiveBuffer = Buffer.alloc(0);

function sendMessage(socket: Socket, protoId: number, body: Buffer): Promise<any> {
  return new Promise((resolve, reject) => {
    const serialNo = generateSerialNo();
    const timeout = setTimeout(() => {
      pendingRequests.delete(serialNo);
      reject(new Error(`Request timeout for protoId ${protoId}`));
    }, 10000);

    pendingRequests.set(serialNo, {
      protoId,
      serialNo,
      resolve,
      reject,
      timeout,
    });

    const message = packMessage({
      protoId,
      protoFmt: 0,
      serialNo,
      body,
    });

    socket.write(message);
  });
}

function handleData(data: Buffer): void {
  receiveBuffer = Buffer.concat([receiveBuffer, data]);

  while (receiveBuffer.length >= 44) {
    const bodyLen = receiveBuffer.readUInt32LE(12);
    const totalLen = 44 + bodyLen;

    if (receiveBuffer.length < totalLen) {
      break;
    }

    const messageBuffer = receiveBuffer.subarray(0, totalLen);
    receiveBuffer = receiveBuffer.subarray(totalLen);

    const parsed = parseMessage(messageBuffer);
    if (!parsed) continue;

    const request = pendingRequests.get(parsed.serialNo);
    if (request) {
      clearTimeout(request.timeout);
      pendingRequests.delete(parsed.serialNo);

      if (parsed.bodyLen > 0 && parsed.body) {
        request.resolve(parsed);
      } else {
        request.resolve({ protoId: parsed.protoId, body: null });
      }
    } else {
      console.log(`Unsolicited message: protoId=${parsed.protoId}, serialNo=${parsed.serialNo}`);
    }
  }
}

async function testGetAllPositions() {
  console.log('='.repeat(70));
  console.log('  Test: Get ALL Positions (Including General Securities Accounts)');
  console.log('='.repeat(70));

  return new Promise<void>((resolve, reject) => {
    const socket = new Socket();

    socket.connect(PORT, HOST, () => {
      console.log(`\n✅ Connected to OpenD at ${HOST}:${PORT}`);

      runTests(socket)
        .then(() => {
          console.log('\n' + '='.repeat(70));
          console.log('✅ All tests completed!');
          console.log('='.repeat(70));
          socket.end();
          resolve();
        })
        .catch((err) => {
          console.error('\n❌ Test failed:', err.message);
          socket.end();
          reject(err);
        });
    });

    socket.on('data', handleData);
    socket.on('error', (err) => {
      console.error(`\n❌ Socket error: ${err.message}`);
      reject(err);
    });
    socket.on('close', () => {
      for (const req of pendingRequests.values()) {
        req.reject(new Error('Connection closed'));
      }
      pendingRequests.clear();
    });

    setTimeout(() => {
      socket.destroy();
      if (pendingRequests.size > 0) {
        reject(new Error('Test timeout'));
      }
    }, 60000); // 60 second timeout for checking all accounts
  });
}

async function runTests(socket: Socket) {
  // InitConnect
  console.log('\n[Step 1] InitConnect...');
  const initConnectBody = await encodeMessage('InitConnect.Request', {
    c2s: {
      clientVer: 106,
      clientID: 'nodejs-test-all-positions',
      programmingLanguage: 'TypeScript',
    },
  });

  const initResponse = await sendMessage(socket, ProtoId.InitConnect, initConnectBody);
  console.log(`   ✅ InitConnect response received`);

  await new Promise((resolve) => setTimeout(resolve, 500));

  // GetAccList with needGeneralSecAccount
  console.log('\n[Step 2] GetAccList (including general securities accounts)...');
  const getAccListBody = await encodeMessage('Trd_GetAccList.Request', {
    c2s: {
      userID: 0,
      needGeneralSecAccount: true, // Include general securities accounts
    },
  });

  const accResponse = await sendMessage(socket, ProtoId.TrdGetAccList, getAccListBody);
  const accResponseBody = await decodeMessage('Trd_GetAccList.Response', accResponse.body);

  console.log(`   retType: ${accResponseBody.retType}`);

  if (accResponseBody.retType === 0 && accResponseBody.s2c && accResponseBody.s2c.accList) {
    const accList = accResponseBody.s2c.accList || [];
    console.log(`   ✅ Found ${accList.length} account(s)`);

    // Group by type
    let realCount = 0;
    let simulateCount = 0;

    for (let i = 0; i < accList.length; i++) {
      const acc = accList[i];
      const trdEnv = typeof acc.trdEnv === 'string' ? parseInt(acc.trdEnv) : acc.trdEnv;

      if (trdEnv === 0) {
        realCount++;
      } else if (trdEnv === 1) {
        simulateCount++;
      }
    }

    console.log(`   📊 Summary: ${realCount} REAL, ${simulateCount} SIMULATE, Total: ${accList.length}`);

    // Check positions for ALL accounts
    console.log(`\n[Step 3] Checking positions for ALL ${accList.length} accounts...`);

    let totalPositions = 0;
    const positionResults: any[] = [];

    for (let i = 0; i < accList.length; i++) {
      const acc = accList[i];
      const accID = acc.accID;
      const authList = acc.trdMarketAuthList || [];

      if (authList.length === 0) {
        console.log(`\n   [${i + 1}/${accList.length}] Account ${accID}: No market authorizations - skipping`);
        continue;
      }

      // Try each authorized market
      for (let j = 0; j < authList.length; j++) {
        const marketInfo = authList[j];
        const trdMarket = typeof marketInfo === 'string' ? parseInt(marketInfo) : marketInfo;

        const marketNames: Record<number, string> = {
          1: 'HK',
          2: 'US',
          3: 'CN_SH',
          4: 'CN_SZ',
          5: 'SG',
          6: 'JP',
          10: 'M10',
          11: 'M11',
          12: 'M12',
          13: 'M13',
          113: 'M113',
          123: 'M123',
        };
        const marketName = marketNames[trdMarket] || `M${trdMarket}`;

        const trdEnv = typeof acc.trdEnv === 'string' ? parseInt(acc.trdEnv) : acc.trdEnv;
        const envIcon = trdEnv === 0 ? '🔴' : '🟢';
        const envName = trdEnv === 0 ? 'REAL' : 'SIMU';

        console.log(`\n   [${i + 1}/${accList.length}] ${envIcon} Account ${accID} (${envName}, Market: ${marketName})...`);

        const getPositionListBody = await encodeMessage('Trd_GetPositionList.Request', {
          c2s: {
            header: {
              trdEnv: trdEnv,
              accID: accID,
              trdMarket: trdMarket,
            },
            refreshCache: false,
          },
        });

        try {
          const posResponse = await sendMessage(socket, ProtoId.TrdGetPositionList, getPositionListBody);
          const posResponseBody = await decodeMessage('Trd_GetPositionList.Response', posResponse.body);

          if (posResponseBody.retType === 0 && posResponseBody.s2c) {
            const positions = posResponseBody.s2c.positionList || [];

            if (positions.length > 0) {
              console.log(`   ✅ Found ${positions.length} position(s):\n`);

              positions.forEach((pos: any, idx: number) => {
                const posSide = pos.positionSide === 0 ? 'LONG' : 'SHORT';
                const secMarketNames: Record<number, string> = {
                  1: 'HK',
                  2: 'US',
                  3: 'CN_SH',
                  4: 'CN_SZ',
                  5: 'SG',
                  6: 'JP',
                };
                const market = secMarketNames[pos.secMarket] || `M${pos.secMarket}`;

                console.log(`   ┌─────────────────────────────────────────────────────`);
                console.log(`   │ Position ${idx + 1}: ${pos.name} (${pos.code})`);
                console.log(`   ├─────────────────────────────────────────────────────`);
                console.log(`   │ Account:     ${accID} (${envName})`);
                console.log(`   │ Position ID: ${pos.positionID}`);
                console.log(`   │ Side:        ${posSide}`);
                console.log(`   │ Quantity:    ${pos.qty}`);
                console.log(`   │ Can Sell:    ${pos.canSellQty}`);
                console.log(`   │ Market:      ${market}`);

                // Pricing info
                console.log(`   │ Price:       $${pos.price}`);
                console.log(`   │ Cost Price:  $${pos.costPrice}`);
                console.log(`   │ Market Val:  $${pos.val}`);

                // P/L
                const plRatio = pos.plRatio * 100;
                const plIcon = pos.plVal >= 0 ? '📈' : '📉';
                console.log(`   │ P/L:         ${plIcon} $${pos.plVal} (${plRatio.toFixed(2)}%)`);
                console.log(`   └─────────────────────────────────────────────────────`);

                // Store for summary
                positionResults.push({
                  account: accID,
                  environment: envName,
                  market: market,
                  symbol: pos.code,
                  name: pos.name,
                  quantity: pos.qty,
                  price: pos.price,
      costPrice: pos.costPrice,
      marketVal: pos.val,
      plVal: pos.plVal,
      plRatio: pos.plRatio,
                });
              });

              totalPositions += positions.length;
            } else {
              console.log(`   ℹ️  No positions`);
            }
          } else {
            console.log(`   ❌ Failed: retType=${posResponseBody.retType}`);
          }
        } catch (err: any) {
          console.log(`   ❌ Error: ${err.message}`);
        }
      }
    }

    // Summary
    console.log(`\n${'='.repeat(70)}`);
    console.log(`📊 FINAL SUMMARY`);
    console.log(`${'='.repeat(70)}`);
    console.log(`Total Accounts Checked: ${accList.length}`);
    console.log(`Total Positions Found: ${totalPositions}`);

    if (positionResults.length > 0) {
      console.log(`\n📋 All Positions:`);
      console.log(`─────────────────────────────────────────────────────────────`);

      positionResults.forEach((pos, idx) => {
        const plRatio = pos.plRatio * 100;
        const plIcon = pos.plVal >= 0 ? '📈' : '📉';
        console.log(`${idx + 1}. ${pos.name} (${pos.symbol})`);
        console.log(`   Account: ${pos.account} (${pos.environment}) - ${pos.market}`);
        console.log(`   Quantity: ${pos.quantity} @ $${pos.price}`);
        console.log(`   Market Value: $${pos.marketVal}`);
        console.log(`   P/L: ${plIcon} $${pos.plVal} (${plRatio.toFixed(2)}%)`);
        console.log('');
      });
    } else {
      console.log(`\n⚠️  No positions found in any account!`);
    }
  }
}

// Run the test
testGetAllPositions()
  .then(() => {
    console.log('\n✨ Test completed');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n💥 Fatal error:', err);
    process.exit(1);
  });

/**
 * Test GetPositionList - Fetch positions from REAL accounts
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

async function testGetPositionList() {
  console.log('='.repeat(70));
  console.log('  Test: GetPositionList from REAL Accounts (查询持仓)');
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
    }, 30000);
  });
}

async function runTests(socket: Socket) {
  // InitConnect
  console.log('\n[Step 1] InitConnect...');
  const initConnectBody = await encodeMessage('InitConnect.Request', {
    c2s: {
      clientVer: 106,
      clientID: 'nodejs-test-positions',
      programmingLanguage: 'TypeScript',
    },
  });

  const initResponse = await sendMessage(socket, ProtoId.InitConnect, initConnectBody);
  console.log(`   ✅ InitConnect response received`);

  await new Promise((resolve) => setTimeout(resolve, 500));

  // GetAccList
  console.log('\n[Step 2] GetAccList...');
  const getAccListBody = await encodeMessage('Trd_GetAccList.Request', {
    c2s: {
      userID: 0,
    },
  });

  const accResponse = await sendMessage(socket, ProtoId.TrdGetAccList, getAccListBody);
  const accResponseBody = await decodeMessage('Trd_GetAccList.Response', accResponse.body);

  console.log(`   retType: ${accResponseBody.retType}`);

  if (accResponseBody.retType === 0 && accResponseBody.s2c && accResponseBody.s2c.accList) {
    const accList = accResponseBody.s2c.accList || [];
    console.log(`   ✅ Found ${accList.length} account(s)`);

    // Filter REAL accounts with common markets (HK, US, CN, SG, JP)
    const realAccounts = accList.filter((acc: any) => {
      const trdEnv = typeof acc.trdEnv === 'string' ? parseInt(acc.trdEnv) : acc.trdEnv;
      const authList = acc.trdMarketAuthList || [];

      // REAL account (trdEnv === 0) with common markets (1-5)
      if (trdEnv === 0) {
        return authList.some((m: any) => {
          const market = typeof m === 'string' ? parseInt(m) : m;
          return market >= 1 && market <= 5;
        });
      }
      return false;
    });

    console.log(`   📊 ${realAccounts.length} REAL accounts with common markets (HK, US, CN, SG, JP)`);

    if (realAccounts.length === 0) {
      console.log('\n⚠️  No REAL accounts found with common markets');
      return;
    }

    // Try to get positions from each REAL account
    let totalPositions = 0;

    for (let i = 0; i < realAccounts.length; i++) {
      const acc = realAccounts[i];
      const accID = acc.accID;
      const authList = acc.trdMarketAuthList || [];

      // Get first common market
      const marketInfo = authList.find((m: any) => {
        const market = typeof m === 'string' ? parseInt(m) : m;
        return market >= 1 && market <= 5;
      });

      if (!marketInfo) continue;

      const trdMarket = typeof marketInfo === 'string' ? parseInt(marketInfo) : marketInfo;
      const marketNames: Record<number, string> = {
        1: 'HK',
        2: 'US',
        3: 'CN',
        4: 'SG',
        5: 'JP',
      };
      const marketName = marketNames[trdMarket] || `Market${trdMarket}`;

      console.log(`\n[Step 3.${i + 1}] GetPositionList for account ${accID} (${marketName})...`);

      const getPositionListBody = await encodeMessage('Trd_GetPositionList.Request', {
        c2s: {
          header: {
            trdEnv: typeof acc.trdEnv === 'string' ? parseInt(acc.trdEnv) : acc.trdEnv,
            accID: accID,
            trdMarket: trdMarket,
          },
          refreshCache: false, // Use cache, don't refresh
        },
      });

      try {
        const posResponse = await sendMessage(socket, ProtoId.TrdGetPositionList, getPositionListBody);
        const posResponseBody = await decodeMessage('Trd_GetPositionList.Response', posResponse.body);

        console.log(`   retType: ${posResponseBody.retType}`);

        if (posResponseBody.retType === 0 && posResponseBody.s2c) {
          const positions = posResponseBody.s2c.positionList || [];

          if (positions.length > 0) {
            console.log(`   ✅ Found ${positions.length} position(s) in account ${accID}:\n`);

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

              console.log(`   Position ${idx + 1}: ${pos.name} (${pos.code})`);
              console.log(`      Position ID: ${pos.positionID}`);
              console.log(`      Side: ${posSide}`);
              console.log(`      Quantity: ${pos.qty}`);
              console.log(`      Can Sell: ${pos.canSellQty}`);
              console.log(`      Market: ${market}`);

              // Show pricing info (even if costPrice is not valid)
              console.log(`      Price Info:`);
              console.log(`         Price: ${pos.price}`);
              console.log(`         Cost Price Valid: ${pos.costPriceValid ? 'Yes' : 'No'}`);
              console.log(`         Cost Price: ${pos.costPrice}`);
              console.log(`         Diluted Cost: ${pos.dilutedCostPrice || 'N/A'}`);
              console.log(`         Average Cost: ${pos.averageCostPrice || 'N/A'}`);
              console.log(`         Market Value: ${pos.val}`);

              // P/L info
              const plRatio = pos.plRatio * 100;
              const plIcon = pos.plVal >= 0 ? '📈' : '📉';
              console.log(`      P/L: ${plIcon} ${pos.plVal} (${plRatio.toFixed(2)}%)`);

              // Today's activity
              if (pos.todayBuyQty > 0 || pos.todaySellQty > 0) {
                console.log(`      Today Activity:`);
                console.log(`         Bought: ${pos.todayBuyQty} @ ${pos.todayBuyVal || 0}`);
                console.log(`         Sold: ${pos.todaySellQty} @ ${pos.todaySellVal || 0}`);
              }

              // Futures-specific
              if (pos.unrealizedPl !== undefined || pos.realizedPl !== undefined) {
                console.log(`      Futures P/L:`);
                console.log(`         Unrealized: ${pos.unrealizedPl || 0}`);
                console.log(`         Realized: ${pos.realizedPl || 0}`);
              }

              console.log('');
            });

            totalPositions += positions.length;
          } else {
            console.log(`   ℹ️  No positions in account ${accID} (${marketName})`);
          }
        } else {
          console.log(`   ❌ GetPositionList failed: retType=${posResponseBody.retType}`);
          if (posResponseBody.retMsg) {
            console.log(`   Message: ${posResponseBody.retMsg}`);
          }
        }
      } catch (err: any) {
        console.log(`   ❌ Error: ${err.message}`);
      }
    }

    console.log(`\n📊 Summary:`);
    console.log(`   Total positions found: ${totalPositions}`);
    console.log(`   Accounts checked: ${realAccounts.length}`);
  }
}

// Run the test
testGetPositionList()
  .then(() => {
    console.log('\n✨ Test completed');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n💥 Fatal error:', err);
    process.exit(1);
  });

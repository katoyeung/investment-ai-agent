/**
 * Test to get all account types including REAL accounts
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

async function testGetAllAccounts() {
  console.log('='.repeat(70));
  console.log('  Test: Get All Account Types (REAL + SIMULATE)');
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
      clientID: 'nodejs-test-all-accounts',
      programmingLanguage: 'TypeScript',
    },
  });

  const initResponse = await sendMessage(socket, ProtoId.InitConnect, initConnectBody);
  console.log(`   ✅ InitConnect response received (protoId: ${initResponse.protoId})`);

  await new Promise((resolve) => setTimeout(resolve, 500));

  // Test 1: GetAccList without trdCategory (should get all)
  console.log('\n[Step 2] GetAccList (no filter - should get ALL accounts)...');
  const getAccListBody1 = await encodeMessage('Trd_GetAccList.Request', {
    c2s: {
      userID: 0,
    },
  });

  const accResponse1 = await sendMessage(socket, ProtoId.TrdGetAccList, getAccListBody1);
  const accResponseBody1 = await decodeMessage('Trd_GetAccList.Response', accResponse1.body);

  console.log(`   retType: ${accResponseBody1.retType}, retMsg: ${accResponseBody1.retMsg || 'none'}`);

  if (accResponseBody1.retType === 0 && accResponseBody1.s2c && accResponseBody1.s2c.accList) {
    const accList = accResponseBody1.s2c.accList || [];
    console.log(`   ✅ Found ${accList.length} total account(s)`);

    // Count by type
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

    console.log(`   📊 Summary:`);
    console.log(`      REAL (实盘) accounts: ${realCount}`);
    console.log(`      SIMULATE (模拟) accounts: ${simulateCount}`);
    console.log(`      Total: ${accList.length}`);

    // Display all accounts
    console.log(`\n   📋 All Accounts:`);
    for (let i = 0; i < accList.length; i++) {
      const acc = accList[i];
      const trdEnv = typeof acc.trdEnv === 'string' ? parseInt(acc.trdEnv) : acc.trdEnv;
      const env = trdEnv === 0 ? 'REAL (实盘)' : 'SIMULATE (模拟)';
      const envIcon = trdEnv === 0 ? '🔴' : '🟢';

      const authList = acc.trdMarketAuthList || [];
      const markets = authList.map((m: any) => {
        const marketNames: Record<string, string> = {
          '0': 'Unknown',
          '1': 'HK',
          '2': 'US',
          '3': 'CN',
          '4': 'SG',
          '5': 'JP',
        };
        const marketNum = typeof m === 'string' ? parseInt(m) : m;
        return marketNames[marketNum.toString()] || `M${marketNum}`;
      });

      console.log(`   ${envIcon} Account ${i + 1}: ${acc.accID}`);
      console.log(`      Environment: ${env}`);
      console.log(`      Markets: ${markets.join(', ')}`);
      console.log(`      Account Type: ${acc.accType || 'N/A'}`);
      console.log('');
    }

    // If we have REAL accounts, try GetFunds on one
    const realAccounts = accList.filter((acc: any) => {
      const trdEnv = typeof acc.trdEnv === 'string' ? parseInt(acc.trdEnv) : acc.trdEnv;
      return trdEnv === 0;
    });

    if (realAccounts.length > 0) {
      console.log(`\n[Step 3] Testing GetFunds on first REAL account...`);
      const firstRealAcc = realAccounts[0];
      const authList = firstRealAcc.trdMarketAuthList || [];
      const firstMarket = typeof authList[0] === 'string' ? parseInt(authList[0]) : authList[0];

      const getFundsBody = await encodeMessage('Trd_GetFunds.Request', {
        c2s: {
          header: {
            trdEnv: typeof firstRealAcc.trdEnv === 'string' ? parseInt(firstRealAcc.trdEnv) : firstRealAcc.trdEnv,
            accID: firstRealAcc.accID,
            trdMarket: firstMarket,
          },
          refreshCache: false,
        },
      });

      const fundsResponse = await sendMessage(socket, ProtoId.TrdGetFunds, getFundsBody);
      const fundsResponseBody = await decodeMessage('Trd_GetFunds.Response', fundsResponse.body);

      console.log(`   retType: ${fundsResponseBody.retType}`);

      if (fundsResponseBody.retType === 0 && fundsResponseBody.s2c && fundsResponseBody.s2c.funds) {
        const funds = fundsResponseBody.s2c.funds || {};
        const currencyNames: Record<string, string> = {
          '0': 'Unknown',
          '1': 'HKD',
          '2': 'USD',
          '3': 'CNY',
        };
        const currency = currencyNames[funds.currency] || 'N/A';

        console.log(`   ✅ REAL Account Funds:`);
        console.log(`      Total Assets: ${funds.totalAssets} ${currency}`);
        console.log(`      Cash: ${funds.cash} ${currency}`);
        console.log(`      Market Value: ${funds.marketVal} ${currency}`);
        console.log(`      Available Power: ${funds.power} ${currency}`);
      }
    } else {
      console.log(`\n⚠️  No REAL accounts found!`);
      console.log(`   Only SIMULATE (paper trading) accounts are available.`);
      console.log(`   To trade with REAL money:`);
      console.log(`   1. Login to OpenD on your computer`);
      console.log(`   2. Check if you have REAL trading accounts enabled`);
      console.log(`   3. Some regions require separate real trading account setup`);
    }
  }
}

// Run the test
testGetAllAccounts()
  .then(() => {
    console.log('\n✨ Test completed');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n💥 Fatal error:', err);
    process.exit(1);
  });

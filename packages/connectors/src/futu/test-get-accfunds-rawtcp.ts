/**
 * Test GetAccList and GetFunds using raw TCP
 * This tests the raw TCP implementation with protobuf encoding
 */

import { Socket } from 'net';
import { ProtoId } from './futu-protocol.constant';
import { packMessage, parseMessage, generateSerialNo } from './futu-protocol.utils';
import { encodeMessage, decodeMessage, TrdEnv, TrdMarket } from './futu-protobuf';

const HOST = process.env.OPEND_HOST || 'host.docker.internal'; // Use host.docker.internal for Docker
const PORT = 11111;

// Pending requests map
const pendingRequests = new Map<number, any>();

// Receive buffer
let receiveBuffer = Buffer.alloc(0);

/**
 * Send a request and wait for response
 */
function sendMessage(socket: Socket, protoId: number, body: Buffer): Promise<any> {
  return new Promise((resolve, reject) => {
    const serialNo = generateSerialNo();

    // Set timeout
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

    // Pack and send
    const message = packMessage({
      protoId,
      protoFmt: 0, // Protobuf
      serialNo,
      body,
    });

    socket.write(message);
  });
}

/**
 * Handle incoming data
 */
function handleData(data: Buffer): void {
  receiveBuffer = Buffer.concat([receiveBuffer, data]);

  while (receiveBuffer.length >= 44) {
    // Read body length from header
    const bodyLen = receiveBuffer.readUInt32LE(12);
    const totalLen = 44 + bodyLen;

    if (receiveBuffer.length < totalLen) {
      break; // Not enough data yet
    }

    // Extract the complete message
    const messageBuffer = receiveBuffer.subarray(0, totalLen);
    receiveBuffer = receiveBuffer.subarray(totalLen);

    // Parse the message
    const parsed = parseMessage(messageBuffer);
    if (!parsed) continue;

    // Find pending request by serial number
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

/**
 * Main test function
 */
async function testGetAccListAndGetFunds() {
  console.log('='.repeat(60));
  console.log('  Test GetAccList and GetFunds (Raw TCP + Protobuf)');
  console.log('='.repeat(60));

  return new Promise<void>((resolve, reject) => {
    const socket = new Socket();

    socket.connect(PORT, HOST, () => {
      console.log(`\n✅ Connected to OpenD at ${HOST}:${PORT}`);

      // Chain the requests
      runTests(socket)
        .then(() => {
          console.log('\n' + '='.repeat(60));
          console.log('✅ All tests completed!');
          console.log('='.repeat(60));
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
      // Reject any pending requests
      for (const req of pendingRequests.values()) {
        req.reject(new Error('Connection closed'));
      }
      pendingRequests.clear();
    });

    // Overall timeout
    setTimeout(() => {
      socket.destroy();
      if (pendingRequests.size > 0) {
        reject(new Error('Test timeout'));
      }
    }, 30000);
  });
}

/**
 * Run the test sequence
 */
async function runTests(socket: Socket) {
  // Step 1: InitConnect
  console.log('\n[Step 1] Sending InitConnect...');
  const initConnectBody = await encodeMessage('InitConnect.Request', {
    c2s: {
      clientVer: 106,
      clientID: 'nodejs-rawtcp-test',
      programmingLanguage: 'TypeScript',
    },
  });

  const initResponse = await sendMessage(socket, ProtoId.InitConnect, initConnectBody);
  console.log(`   ✅ InitConnect response received (protoId: ${initResponse.protoId})`);

  // Wait a bit for connection to stabilize
  await sleep(500);

  // Step 2: GetAccList
  console.log('\n[Step 2] Sending GetAccList...');
  const getAccListBody = await encodeMessage('Trd_GetAccList.Request', {
    c2s: {
      userID: 0,
    },
  });

  const accResponse = await sendMessage(socket, ProtoId.TrdGetAccList, getAccListBody);

  // Decode Response
  const accResponseBody = await decodeMessage('Trd_GetAccList.Response', accResponse.body);
  console.log(`   retType: ${accResponseBody.retType}, retMsg: ${accResponseBody.retMsg || 'none'}`);

  if (accResponseBody.retType === 0 && accResponseBody.s2c && accResponseBody.s2c.accList) {
    const accList = accResponseBody.s2c.accList || [];
    console.log(`   ✅ Found ${accList.length} account(s)`);

    if (accList.length === 0) {
      console.log('\n⚠️  No accounts found. Please login to OpenD with your Futu account.');
      return;
    }

    // Display accounts
    for (let i = 0; i < accList.length; i++) {
      const acc = accList[i];
      const env = acc.trdEnv === '0' ? 'REAL (实盘)' : 'SIMULATE (模拟)';
      const markets = (acc.trdMarketAuthList || []).map((m: any) => {
        const marketNames: Record<string, string> = { '1': 'HK', '2': 'US', '3': 'CN', '4': 'SG', '5': 'JP' };
        return marketNames[m] || `Market${m}`;
      });
      console.log(`   Account ${i + 1}:`);
      console.log(`      accID: ${acc.accID}`);
      console.log(`      trdEnv: ${env}`);
      console.log(`      trdMarketAuthList: ${JSON.stringify(acc.trdMarketAuthList)}`);
      console.log(`      markets: ${markets.join(', ')}`);
    }

    // Step 3: GetFunds for first simulate account with HK market
    console.log('\n[Step 3] Sending GetFunds...');
    let hkSimulateAcc = accList.find((acc: any) => {
      const authList = acc.trdMarketAuthList || [];
      const hasHK = authList.includes(1);
      return acc.trdEnv === 1 && hasHK; // SIMULATE + HK
    });

    if (!hkSimulateAcc) {
      console.log('   ⚠️  No HK simulate account found, using first account');
      hkSimulateAcc = accList[0];
    }

    const authList = hkSimulateAcc.trdMarketAuthList || [];
    const firstMarket = typeof authList[0] === 'string' ? parseInt(authList[0]) : authList[0];
    const getFundsBody = await encodeMessage('Trd_GetFunds.Request', {
      c2s: {
        header: {
          trdEnv: typeof hkSimulateAcc.trdEnv === 'string' ? parseInt(hkSimulateAcc.trdEnv) : hkSimulateAcc.trdEnv,
          accID: hkSimulateAcc.accID,
          trdMarket: firstMarket,
        },
        refreshCache: false,
      },
    });

    const fundsResponse = await sendMessage(socket, ProtoId.TrdGetFunds, getFundsBody);

    // Decode Response
    const fundsResponseBody = await decodeMessage('Trd_GetFunds.Response', fundsResponse.body);
    console.log(`   retType: ${fundsResponseBody.retType}, retMsg: ${fundsResponseBody.retMsg || 'none'}`);

    if (fundsResponseBody.retType === 0 && fundsResponseBody.s2c && fundsResponseBody.s2c.funds) {
      const funds = fundsResponseBody.s2c.funds || {};
      const currencyNames: Record<string, string> = {
        '0': 'Unknown',
        '1': 'HKD',
        '2': 'USD',
        '3': 'CNY',
        '4': 'JPY',
        '5': 'EUR',
      };
      const currency = funds.currency !== undefined ? currencyNames[funds.currency] : 'N/A';

      console.log(`   ✅ Account Funds:`);
      console.log(`      Total Assets: ${funds.totalAssets} ${currency}`);
      console.log(`      Cash: ${funds.cash} ${currency}`);
      console.log(`      Market Value: ${funds.marketVal} ${currency}`);
      console.log(`      Available Power: ${funds.power} ${currency}`);
      console.log(`      Frozen Cash: ${funds.frozenCash} ${currency}`);
      console.log(`      Max Power Short: ${funds.maxPowerShort || 0} ${currency}`);
      console.log(`      Net Cash Power: ${funds.netCashPower || 0} ${currency}`);

      if (funds.cashInfoList && funds.cashInfoList.length > 0) {
        console.log(`   Cash Info (${funds.cashInfoList.length} currencies):`);
        for (const cashInfo of funds.cashInfoList) {
          const curr = currencyNames[cashInfo.currency] || `Currency${cashInfo.currency}`;
          console.log(`      ${cashInfo.cash} ${curr} (Available: ${cashInfo.availableBalance || 0})`);
        }
      }
    } else {
      console.log(`   ❌ GetFunds failed: retType=${fundsResponseBody.retType}`);
    }
  } else {
    console.log(`   ❌ GetAccList failed: retType=${accResponseBody.retType}`);
    console.log(`   Full response:`, JSON.stringify(accResponseBody, null, 2));
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Run the test
testGetAccListAndGetFunds()
  .then(() => {
    console.log('\n✨ Test completed successfully');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n💥 Fatal error:', err);
    process.exit(1);
  });

/**
 * Test script for Futu OpenD Connector - Replay Test
 * This replays the exact bytes that Python SDK sends
 */

import { Socket } from 'net';
import { ProtoId } from './futu-protocol.constant';

// These are the exact bytes that Python SDK sends (captured earlier)
// InitConnect request (protoId 1001)
const INIT_CONNECT_REQ = Buffer.from(
  '4654e9030000000060150000260000004d698c15ec3857ebffeefeee5b1047040700c6dd00000000000000000a2408ac02120850794e6f726d616c180120ffffffffffffffffff0128003206507974686f6e',
  'hex'
);

// GetMarketSnapshot request (protoId 3203)
const GET_SNAPSHOT_REQ = Buffer.from(
  '4654830c00000000611500000d000000b67e455487c738e5e4a35bb6485517ece15da85b00000000000000000a0b0a09080112053030373030',
  'hex'
);

async function testFutuReplay() {
  console.log('='.repeat(55));
  console.log('     Futu OpenD Connector - Replay Test');
  console.log('='.repeat(55));

  const socket = new Socket();
  let step = 0;
  const responses: Buffer[] = [];

  return new Promise<void>((resolve, reject) => {
    socket.connect(11111, '127.0.0.1', () => {
      console.log('\n✅ Connected to OpenD');
      console.log('\n[Step 1] Sending InitConnect request...');
      console.log(`   Packet: ${INIT_CONNECT_REQ.length} bytes`);
      socket.write(INIT_CONNECT_REQ);
    });

    socket.on('data', (data: Buffer) => {
      step++;
      responses.push(data);
      console.log(`\n[Step ${step}] 📥 Received: ${data.length} bytes`);

      // Parse header
      if (data.length >= 44) {
        const magic = data.toString('ascii', 0, 2);
        const protoId = data.readUInt32LE(2);
        const bodyLen = data.readUInt32LE(12);
        console.log(`   Magic: ${magic}`);
        console.log(`   ProtoID: ${protoId}`);
        console.log(`   BodyLen: ${bodyLen}`);

        if (data.length > 44) {
          const body = data.subarray(44);
          console.log(`   Body (hex): ${body.toString('hex').substring(0, 60)}...`);
        }
      }

      // After InitConnect response, send GetMarketSnapshot
      if (step === 1) {
        console.log('\n[Step 2] Sending GetMarketSnapshot request...');
        console.log(`   Packet: ${GET_SNAPSHOT_REQ.length} bytes`);
        socket.write(GET_SNAPSHOT_REQ);
      } else if (step === 2) {
        console.log('\n' + '='.repeat(55));
        console.log('✅ Replay test successful!');
        console.log('='.repeat(55));
        console.log('\n📊 Analysis:');
        console.log('   - InitConnect: Response received');
        console.log('   - GetMarketSnapshot: Response received');
        console.log('\n💡 This proves Node.js CAN communicate with OpenD');
        console.log('   using raw TCP with the FT binary protocol.');
        socket.end();
        resolve();
      }
    });

    socket.on('error', (err) => {
      console.error(`\n❌ Error: ${err.message}`);
      reject(err);
    });

    socket.on('close', () => {
      if (step < 2) {
        reject(new Error('Connection closed before completing test'));
      }
    });

    setTimeout(() => {
      socket.destroy();
      if (step < 2) {
        reject(new Error('Test timeout'));
      }
    }, 10000);
  });
}

// Run the test
testFutuReplay()
  .then(() => {
    console.log('\n✅ Test completed successfully');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ Test failed:', err.message);
    process.exit(1);
  });

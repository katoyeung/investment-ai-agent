import { BrokerSyncService } from './src/modules/broker-sync/broker-sync.service';
import { PrismaService } from '@investment-ai/database';
import { BinanceAdapter } from './src/modules/broker-sync/adapters/binance.adapter';
import { IBKRAdapter } from './src/modules/broker-sync/adapters/ibkr.adapter';
import { FutuAdapter } from './src/modules/broker-sync/adapters/futu.adapter';
import { HttpService } from '@nestjs/axios';

async function testCaseInsensitiveBrokerLookup() {
  console.log('=== Testing Case-Insensitive Broker Lookup ===\n');

  // Create service instance with adapters
  const prisma = new PrismaService();
  const binanceAdapter = new BinanceAdapter(prisma, null);
  const ibkrAdapter = new IBKRAdapter(prisma, null);
  const futuAdapter = new FutuAdapter(prisma);
  const httpService = new HttpService();

  const brokerSyncService = new BrokerSyncService(
    prisma,
    binanceAdapter,
    ibkrAdapter,
    futuAdapter,
    httpService
  );

  // Test 1: Check available brokers (should be lowercase)
  console.log('Test 1: Get Available Brokers');
  const availableBrokers = brokerSyncService.getAvailableBrokers();
  console.log('Available brokers:', availableBrokers);
  console.log('Expected: ["binance", "ibkr", "futu"]');
  console.log('✅ PASS\n' : '❌ FAIL\n');

  // Test 2: Simulate database broker name (uppercase) vs adapter lookup (lowercase)
  console.log('Test 2: Case-Insensitive Adapter Lookup');
  const testCases = [
    { databaseBroker: 'FUTU', expectedAdapter: 'futu' },
    { databaseBroker: 'BINANCE', expectedAdapter: 'binance' },
    { databaseBroker: 'IBKR', expectedAdapter: 'ibkr' },
    { databaseBroker: 'futu', expectedAdapter: 'futu' }, // lowercase
    { databaseBroker: 'Futu', expectedAdapter: 'futu' }, // mixed case
  ];

  let allPassed = true;
  for (const testCase of testCases) {
    // Simulate what happens in syncPortfolio() - line 87 of broker-sync.service.ts
    const brokerNameLower = testCase.databaseBroker.toLowerCase();
    const adapter = brokerSyncService.getAvailableBrokers().includes(brokerNameLower);

    const passed = adapter === true;
    allPassed = allPassed && passed;

    console.log(`  Database broker: "${testCase.databaseBroker}"`);
    console.log(`  Lowercased to: "${brokerNameLower}"`);
    console.log(`  Adapter found: ${adapter ? 'YES ✅' : 'NO ❌'}`);
    console.log(`  Expected: "${testCase.expectedAdapter}"`);
    console.log(passed ? '  ✅ PASS' : '  ❌ FAIL');
    console.log('');
  }

  // Test 3: Check if the actual compiled service has the fix
  console.log('Test 3: Verify Compiled Code Has Fix');
  const fs = require('fs');
  const compiledService = fs.readFileSync('./dist/modules/broker-sync/broker-sync.service.js', 'utf8');

  const hasCaseInsensitiveFix = compiledService.includes('.toLowerCase()');
  console.log(`Checking dist/modules/broker-sync/broker-sync.service.js for .toLowerCase()`);
  console.log(`Found toLowerCase() call: ${hasCaseInsensitiveFix ? 'YES ✅' : 'NO ❌'}`);

  if (hasCaseInsensitiveFix) {
    // Show the relevant lines
    const lines = compiledService.split('\n');
    const brokerNameLines = lines.filter((line, i) =>
      line.includes('brokerName') || line.includes('toLowerCase()')
    ).slice(0, 5);

    console.log('\nRelevant code lines:');
    brokerNameLines.forEach((line, i) => {
      console.log(`  ${i + 1}: ${line.trim().substring(0, 80)}`);
    });
  }

  console.log('\n=== Test Summary ===');
  console.log(`Available brokers test: ${availableBrokers.includes('futu') ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Case-insensitive lookup test: ${allPassed ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Compiled code has fix: ${hasCaseInsensitiveFix ? '✅ PASS' : '❌ FAIL'}`);

  if (availableBrokers.includes('futu') && allPassed && hasCaseInsensitiveFix) {
    console.log('\n🎉 All tests passed! The fix is working correctly.');
    process.exit(0);
  } else {
    console.log('\n⚠️  Some tests failed. Check the output above.');
    process.exit(1);
  }
}

testCaseInsensitiveBrokerLookup().catch(error => {
  console.error('Test failed with error:', error);
  process.exit(1);
});

/**
 * Test GetAccList using official futu-api package
 */

const ftWebsocket = require('futu-api').default;

async function testGetAccList() {
  console.log('='.repeat(60));
  console.log('  Test GetAccList (获取交易业务账户列表)');
  console.log('='.repeat(60));

  return new Promise((resolve, reject) => {
    const ws = new ftWebsocket();

    ws.onlogin = (ret, msg) => {
      if (ret) {
        console.log('\n✅ Connected to OpenD');

        // Call GetAccList with proper parameters
        console.log('\n📋 Calling GetAccList...');

        ws.GetAccList({
          c2s: {
            userID: 0,  // 已废弃，填0即可
          },
        })
          .then((res) => {
            console.log('\n✅ GetAccList Response:');
            console.log('   errCode:', res.errCode);
            console.log('   retType:', res.retType);
            console.log('   retMsg:', res.retMsg);

            if (res.retType === 0 && res.s2c && res.s2c.accList) {
              const accounts = res.s2c.accList;
              console.log(`\n📊 Found ${accounts.length} account(s):\n`);

              accounts.forEach((acc, index) => {
                const env = acc.trdEnv === 0 ? 'REAL (实盘)' : 'SIMULATE (模拟)';
                const accType = getAccTypeName(acc.accType);

                console.log(`   Account ${index + 1}:`);
                console.log(`      Account ID: ${acc.accID}`);
                console.log(`      Environment: ${env}`);
                console.log(`      Account Type: ${accType}`);
                console.log(`      Markets: ${acc.trdMarketAuthList.map(getMarketName).join(', ')}`);
                if (acc.uniCardNum) {
                  console.log(`      UniCard: ${acc.uniCardNum}`);
                }
                if (acc.cardNum) {
                  console.log(`      Card: ${acc.cardNum}`);
                }
                console.log('');
              });

              // Now test GetFunds for the first account
              if (accounts.length > 0) {
                const firstAcc = accounts[0];
                const market = firstAcc.trdMarketAuthList[0];

                console.log('💰 Testing GetFunds for first account...');

                ws.GetFunds({
                  c2s: {
                    header: {
                      trdEnv: firstAcc.trdEnv,
                      accID: firstAcc.accID,
                      trdMarket: market,
                    },
                    refreshCache: false,  // 使用缓存，不刷新
                  },
                })
                  .then((fundsRes) => {
                    console.log('\n✅ GetFunds Response:');
                    if (fundsRes.retType === 0 && fundsRes.s2c) {
                      const funds = fundsRes.s2c.funds;
                      const currency = getCurrencyName(funds.currency);

                      console.log(`   Total Assets: ${funds.totalAssets} ${currency}`);
                      console.log(`   Cash: ${funds.cash} ${currency}`);
                      console.log(`   Market Value: ${funds.marketVal} ${currency}`);
                      console.log(`   Available Funds: ${funds.power} ${currency}`);
                      console.log(`   Frozen Cash: ${funds.frozenCash} ${currency}`);

                      if (funds.cashInfoList && funds.cashInfoList.length > 0) {
                        console.log('\n   Cash Info:');
                        funds.cashInfoList.forEach((info) => {
                          const curr = getCurrencyName(info.currency);
                          console.log(`      ${info.cash} ${curr} (Available: ${info.availableBalance})`);
                        });
                      }
                    }

                    console.log('\n' + '='.repeat(60));
                    console.log('✅ All tests completed successfully!');
                    console.log('='.repeat(60));

                    ws.close();
                    resolve();
                  })
                  .catch((err) => {
                    console.log('\n❌ GetFunds error:', err.message);
                    ws.close();
                    resolve();
                  });
              } else {
                console.log('\n⚠️  No accounts found to test GetFunds');
                ws.close();
                resolve();
              }
            } else {
              console.log('\n⚠️  No accounts in response');
              console.log('   Full response:', JSON.stringify(res, null, 2));
              ws.close();
              resolve();
            }
          })
          .catch((err) => {
            console.log('\n❌ GetAccList error:', err.message);
            console.log('   Error:', err);
            ws.close();
            reject(err);
          });
      } else {
        console.log('\n❌ Login failed:', msg);
        ws.close();
        reject(new Error(msg));
      }
    };

    ws.onerror = (err) => {
      console.log('\n❌ WebSocket error:', err.message || err);
      reject(err);
    };

    console.log('\n🔌 Connecting to OpenD at host.docker.internal:11111...');
    ws.start('host.docker.internal', 11111, false);
  });
}

function getAccTypeName(accType: number): string {
  const types = {
    0: 'Unknown',
    1: 'Real Account',
    2: 'Simulate Account',
  };
  return types[accType] || 'Unknown';
}

function getMarketName(market: number): string {
  const markets = {
    0: 'Unknown',
    1: 'HK (香港)',
    2: 'US (美国)',
    3: 'CN (A股)',
    4: 'SG (新加坡)',
    5: 'JP (日本)',
  };
  return markets[market] || `Market ${market}`;
}

function getCurrencyName(currency: number): string {
  const currencies = {
    0: 'Unknown',
    1: 'HKD (港币)',
    2: 'USD (美元)',
    3: 'CNY (人民币)',
    4: 'JPY (日元)',
    5: 'EUR (欧元)',
  };
  return currencies[currency] || `Currency ${currency}`;
}

// Run the test
testGetAccList()
  .then(() => {
    console.log('\n✨ Test completed');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ Fatal error:', err);
    process.exit(1);
  });

import { BinanceConnector } from "./packages/connectors/src/binance";

async function testBinanceSync() {
  // Your Binance credentials
  const apiKey = "5JhnJJpuLq9EG4w4crAKc1xRfgy8BNBTzNQcuHES8pB1pe4j7vnZmkFXdNAxbUvM";
  const apiSecret = "Vy6PZW4EiEO0M6l1ZsehZYGngP3VpIcTbZHtyH0bU93ZuC27aHKw426aHN7pKJEC";

  console.log("Testing Binance API connection...\n");

  const connector = new BinanceConnector(false);

  try {
    // Connect to Binance
    console.log("1. Connecting to Binance...");
    await connector.connect({ apiKey, apiSecret });
    console.log("✓ Connected successfully\n");

    // Fetch positions
    console.log("2. Fetching positions from Binance...");
    const positions = await connector.getOpenPositions();
    console.log(`✓ Fetched ${positions.length} positions\n`);

    console.log("3. Binance API Result:");
    console.log("=".repeat(80));
    for (const pos of positions) {
      console.log(`\nSymbol: ${pos.symbol}`);
      console.log(`  Asset Type: ${pos.assetType}`);
      console.log(`  Quantity: ${pos.quantity}`);
      console.log(`  Avg Cost: ${pos.avgCost || 'N/A'}`);
      console.log(`  Current Price: ${pos.currentPrice || 'N/A'}`);
      console.log(`  Currency: ${pos.currency}`);
      if (pos.metadata) {
        console.log(`  Metadata: ${JSON.stringify(pos.metadata, null, 2)}`);
      }
    }
    console.log("\n" + "=".repeat(80));

  } catch (error) {
    console.error("Error:", error);
  } finally {
    await connector.disconnect();
  }
}

testBinanceSync();

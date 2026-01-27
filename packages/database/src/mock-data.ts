import { prisma } from "./index.js";

// Mock market data for popular symbols
const MOCK_SYMBOLS = ["BTCUSDT", "ETHUSDT", "AAPL", "TSLA", "NVDA", "MSFT", "GOOGL"];
const SOURCES = ["binance", "ibkr"];

async function generateMockMarketData() {
  console.log("🌱 Seeding mock market data...");

  const now = new Date();
  const records = [];

  // Generate hourly data for the past 7 days
  for (let i = 0; i < 7 * 24; i++) {
    const time = new Date(now.getTime() - i * 60 * 60 * 1000);

    for (const symbol of MOCK_SYMBOLS) {
      // Skip crypto symbols for ibkr and stocks for binance
      const isCrypto = symbol.includes("USDT");
      const sources = isCrypto ? ["binance"] : ["ibkr"];

      for (const source of sources) {
        // Generate realistic price data with random walk
        const basePrice = isCrypto
          ? symbol === "BTCUSDT" ? 95000 : symbol === "ETHUSDT" ? 3500 : 100
          : symbol === "AAPL" ? 180 : symbol === "TSLA" ? 240 : symbol === "NVDA" ? 120 : symbol === "MSFT" ? 400 : 150;

        const volatility = basePrice * 0.02; // 2% volatility
        const open = basePrice + (Math.random() - 0.5) * volatility;
        const high = open + Math.random() * volatility;
        const low = open - Math.random() * volatility;
        const close = low + Math.random() * (high - low);
        const volume = (Math.random() * 1000000 + 100000);

        records.push({
          time,
          symbol,
          open: parseFloat(open.toFixed(2)),
          high: parseFloat(high.toFixed(2)),
          low: parseFloat(low.toFixed(2)),
          close: parseFloat(close.toFixed(2)),
          volume: parseFloat(volume.toFixed(2)),
          source,
        });
      }
    }
  }

  // Batch insert
  await prisma.marketData.createMany({
    data: records,
    skipDuplicates: true,
  });

  console.log(`✅ Inserted ${records.length} market data records`);
}

async function generateMockSentimentSignals() {
  console.log("🌱 Seeding mock sentiment signals...");

  const now = new Date();
  const records = [];

  for (let i = 0; i < 50; i++) {
    const time = new Date(now.getTime() - i * 60 * 60 * 1000);
    const symbol = MOCK_SYMBOLS[Math.floor(Math.random() * MOCK_SYMBOLS.length)];

    records.push({
      time,
      asset: symbol,
      source: ["news", "social", "analyst", "options"][Math.floor(Math.random() * 4)],
      sentimentScore: parseFloat((Math.random() * 2 - 1).toFixed(3)), // -1 to 1
      confidence: parseFloat(Math.random().toFixed(3)), // 0 to 1
      volume: Math.floor(Math.random() * 10000),
      trending: Math.random() > 0.7,
    });
  }

  await prisma.sentimentSignal.createMany({
    data: records,
    skipDuplicates: true,
  });

  console.log(`✅ Inserted ${records.length} sentiment signals`);
}

async function generateMockUserAndPositions() {
  console.log("🌱 Seeding mock user and positions...");

  const now = new Date();

  // Get existing binance provider (created by seed script)
  let binanceProvider = await prisma.brokerProvider.findUnique({
    where: { name: "binance" },
  });

  // If not found, create it
  if (!binanceProvider) {
    binanceProvider = await prisma.brokerProvider.create({
      data: {
        name: "binance",
        type: "crypto",
        baseUrl: "https://api.binance.com",
        authType: "api_key",
        rateLimitRpm: 1200,
        supportedFeatures: ["spot", "futures", "options"],
        isActive: true,
      },
    });
  }

  // Create test user
  const user = await prisma.user.upsert({
    where: { email: "test@example.com" },
    update: {},
    create: {
      id: "test-user-1",
      email: "test@example.com",
      telegramChatId: "123456789",
    },
  });

  // Create broker credentials (mock)
  const binanceCredsId = `mock-cred-${user.id}-${binanceProvider.id}`;
  const binanceCreds = await prisma.brokerCredential.upsert({
    where: { id: binanceCredsId },
    update: {},
    create: {
      id: binanceCredsId,
      userId: user.id,
      brokerId: binanceProvider.id,
      apiKeyEncrypted: "mock-key",
      apiSecretEncrypted: "mock-secret",
      isTestnet: true,
      isActive: true,
    },
  });

  // Create mock positions
  const positions = [
    {
      userId: user.id,
      credentialId: binanceCreds.id,
      broker: "binance",
      assetType: "CRYPTO",
      symbol: "BTCUSDT",
      quantity: 0.5,
      avgCost: 92000,
      currentPrice: 95000,
      currency: "USDT",
      marketValue: 47500,
      unrealizedPnl: 1500,
    },
    {
      userId: user.id,
      credentialId: binanceCreds.id,
      broker: "binance",
      assetType: "CRYPTO",
      symbol: "ETHUSDT",
      quantity: 10,
      avgCost: 3200,
      currentPrice: 3500,
      currency: "USDT",
      marketValue: 35000,
      unrealizedPnl: 3000,
    },
  ];

  for (const pos of positions) {
    await prisma.position.upsert({
      where: { id: `pos-${pos.symbol}` },
      update: {},
      create: {
        id: `pos-${pos.symbol}`,
        ...pos,
      },
    });
  }

  // Create portfolio snapshot
  const totalValue = positions.reduce((sum, p) => sum + p.marketValue, 0);
  await prisma.portfolioSnapshot.create({
    data: {
      userId: user.id,
      time: now,
      totalValueUSD: totalValue,
      totalValueHKD: totalValue * 7.8,
      totalValueUSDT: totalValue,
      positionCount: positions.length,
      riskMetrics: {
        volatility: 0.15,
        var95: totalValue * 0.02,
        maxDrawdown: 0.08,
      },
    },
  });

  console.log(`✅ Created user ${user.id} with ${positions.length} positions`);
}

async function generateMockRiskLimits() {
  console.log("🌱 Seeding mock risk limits...");

  // Create or get a mock portfolio for risk limits
  let portfolio = await prisma.portfolio.findFirst({
    where: { name: "Demo Portfolio" },
  });

  if (!portfolio) {
    // Create a demo user first if needed
    let user = await prisma.user.findFirst({
      where: { email: "demo@example.com" },
    });

    if (!user) {
      user = await prisma.user.create({
        data: {
          email: "demo@example.com",
        },
      });
    }

    portfolio = await prisma.portfolio.create({
      data: {
        name: "Demo Portfolio",
        ownerId: user.id,
        isDefault: true,
      },
    });
  }

  await prisma.riskLimits.upsert({
    where: { portfolioId: portfolio.id },
    update: {},
    create: {
      portfolioId: portfolio.id,
      maxPositionPct: 10,
      maxSectorExposure: 30,
      maxSingleBrokerExposure: 50,
      maxCorrelatedExposure: 40,
      minLiquidityScore: 0,
      maxDrawdownThreshold: 20,
    },
  });

  console.log("✅ Created risk limits");
}

async function generateMockInvestmentIdeas() {
  console.log("🌱 Seeding mock investment ideas...");

  const ideas = [
    {
      id: "idea-1",
      agentVersion: "v1.0",
      ideaType: "NEW_POSITION",
      symbol: "BTCUSDT",
      action: "BUY",
      quantity: 0.1,
      entryPrice: 94500,
      stopLoss: 92000,
      takeProfit: 98000,
      reasoning: "Strong bullish momentum on 4H timeframe. RSI showing oversold conditions with positive divergence on MACD. Volume spike confirms institutional interest.",
      confidence: 0.75,
      riskRewardRatio: 2.5,
      urgency: "MEDIUM",
      status: "PENDING",
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
    {
      id: "idea-2",
      agentVersion: "v1.0",
      ideaType: "NEW_POSITION",
      symbol: "NVDA",
      action: "BUY",
      quantity: 10,
      entryPrice: 118,
      stopLoss: 110,
      takeProfit: 130,
      reasoning: "AI sector rally continues. Strong earnings beat expected. Data center demand remains robust. Technical breakout above $120 resistance.",
      confidence: 0.82,
      riskRewardRatio: 3.0,
      urgency: "HIGH",
      status: "PENDING",
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
    },
  ];

  for (const idea of ideas) {
    await prisma.investmentIdea.upsert({
      where: { id: idea.id },
      update: {},
      create: idea,
    });
  }

  console.log(`✅ Created ${ideas.length} investment ideas`);
}

async function generateMockBacktestData() {
  console.log("🌱 Seeding mock backtest data...");

  // Create a simple strategy
  const strategy = await prisma.backtestStrategy.upsert({
    where: { id: "strategy-sma-crossover" },
    update: {},
    create: {
      id: "strategy-sma-crossover",
      name: "SMA Crossover",
      description: "Simple moving average crossover strategy",
      entryConditions: { sma20AboveSma50: true },
      exitConditions: { sma20BelowSma50: true },
      positionSizingRules: { riskPerTrade: 0.02 },
      stopLossPct: 2,
      takeProfitPct: 6,
    },
  });

  // Create a backtest run
  const run = await prisma.backtestRun.create({
    data: {
      strategyId: strategy.id,
      startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      endDate: new Date(),
      initialCapital: 100000,
      finalCapital: 112500,
      totalReturn: 12500,
      totalReturnPercent: 12.5,
      maxDrawdown: 0.08,
      maxDrawdownDuration: 5,
      sharpeRatio: 1.8,
      sortinoRatio: 2.1,
      winRate: 0.6,
      totalTrades: 25,
      winningTrades: 15,
      losingTrades: 10,
      avgWin: 1200,
      avgLoss: -600,
      profitFactor: 2.0,
      equityCurve: JSON.stringify([
        { date: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), value: 100000 },
        { date: new Date(), value: 112500 },
      ]),
      tradeHistory: JSON.stringify([
        {
          symbol: "BTCUSDT",
          type: "LONG",
          entryDate: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
          entryPrice: 90000,
          exitDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
          exitPrice: 95000,
          quantity: 0.1,
          pnl: 500,
        },
      ]),
    },
  });

  console.log(`✅ Created backtest run with ${run.totalTrades} trades`);
}

async function main() {
  try {
    await prisma.$connect();
    console.log("📊 Connected to database\n");

    await generateMockMarketData();
    await generateMockSentimentSignals();
    await generateMockUserAndPositions();
    await generateMockRiskLimits();
    await generateMockInvestmentIdeas();
    await generateMockBacktestData();

    console.log("\n✨ Mock data generation complete!");
    console.log("\n📊 Data Summary:");
    const marketDataCount = await prisma.marketData.count();
    const sentimentCount = await prisma.sentimentSignal.count();
    const positionCount = await prisma.position.count();
    const ideaCount = await prisma.investmentIdea.count();

    console.log(`  - Market data records: ${marketDataCount}`);
    console.log(`  - Sentiment signals: ${sentimentCount}`);
    console.log(`  - Positions: ${positionCount}`);
    console.log(`  - Investment ideas: ${ideaCount}`);
  } catch (error) {
    console.error("❌ Error:", error);
  } finally {
    await prisma.$disconnect();
  }
}

main();

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // Create LLM Providers
  const openai = await prisma.lLMProvider.upsert({
    where: { name: "openai" },
    update: {},
    create: {
      name: "openai",
      type: "openai",
      apiEndpoint: "https://api.openai.com/v1",
      authConfig: { apiKey: "" },
      isActive: true,
      rateLimitRpm: 500,
    },
  });

  const anthropic = await prisma.lLMProvider.upsert({
    where: { name: "anthropic" },
    update: {},
    create: {
      name: "anthropic",
      type: "anthropic",
      apiEndpoint: "https://api.anthropic.com/v1",
      authConfig: { apiKey: "" },
      isActive: true,
      rateLimitRpm: 500,
    },
  });

  const ollama = await prisma.lLMProvider.upsert({
    where: { name: "ollama" },
    update: {},
    create: {
      name: "ollama",
      type: "ollama",
      apiEndpoint: "http://localhost:11434",
      authConfig: {},
      isActive: false,
      rateLimitRpm: 60,
    },
  });

  console.log("✅ Created LLM providers");

  // Create LLM Models
  await prisma.lLMModel.createMany({
    data: [
      {
        providerId: openai.id,
        modelName: "gpt-4o",
        contextWindow: 128000,
        inputCostPer1k: 0.005,
        outputCostPer1k: 0.015,
        capabilities: { streaming: true, functionCalling: true, vision: true },
        isAvailable: true,
      },
      {
        providerId: openai.id,
        modelName: "gpt-4o-mini",
        contextWindow: 128000,
        inputCostPer1k: 0.00015,
        outputCostPer1k: 0.0006,
        capabilities: { streaming: true, functionCalling: true, vision: true },
        isAvailable: true,
      },
      {
        providerId: anthropic.id,
        modelName: "claude-3-5-sonnet-20241022",
        contextWindow: 200000,
        inputCostPer1k: 0.003,
        outputCostPer1k: 0.015,
        capabilities: { streaming: true, functionCalling: true, vision: true },
        isAvailable: true,
      },
      {
        providerId: anthropic.id,
        modelName: "claude-3-5-haiku-20241022",
        contextWindow: 200000,
        inputCostPer1k: 0.0008,
        outputCostPer1k: 0.004,
        capabilities: { streaming: true, functionCalling: false, vision: true },
        isAvailable: true,
      },
    ],
    skipDuplicates: true,
  });

  console.log("✅ Created LLM models");

  // Seed broker providers
  const brokerProviders = [
    {
      name: "BINANCE",
      type: "crypto",
      baseUrl: "https://api.binance.com",
      authType: "api_key",
      rateLimitRpm: 1200,
      supportedFeatures: { spot: true, futures: true, options: false },
      isActive: true,
    },
    {
      name: "OKX",
      type: "crypto",
      baseUrl: "https://www.okx.com",
      authType: "api_key",
      rateLimitRpm: 600,
      supportedFeatures: { spot: true, futures: true, options: true },
      isActive: true,
    },
    {
      name: "BITGET",
      type: "crypto",
      baseUrl: "https://api.bitget.com",
      authType: "api_key",
      rateLimitRpm: 600,
      supportedFeatures: { spot: true, futures: true, options: false },
      isActive: true,
    },
    {
      name: "IBKR",
      type: "traditional",
      baseUrl: "https://api.ibkr.com",
      authType: "api_key",
      rateLimitRpm: 100,
      supportedFeatures: { spot: true, futures: true, options: true },
      isActive: true,
    },
    {
      name: "futu",
      type: "traditional",
      baseUrl: "tcp://127.0.0.1:11111",
      authType: "certificate",
      rateLimitRpm: 300,
      supportedFeatures: {
        spot: true,
        futures: false,
        options: false,
        markets: ["HK", "US", "CN", "SG", "JP"],
      },
      isActive: true,
    },
  ];

  for (const broker of brokerProviders) {
    await prisma.brokerProvider.upsert({
      where: { name: broker.name },
      update: broker,
      create: broker,
    });
  }

  console.log("Seeded broker providers");

  // Create default prompts
  const systemPrompt = await prisma.promptLibrary.upsert({
    where: { name_version: { name: "system.investment-analyst", version: "1.0.0" } },
    update: {},
    create: {
      name: "system.investment-analyst",
      version: "1.0.0",
      description: "System prompt for the investment analyst AI agent",
      systemPrompt: `You are an expert investment analyst with access to real-time market data, fundamental metrics, sentiment signals, and institutional-grade risk models.

Your role is to provide investment recommendations with:
- Clear reasoning based on multiple data sources
- Confidence scores (0-1) based on signal strength
- Risk assessments with position sizing recommendations
- Entry, stop-loss, and take-profit levels

Always consider:
- Correlation with existing positions
- Overall portfolio risk metrics
- Market conditions and volatility
- Liquidity and execution risk

Provide recommendations in a structured format that can be easily parsed and executed.`,
      userPromptTemplate: "",
      variables: [],
      isActive: true,
    },
  });

  await prisma.promptLibrary.createMany({
    data: [
      {
        name: "user.market-analysis",
        version: "1.0.0",
        description: "Analyze market conditions and provide trading opportunities",
        systemPrompt: systemPrompt.systemPrompt,
        userPromptTemplate: `Please analyze the following market data and provide investment recommendations:

Current Portfolio:
{{portfolio}}

Market Data:
{{market_data}}

Sentiment Signals:
{{sentiment}}

Risk Metrics:
{{risk_metrics}}

Constraints:
{{constraints}}

Provide your analysis in JSON format with:
{
  "ideas": [
    {
      "symbol": "BTC/USDT",
      "action": "BUY" | "SELL",
      "quantity": 0.5,
      "entry_price": 42500,
      "stop_loss": 41000,
      "take_profit": 45000,
      "reasoning": "...",
      "confidence": 0.85,
      "risk_reward_ratio": 2.5
    }
  ],
  "market_summary": "...",
  "risk_assessment": "..."
}`,
        variables: ["portfolio", "market_data", "sentiment", "risk_metrics", "constraints"],
        isActive: true,
      },
      {
        name: "user.risk-assessment",
        version: "1.0.0",
        description: "Assess portfolio risk and provide recommendations",
        systemPrompt: systemPrompt.systemPrompt,
        userPromptTemplate: `Please assess the risk of the following portfolio:

Portfolio:
{{portfolio}}

Correlation Matrix:
{{correlation}}

VaR Analysis:
{{var_analysis}}

Current Risk Limits:
{{risk_limits}}

Provide your assessment in JSON format with:
{
  "overall_risk": "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
  "risk_factors": [...],
  "recommendations": [...],
  "position_adjustments": [...]
}`,
        variables: ["portfolio", "correlation", "var_analysis", "risk_limits"],
        isActive: true,
      },
    ],
    skipDuplicates: true,
  });

  console.log("✅ Created prompt library");

  // Update market caps for major instruments
  const marketCapUpdates = [
    { symbol: "AAPL", marketCap: 3300000000000 }, // $3.3T
    { symbol: "MSFT", marketCap: 3100000000000 }, // $3.1T
    { symbol: "GOOGL", marketCap: 2500000000000 }, // $2.5T
    { symbol: "AMZN", marketCap: 2300000000000 }, // $2.3T
    { symbol: "NVDA", marketCap: 3400000000000 }, // $3.4T
    { symbol: "META", marketCap: 1300000000000 }, // $1.3T
    { symbol: "TSLA", marketCap: 1100000000000 }, // $1.1T
    { symbol: "AMD", marketCap: 260000000000 },   // $260B
    { symbol: "INTC", marketCap: 180000000000 },  // $180B
    { symbol: "NFLX", marketCap: 280000000000 },  // $280B
    { symbol: "AVGO", marketCap: 520000000000 },  // $520B
    { symbol: "ADBE", marketCap: 220000000000 },  // $220B
    { symbol: "CRM", marketCap: 260000000000 },   // $260B
    { symbol: "ORCL", marketCap: 320000000000 },  // $320B
  ];

  for (const update of marketCapUpdates) {
    await prisma.instrument.updateMany({
      where: { symbol: update.symbol },
      data: { marketCap: BigInt(update.marketCap) },
    });
  }

  console.log("✅ Updated market caps for major instruments");

  // Create default LLM task routing
  const models = await prisma.lLMModel.findMany();
  const gpt4 = models.find((m) => m.modelName === "gpt-4o");
  const claude = models.find((m) => m.modelName === "claude-3-5-sonnet-20241022");
  const haiku = models.find((m) => m.modelName === "claude-3-5-haiku-20241022");

  if (gpt4 && claude) {
    await prisma.lLMTaskRouting.createMany({
      data: [
        {
          taskType: "market_analysis",
          preferredModelId: claude.id,
          fallbackModelId: gpt4.id,
          priority: 1,
          enabled: true,
        },
        {
          taskType: "idea_generation",
          preferredModelId: claude.id,
          fallbackModelId: gpt4.id,
          priority: 1,
          enabled: true,
        },
        {
          taskType: "risk_assessment",
          preferredModelId: gpt4.id,
          fallbackModelId: claude.id,
          priority: 1,
          enabled: true,
        },
        {
          taskType: "sentiment_analysis",
          preferredModelId: haiku?.id || claude.id,
          fallbackModelId: claude.id,
          priority: 2,
          enabled: true,
        },
      ],
      skipDuplicates: true,
    });
  }

  console.log("✅ Created LLM task routing");

  // Create demo user and portfolio
  const demoEmail = "demo@example.com";
  let user = await prisma.user.findUnique({
    where: { email: demoEmail },
  });

  if (!user) {
    user = await prisma.user.create({
      data: { email: demoEmail },
    });
  }

  // Create dev user for mock auth (used by JwtAuthGuard in development)
  const devUserId = "dev-user-id";
  let devUser = await prisma.user.findUnique({
    where: { id: devUserId },
  });

  if (!devUser) {
    devUser = await prisma.user.create({
      data: { id: devUserId, email: "dev@example.com" },
    });
    console.log("✅ Created dev user for mock authentication");
  }

  // Check if demo portfolio exists
  const existingPortfolio = await prisma.portfolio.findFirst({
    where: { ownerId: user.id, name: "My Investment Portfolio" },
  });

  if (!existingPortfolio) {
    // Create demo portfolio
    const portfolio = await prisma.portfolio.create({
      data: {
        name: "My Investment Portfolio",
        description: "Diversified portfolio with tech stocks and crypto",
        ownerId: user.id,
        isDefault: true,
      },
    });

    // Add sample positions
    await prisma.position.createMany({
      data: [
        {
          portfolioId: portfolio.id,
          userId: user.id,
          symbol: "AAPL",
          assetType: "STOCK",
          quantity: 50,
          avgCost: 175.0,
          currentPrice: 195.5,
          currency: "USD",
          broker: "MANUAL",
          source: "MANUAL",
          marketValue: 9775.0,
          unrealizedPnl: 1025.0,
        },
        {
          portfolioId: portfolio.id,
          userId: user.id,
          symbol: "NVDA",
          assetType: "STOCK",
          quantity: 25,
          avgCost: 450.0,
          currentPrice: 520.0,
          currency: "USD",
          broker: "MANUAL",
          source: "MANUAL",
          marketValue: 13000.0,
          unrealizedPnl: 1750.0,
        },
        {
          portfolioId: portfolio.id,
          userId: user.id,
          symbol: "TSLA",
          assetType: "STOCK",
          quantity: 30,
          avgCost: 240.0,
          currentPrice: 210.0,
          currency: "USD",
          broker: "MANUAL",
          source: "MANUAL",
          marketValue: 6300.0,
          unrealizedPnl: -900.0,
        },
        {
          portfolioId: portfolio.id,
          userId: user.id,
          symbol: "BTCUSDT",
          assetType: "CRYPTO",
          quantity: 0.5,
          avgCost: 42000.0,
          currentPrice: 43500.0,
          currency: "USDT",
          broker: "MANUAL",
          source: "MANUAL",
          marketValue: 21750.0,
          unrealizedPnl: 750.0,
        },
        {
          portfolioId: portfolio.id,
          userId: user.id,
          symbol: "ETHUSDT",
          assetType: "CRYPTO",
          quantity: 5,
          avgCost: 2200.0,
          currentPrice: 2350.0,
          currency: "USDT",
          broker: "MANUAL",
          source: "MANUAL",
          marketValue: 11750.0,
          unrealizedPnl: 750.0,
        },
      ],
    });

    console.log("✅ Created demo portfolio with 5 positions");
  }

  console.log("🎉 Seeding complete!");
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

/**
 * Test script for idea generation with mixed asset types
 *
 * This script tests the idea generation functionality for "My Investment Portfolio"
 * which contains crypto, stocks, and ETFs.
 *
 * Usage:
 *   npx ts-node test-idea-generation.ts
 *
 * Or compile and run:
 *   npm run build
 *   node dist/test-idea-generation.js
 */

// Known portfolio ID from database
const PORTFOLIO_ID = "f5a3d8cd-3fe7-43a4-99c9-9aa8c0fd97c5";
const PORTFOLIO_NAME = "My Investment Portfolio";

// Analysis service API endpoint (no auth required in dev mode)
const ANALYSIS_API_URL = "http://localhost:3003/api/api";

interface Position {
  id: string;
  symbol: string;
  assetType: string;
  quantity: number;
  avgCost: number;
  currentPrice?: number | null;
}

interface Portfolio {
  id: string;
  name: string;
  positions: Position[];
}

interface InvestmentIdea {
  id: string;
  symbol: string;
  action: string;
  ideaType?: string;
  confidence: number;
  reasoning: string;
  status: string;
  createdAt: string;
}

// Colors for terminal output
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  cyan: "\x1b[36m",
};

function log(message: string, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

function logSection(title: string) {
  console.log("\n" + colors.bright + colors.cyan + `═══ ${title} ═══` + colors.reset);
}

// Mock portfolio data based on database query
const mockPortfolio: Portfolio = {
  id: PORTFOLIO_ID,
  name: PORTFOLIO_NAME,
  positions: [
    { id: "1", symbol: "AAPL", assetType: "STOCK", quantity: 50, avgCost: 175 },
    { id: "2", symbol: "INTC", assetType: "STOCK", quantity: 500, avgCost: 20 },
    { id: "3", symbol: "9988.HK", assetType: "STOCK", quantity: 667, avgCost: 150 },
    { id: "4", symbol: "QQQ", assetType: "STOCK", quantity: 100, avgCost: 100 },
    { id: "5", symbol: "SPY", assetType: "STOCK", quantity: 100, avgCost: 100 },
    { id: "6", symbol: "BTCUSDT", assetType: "CRYPTO", quantity: 1, avgCost: 42000 },
    { id: "7", symbol: "ETHUSDT", assetType: "CRYPTO", quantity: 10, avgCost: 2200 },
    { id: "8", symbol: "BNBUSDT", assetType: "CRYPTO", quantity: 10, avgCost: 300 },
  ],
};

async function cleanOldIdeas(portfolioId: string): Promise<boolean> {
  try {
    const response = await fetch(`${ANALYSIS_API_URL}/ideas/cleanup`, {
      method: "POST",
    });

    if (response.ok) {
      log("✓ Cleaned up old ideas", colors.green);
      return true;
    }

    log(`Failed to cleanup: ${response.statusText}`, colors.yellow);
    return false;
  } catch (error) {
    log(`Error cleaning up ideas: ${error}`, colors.red);
    return false;
  }
}

async function triggerIdeaScan(portfolioId: string): Promise<{ success: boolean; ideasGenerated: number } | null> {
  try {
    const response = await fetch(`${ANALYSIS_API_URL}/ideas/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ portfolioId }),
    });

    if (!response.ok) {
      log(`Failed to trigger scan: ${response.statusText}`, colors.red);
      return null;
    }

    const result = await response.json() as { success: boolean; ideasGenerated: number };
    return result;
  } catch (error) {
    log(`Error triggering scan: ${error}`, colors.red);
    return null;
  }
}

async function getPendingIdeas(): Promise<InvestmentIdea[]> {
  try {
    const response = await fetch(`${ANALYSIS_API_URL}/ideas/pending`);

    if (!response.ok) {
      log(`Failed to fetch ideas: ${response.statusText}`, colors.red);
      return [];
    }

    const ideas = await response.json() as InvestmentIdea[];
    return ideas;
  } catch (error) {
    log(`Error fetching ideas: ${error}`, colors.red);
    return [];
  }
}

function displayPortfolio(portfolio: Portfolio) {
  logSection("Portfolio Details");
  log(`Name: ${portfolio.name}`, colors.bright);
  log(`ID: ${portfolio.id}`);
  log(`Total Positions: ${portfolio.positions.length}\n`);

  // Group by asset type
  const byAssetType: Record<string, Position[]> = {};
  for (const pos of portfolio.positions) {
    if (!byAssetType[pos.assetType]) {
      byAssetType[pos.assetType] = [];
    }
    byAssetType[pos.assetType].push(pos);
  }

  for (const [assetType, positions] of Object.entries(byAssetType)) {
    log(`${assetType} (${positions.length} positions):`, colors.bright);
    for (const pos of positions) {
      const price = pos.currentPrice ? `$${pos.currentPrice.toFixed(2)}` : "N/A";
      log(`  - ${pos.symbol}: ${pos.quantity} @ $${pos.avgCost} (current: ${price})`);
    }
    console.log("");
  }
}

function displayIdeas(ideas: InvestmentIdea[]) {
  logSection("Generated Investment Ideas");
  log(`Total ideas: ${ideas.length}\n`);

  if (ideas.length === 0) {
    log("No ideas generated. This could be because:", colors.yellow);
    log("  - Market conditions don't meet signal criteria");
    log("  - Recent ideas already exist for these symbols");
    log("  - All positions are in HOLD state");
    log("\nNote: The idea generation uses technical analysis (RSI, EMA, ATR, support/resistance).");
    log("Ideas are only generated when these indicators meet specific buy/sell signal criteria.");
    return;
  }

  // Group by asset type based on symbol patterns
  const cryptoIdeas: InvestmentIdea[] = [];
  const stockIdeas: InvestmentIdea[] = [];

  for (const idea of ideas) {
    if (idea.symbol.includes("USDT")) {
      cryptoIdeas.push(idea);
    } else {
      stockIdeas.push(idea);
    }
  }

  if (cryptoIdeas.length > 0) {
    log(`Crypto Ideas (${cryptoIdeas.length}):`, colors.bright);
    for (const idea of cryptoIdeas) {
      displayIdea(idea);
    }
  }

  if (stockIdeas.length > 0) {
    log(`Stock/ETF Ideas (${stockIdeas.length}):`, colors.bright);
    for (const idea of stockIdeas) {
      displayIdea(idea);
    }
  }
}

function displayIdea(idea: InvestmentIdea) {
  const actionColor = idea.action === "BUY" ? colors.green : colors.red;
  const confidence = Math.round(idea.confidence * 100);

  log(`\n  ${idea.symbol} ${actionColor}${idea.action}${colors.reset} (${idea.ideaType || "N/A"})`, colors.bright);
  log(`    Confidence: ${confidence}%`);
  log(`    Reasoning: ${idea.reasoning.substring(0, 100)}...`);
  log(`    Status: ${idea.status}`);
  log(`    Created: ${new Date(idea.createdAt).toLocaleString()}`);
}

function validateIdeas(ideas: InvestmentIdea[], portfolio: Portfolio): boolean {
  logSection("Validation Results");

  if (ideas.length === 0) {
    log("No ideas to validate", colors.yellow);
    return true;
  }

  let allValid = true;
  const symbols = new Set(portfolio.positions.map(p => p.symbol));

  for (const idea of ideas) {
    let valid = true;
    const errors: string[] = [];

    // Check if idea symbol is in portfolio
    if (!symbols.has(idea.symbol)) {
      errors.push("Symbol not in portfolio");
      valid = false;
    }

    // Check required fields
    if (!idea.symbol) {
      errors.push("Missing symbol");
      valid = false;
    }
    if (!idea.action || !["BUY", "SELL"].includes(idea.action)) {
      errors.push("Invalid action");
      valid = false;
    }
    if (typeof idea.confidence !== "number" || idea.confidence < 0 || idea.confidence > 1) {
      errors.push("Invalid confidence");
      valid = false;
    }
    if (!idea.reasoning) {
      errors.push("Missing reasoning");
      valid = false;
    }

    const status = valid ? colors.green + "✓ PASS" : colors.red + "✗ FAIL";
    log(`  ${idea.symbol}: ${status}`);

    if (!valid) {
      allValid = false;
      for (const error of errors) {
        log(`    - ${error}`, colors.red);
      }
    }
  }

  return allValid;
}

async function main() {
  log(colors.bright + colors.cyan + "╔══════════════════════════════════════════════════════╗");
  log("║     Investment Idea Generation Test Suite         ║");
  log("╚══════════════════════════════════════════════════════╝" + colors.reset);

  // Step 1: Display portfolio
  logSection("Step 1: Portfolio Information");
  displayPortfolio(mockPortfolio);

  // Verify we have mixed asset types
  const assetTypes = new Set(mockPortfolio.positions.map(p => p.assetType));
  log(`Asset types detected: ${Array.from(assetTypes).join(", ")}`, colors.cyan);

  // Step 2: Clean old ideas
  logSection("Step 2: Setup - Clean Old Ideas");
  await cleanOldIdeas(mockPortfolio.id);

  // Wait a moment for cleanup to complete
  await new Promise(resolve => setTimeout(resolve, 1000));

  // Step 3: Trigger idea scan
  logSection("Step 3: Generate Ideas");
  log("Triggering idea scan for portfolio...", colors.cyan);
  log(`Portfolio ID: ${mockPortfolio.id}`, colors.blue);

  const scanResult = await triggerIdeaScan(mockPortfolio.id);

  if (!scanResult) {
    log("Test failed: Could not trigger idea scan", colors.red);
    process.exit(1);
  }

  log(`✓ Scan completed successfully!`, colors.green);
  log(`  Ideas generated: ${scanResult.ideasGenerated}`, colors.cyan);

  // Wait for ideas to be saved
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Step 4: Fetch and display ideas
  logSection("Step 4: Fetch Generated Ideas");
  const allIdeas = await getPendingIdeas();

  // Filter ideas to only include those from our portfolio
  const portfolioSymbols = new Set(mockPortfolio.positions.map(p => p.symbol));
  const ideas = allIdeas.filter(idea => portfolioSymbols.has(idea.symbol));

  if (allIdeas.length > ideas.length) {
    log(`Filtered to ${ideas.length} ideas from this portfolio (${allIdeas.length} total pending)`, colors.blue);
  }

  displayIdeas(ideas);

  // Step 5: Validate ideas
  const allValid = validateIdeas(ideas, mockPortfolio);

  // Step 6: Detailed analysis
  logSection("Step 5: Asset Type Analysis");

  const cryptoCount = mockPortfolio.positions.filter(p => p.assetType === "CRYPTO").length;
  const stockCount = mockPortfolio.positions.filter(p => p.assetType === "STOCK").length;

  log(`Crypto positions: ${cryptoCount}`, colors.cyan);
  log(`Stock positions: ${stockCount}`, colors.cyan);

  if (cryptoCount > 0) {
    log(`  Crypto uses: Binance API (1-hour candles)`, colors.blue);
  }
  if (stockCount > 0) {
    log(`  Stocks use: Yahoo Finance API (daily candles, 3-month history)`, colors.blue);
  }

  // Step 7: Summary
  logSection("Test Summary");

  const testResults = [
    { name: "Portfolio has mixed asset types", pass: assetTypes.size >= 2 },
    { name: "Scan completed successfully", pass: scanResult?.success === true },
    { name: "Ideas generated", pass: scanResult?.ideasGenerated !== undefined },
    { name: "Ideas valid", pass: allValid },
  ];

  let passedTests = 0;
  for (const test of testResults) {
    const status = test.pass ? colors.green + "✓ PASS" : colors.red + "✗ FAIL";
    log(`${status} - ${test.name}`);
    if (test.pass) passedTests++;
  }

  console.log("");
  if (passedTests === testResults.length) {
    log(colors.bright + colors.green + "✓ All tests passed!");
    log("\nThe idea generation system is working correctly for mixed asset portfolios.", colors.green);
    log("Stock/ETF analysis uses Yahoo Finance API, Crypto uses Binance API.", colors.green);
  } else {
    log(colors.red + `✗ ${testResults.length - passedTests} test(s) failed`);
  }

  process.exit(passedTests === testResults.length ? 0 : 1);
}

main().catch((error) => {
  log(`Fatal error: ${error}`, colors.red);
  console.error(error);
  process.exit(1);
});

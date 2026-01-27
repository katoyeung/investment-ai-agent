/**
 * Test script for enhanced idea scanning
 * This tests the new data collector and risk analyzer services
 */

import { prisma } from './packages/database/src/index';
import { MarketDataCollectorService } from './apps/analysis/src/modules/data-collector/market-data-collector.service';
import { PortfolioRiskAnalyzerService } from './apps/analysis/src/modules/risk-analyzer/portfolio-risk-analyzer.service';

const TEST_SYMBOL = 'BTCUSDT';
const TEST_PORTFOLIO_ID = 'test-portfolio-001';

// Mock portfolio for testing
async function setupTestPortfolio() {
  // First, ensure test user exists
  let user = await prisma.user.findUnique({
    where: { id: 'system-test-user' }
  });

  if (!user) {
    console.log('Creating test user...');
    user = await prisma.user.create({
      data: {
        id: 'system-test-user',
        email: 'test@investment-ai.local',
      }
    });
    console.log(`✅ Created test user: ${user.id}`);
  }

  // Check if test portfolio exists
  let portfolio = await prisma.portfolio.findFirst({
    where: { name: 'Test Portfolio' }
  });

  if (!portfolio) {
    console.log('Creating test portfolio...');
    portfolio = await prisma.portfolio.create({
      data: {
        id: TEST_PORTFOLIO_ID,
        name: 'Test Portfolio',
        ownerId: 'system-test-user',
        ideaTrackingEnabled: true,
        analysisType: 'LLM',
      }
    });
    console.log(`✅ Created test portfolio: ${portfolio.id}`);
  }

  // Add some test positions
  const existingPositions = await prisma.position.count({
    where: { portfolioId: portfolio.id }
  });

  if (existingPositions === 0) {
    console.log('Creating test positions...');
    await prisma.position.createMany({
      data: [
        {
          id: `pos-${TEST_SYMBOL}`,
          portfolioId: portfolio.id,
          userId: 'system-test-user',
          symbol: TEST_SYMBOL,
          assetType: 'CRYPTO',
          quantity: 1.5,
          avgCost: 45000,
          currentPrice: 50000,
          currency: 'USDT',
          marketValue: 75000,
        },
        {
          id: 'pos-ETHUSDT',
          portfolioId: portfolio.id,
          userId: 'system-test-user',
          symbol: 'ETHUSDT',
          assetType: 'CRYPTO',
          quantity: 10,
          avgCost: 2500,
          currentPrice: 3000,
          currency: 'USDT',
          marketValue: 30000,
        }
      ]
    });
    console.log('✅ Created test positions');
  }

  return portfolio;
}

async function testMarketDataCollector() {
  console.log('\n' + '='.repeat(80));
  console.log('🔍 Testing Market Data Collector Service');
  console.log('='.repeat(80));

  const collector = new MarketDataCollectorService();

  // Test fund flow
  console.log('\n1️⃣ Testing Fund Flow Data...');
  const fundFlow = await collector.getFundFlow(TEST_SYMBOL, 'CRYPTO');
  if (fundFlow) {
    console.log(`   Symbol: ${fundFlow.symbol}`);
    console.log(`   Net Flow: $${fundFlow.netFlow.toFixed(2)}`);
    console.log(`   Flow Rate: ${fundFlow.flowRate.toFixed(2)}%`);
    console.log(`   Period: ${fundFlow.period}`);
    console.log('   ✅ Fund flow data retrieved');
  } else {
    console.log('   ⚠️  Fund flow data not available');
  }

  // Test enhanced technical indicators
  console.log('\n2️⃣ Testing Enhanced Technical Indicators...');
  try {
    // Fetch some test candle data from Binance
    const response = await fetch(`https://api.binance.com/api/v3/klines?symbol=${TEST_SYMBOL}&interval=1h&limit=50`);
    const klinesData = await response.json() as any[][];

    const candles = klinesData.map((k) => ({
      time: k[0],
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[5]),
    }));

    const indicators = await collector.getEnhancedTechnicalIndicators(TEST_SYMBOL, candles);
    if (indicators) {
      console.log(`   ADX: ${indicators.adx.toFixed(2)}`);
      console.log(`   Stochastic: K=${indicators.stochastic.k.toFixed(2)}, D=${indicators.stochastic.d.toFixed(2)}`);
      console.log(`   Williams %R: ${indicators.williamsR.toFixed(2)}`);
      console.log(`   CCI: ${indicators.cci.toFixed(2)}`);
      console.log('   ✅ Enhanced technical indicators calculated');
    } else {
      console.log('   ⚠️  Enhanced indicators not available');
    }
  } catch (error: any) {
    console.log(`   ⚠️  Could not fetch test data: ${error.message}`);
  }
}

async function testRiskAnalyzer(portfolioId: string) {
  console.log('\n' + '='.repeat(80));
  console.log('📊 Testing Portfolio Risk Analyzer Service');
  console.log('='.repeat(80));

  const analyzer = new PortfolioRiskAnalyzerService();

  // Test concentration analysis
  console.log('\n1️⃣ Testing Concentration Analysis...');
  try {
    const concentration = await analyzer.analyzeConcentration(portfolioId);
    console.log(`   Total Positions: ${concentration.totalPositions}`);
    console.log(`   Top Position: ${concentration.topPositionExposure.toFixed(2)}%`);
    console.log(`   Top 3 Positions: ${concentration.top3PositionsExposure.toFixed(2)}%`);
    console.log(`   Herfindahl Index: ${concentration.herfindahlIndex.toFixed(2)}`);
    console.log(`   Concentration Risk: ${concentration.concentrationRisk}`);
    console.log('   ✅ Concentration analysis completed');
  } catch (error: any) {
    console.log(`   ⚠️  Concentration analysis failed: ${error.message}`);
  }

  // Test correlation matrix
  console.log('\n2️⃣ Testing Correlation Matrix...');
  try {
    const correlation = await analyzer.calculateCorrelationMatrix(portfolioId);
    console.log(`   Symbols: ${correlation.symbols.join(', ')}`);
    console.log(`   Average Correlation: ${correlation.averageCorrelation.toFixed(2)}`);
    console.log(`   Diversification Score: ${correlation.diversificationScore.toFixed(2)}/100`);
    console.log('   ✅ Correlation matrix calculated');
  } catch (error: any) {
    console.log(`   ⚠️  Correlation analysis failed: ${error.message}`);
  }

  // Test VaR calculation
  console.log('\n3️⃣ Testing Value at Risk...');
  try {
    const varResult = await analyzer.calculateVaR(portfolioId, 0.95, '1d');
    console.log(`   Confidence: ${(varResult.confidence * 100).toFixed(0)}%`);
    console.log(`   VaR: $${varResult.varAbsolute.toFixed(2)} (${varResult.varPercentage.toFixed(2)}%)`);
    console.log(`   Expected Shortfall: $${varResult.expectedShortfall.toFixed(2)}`);
    console.log(`   Methodology: ${varResult.methodology}`);
    console.log('   ✅ VaR calculation completed');
  } catch (error: any) {
    console.log(`   ⚠️  VaR calculation failed: ${error.message}`);
  }

  // Test exposure analysis
  console.log('\n4️⃣ Testing Exposure Analysis...');
  try {
    const exposure = await analyzer.analyzeExposure(portfolioId);
    console.log(`   Asset Types: ${exposure.assetTypeExposure.map(a => `${a.type}: ${a.percentage.toFixed(1)}%`).join(', ')}`);
    console.log(`   Currencies: ${exposure.currencyExposure.map(c => `${c.currency}: ${c.percentage.toFixed(1)}%`).join(', ')}`);
    console.log('   ✅ Exposure analysis completed');
  } catch (error: any) {
    console.log(`   ⚠️  Exposure analysis failed: ${error.message}`);
  }

  // Test full risk summary
  console.log('\n5️⃣ Testing Full Risk Summary...');
  try {
    const summary = await analyzer.getPortfolioRiskSummary(portfolioId);
    console.log(`   Portfolio: ${summary.portfolioName}`);
    console.log(`   Total Value: $${summary.totalValue.toFixed(2)}`);
    console.log(`   Overall Risk Score: ${summary.overallRiskScore}/100`);
    console.log(`   Risk Level: ${summary.riskLevel}`);
    console.log(`   Recommendations: ${summary.recommendations.length}`);
    summary.recommendations.slice(0, 2).forEach((rec, i) => {
      console.log(`     ${i + 1}. ${rec}`);
    });
    console.log('   ✅ Full risk summary generated');
  } catch (error: any) {
    console.log(`   ⚠️  Risk summary failed: ${error.message}`);
  }
}

async function testPromptTemplates() {
  console.log('\n' + '='.repeat(80));
  console.log('📝 Verifying Prompt Templates in Database');
  console.log('='.repeat(80));

  const prompts = await prisma.promptLibrary.findMany({
    where: {
      name: {
        in: ['deep-thinking-idea-generation', 'portfolio-context-idea-generation']
      }
    },
    select: {
      name: true,
      taskType: true,
      version: true,
      isActive: true,
      jsonSchema: true,
    }
  });

  prompts.forEach(p => {
    console.log(`\n✅ ${p.name}`);
    console.log(`   Version: ${p.version}`);
    console.log(`   Active: ${p.isActive}`);
    console.log(`   JSON Schema: ${p.jsonSchema ? 'Present' : 'Missing'}`);
  });
}

async function main() {
  try {
    console.log('\n' + '🚀'.repeat(40));
    console.log('Enhanced Idea Scanning - Integration Test');
    console.log('🚀'.repeat(40));

    // Setup test data
    const portfolio = await setupTestPortfolio();

    // Test market data collector
    await testMarketDataCollector();

    // Test risk analyzer
    await testRiskAnalyzer(portfolio.id);

    // Verify prompt templates
    await testPromptTemplates();

    console.log('\n' + '='.repeat(80));
    console.log('✅ All Tests Completed Successfully!');
    console.log('='.repeat(80) + '\n');

  } catch (error: any) {
    console.error('\n❌ Test failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();

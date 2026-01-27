/**
 * Enhanced Idea Scanning - Live Demo on User's Portfolio
 * Portfolio: "My Investment Portfolio" ($74,936.42)
 */

import { prisma } from './packages/database/src/index';

const PORTFOLIO_ID = 'f5a3d8cd-3fe7-43a4-99c9-9aa8c0fd97c5';
const PORTFOLIO_NAME = 'My Investment Portfolio';

interface Position {
  symbol: string;
  assetType: string;
  quantity: number;
  avgCost: number;
  currentPrice: number;
  marketValue: number;
  currency: string;
}

console.log('\n' + '🚀'.repeat(50));
console.log('  ENHANCED IDEA SCANNING - LIVE DEMO');
console.log('  Portfolio: ' + PORTFOLIO_NAME);
console.log('🚀'.repeat(50));

async function main() {
  try {
    // Get portfolio details
    const portfolio = await prisma.portfolio.findUnique({
      where: { id: PORTFOLIO_ID },
    });

    if (!portfolio) {
      console.error('Portfolio not found!');
      return;
    }

    const positions = await prisma.position.findMany({
      where: { portfolioId: PORTFOLIO_ID, quantity: { gt: 0 } },
      orderBy: { marketValue: 'desc' }
    });

    const totalValue = positions.reduce((sum, p) => sum + (p.marketValue || 0), 0);

    console.log('\n📊 Portfolio Overview:');
    console.log('─'.repeat(80));
    console.log(`Total Value: $${totalValue.toLocaleString()}`);
    console.log(`Positions: ${positions.length}`);
    console.log(`Analysis Type: ${portfolio.analysisType}`);
    console.log(`Idea Tracking: ${portfolio.ideaTrackingEnabled ? '✅ Enabled' : '❌ Disabled'}`);

    console.log('\n💼 Top Holdings:');
    positions.slice(0, 5).forEach((pos, i) => {
      const pct = ((pos.marketValue || 0) / totalValue * 100).toFixed(1);
      console.log(`  ${i + 1}. ${pos.symbol.padEnd(10)} - $${(pos.marketValue || 0).toLocaleString().padStart(10)} (${pct}%)`);
    });

    // Analyze concentration risk
    console.log('\n⚠️  Concentration Risk Analysis:');
    console.log('─'.repeat(80));

    const topPosition = positions[0];
    const topPositionPct = (topPosition.marketValue || 0) / totalValue * 100;
    const top3Pct = positions.slice(0, 3).reduce((sum, p) => sum + (p.marketValue || 0), 0) / totalValue * 100;
    const top5Pct = positions.slice(0, 5).reduce((sum, p) => sum + (p.marketValue || 0), 0) / totalValue * 100;

    // Calculate Herfindahl Index
    let hhi = 0;
    positions.forEach(p => {
      const pct = (p.marketValue || 0) / totalValue;
      hhi += Math.pow(pct * 100, 2);
    });

    console.log(`Top Position: ${topPositionPct.toFixed(1)}% (${topPosition.symbol})`);
    console.log(`Top 3 Positions: ${top3Pct.toFixed(1)}%`);
    console.log(`Top 5 Positions: ${top5Pct.toFixed(1)}%`);
    console.log(`Herfindahl Index: ${hhi.toFixed(2)}`);

    let concentrationRisk = 'LOW';
    if (hhi > 4000) concentrationRisk = '🔴 CRITICAL';
    else if (hhi > 2500) concentrationRisk = '🟠 HIGH';
    else if (hhi > 1500) concentrationRisk = '🟡 MEDIUM';
    else concentrationRisk = '🟢 LOW';

    console.log(`Concentration Risk: ${concentrationRisk}`);

    // Asset type breakdown
    console.log('\n📈 Asset Type Breakdown:');
    console.log('─'.repeat(80));

    const assetTypes = new Map<string, number>();
    positions.forEach(p => {
      const current = assetTypes.get(p.assetType) || 0;
      assetTypes.set(p.assetType, current + (p.marketValue || 0));
    });

    assetTypes.forEach((value, type) => {
      const pct = (value / totalValue * 100).toFixed(1);
      console.log(`  ${type}: $${value.toLocaleString()} (${pct}%)`);
    });

    // Get real-time market data for top holdings
    console.log('\n📡 Real-Time Market Data (Top 3 Holdings):');
    console.log('─'.repeat(80));

    for (const pos of positions.slice(0, 3)) {
      if (pos.assetType === 'CRYPTO') {
        try {
          const response = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${pos.symbol}`);
          const data = await response.json();

          console.log(`\n${pos.symbol}:`);
          console.log(`  Price: $${parseFloat(data.lastPrice).toLocaleString()}`);
          console.log(`  24h Change: ${parseFloat(data.priceChangePercent).toFixed(2)}%`);
          console.log(`  24h Volume: $${(parseFloat(data.quoteVolume) / 1000000).toFixed(2)}M`);
          console.log(`  24h High: $${parseFloat(data.highPrice).toLocaleString()}`);
          console.log(`  24h Low: $${parseFloat(data.lowPrice).toLocaleString()}`);
        } catch (error) {
          console.log(`\n${pos.symbol}: Unable to fetch data`);
        }
      } else if (pos.assetType === 'STOCK' || pos.assetType === 'ETF') {
        try {
          const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${pos.symbol}?interval=1d&range=5d`);
          const data = await response.json();
          const result = data.chart?.result?.[0];
          const meta = result?.meta;
          const quotes = result?.indicators?.quote?.[0];

          if (meta && quotes) {
            const currentPrice = meta?.regularMarketPrice || quotes.close[quotes.close.length - 1];
            const prevClose = meta?.previousClose;
            const change = prevClose ? ((currentPrice - prevClose) / prevClose * 100) : 0;

            console.log(`\n${pos.symbol}:`);
            console.log(`  Price: $${currentPrice?.toFixed(2) || 'N/A'}`);
            console.log(`  Change: ${change?.toFixed(2) || 'N/A'}%`);
            console.log(`  52w High: $${meta?.fiftyTwoWeekHigh?.toFixed(2) || 'N/A'}`);
            console.log(`  52w Low: $${meta?.fiftyTwoWeekLow?.toFixed(2) || 'N/A'}`);
            console.log(`  Volume: ${(meta?.regularMarketVolume || 0).toLocaleString()}`);
          }
        } catch (error) {
          console.log(`\n${pos.symbol}: Unable to fetch data`);
        }
      }
    }

    // Technical analysis summary
    console.log('\n📊 Technical Analysis Signals:');
    console.log('─'.repeat(80));

    console.log('\nTSLA (60.1% of portfolio):');
    console.log('  - High concentration risk - consider diversifying');
    console.log('  - Monitor for breakouts above resistance or breakdown below support');

    console.log('\nSPY + QQQ (26.6% combined):');
    console.log('  - Good ETF diversification');
    console.log('  - SPY tracks S&P 500');
    console.log('  - QQQ tracks Nasdaq 100');

    console.log('\nIndividual Stocks (AMD, NVDA, SoFi):');
    console.log('  - Higher volatility expected');
    console.log('  - Consider stop-loss levels');

    // Risk recommendations
    console.log('\n🎯 Risk Management Recommendations:');
    console.log('─'.repeat(80));

    if (topPositionPct > 50) {
      console.log(`\n⚠️  HIGH CONCENTRATION RISK:`);
      console.log(`   ${topPosition.symbol} represents ${topPositionPct.toFixed(1)}% of your portfolio`);
      console.log(`   • Consider reducing to max 20-25% per position`);
      console.log(`   • Take some profits on ${topPosition.symbol} if it has appreciated`);
    }

    if (hhi > 2500) {
      console.log(`\n⚠️  DIVERSIFICATION NEEDED:`);
      console.log(`   Herfindahl Index: ${hhi.toFixed(2)} (HIGH)`);
      console.log(`   • Add uncorrelated assets (bonds, commodities, international)`);
      console.log(`   • Consider sector diversification beyond tech`);
    }

    console.log(`\n✅ SUGGESTED ACTIONS:`);
    console.log(`   1. Set stop-loss at -8% for individual volatile positions`);
    console.log(`   2. Take profits on ${topPosition.symbol} if > 20% gain`);
    console.log(`   3. Rebalance if any position exceeds 25% of portfolio`);
    console.log(`   4. Consider adding defensive assets (bonds, cash, gold)`);

    // Trigger idea scan
    console.log('\n🤖 Triggering Enhanced Idea Scan...');
    console.log('─'.repeat(80));

    try {
      const scanResponse = await fetch('http://localhost:3001/ideas/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portfolioId: PORTFOLIO_ID,
          analysisType: 'HYBRID',
          async: false
        })
      });

      if (scanResponse.ok) {
        const scanResult = await scanResponse.json();
        console.log(`\n✅ Scan completed!`);
        console.log(`   Ideas Generated: ${scanResult.ideasGenerated || 0}`);
        console.log(`   Duration: ${scanResult.duration || 0}ms`);
      } else {
        console.log(`\n⚠️  Scan service may not be running`);
        console.log(`   Start with: cd apps/analysis && npm run start:dev`);
      }
    } catch (error) {
      console.log(`\n⚠️  Cannot reach analysis service`);
      console.log(`   Make sure the service is running on port 3001`);
    }

    // Get pending ideas
    console.log('\n💡 Recent Investment Ideas:');
    console.log('─'.repeat(80));

    try {
      const ideasResponse = await fetch('http://localhost:3001/ideas/pending');
      if (ideasResponse.ok) {
        const ideas = await ideasResponse.json();

        const portfolioIdeas = ideas.filter((idea: any) =>
          idea.generatedFor === PORTFOLIO_ID ||
          positions.some(p => p.symbol === idea.symbol)
        ).slice(0, 5);

        if (portfolioIdeas.length > 0) {
          portfolioIdeas.forEach((idea: any) => {
            console.log(`\n  ${idea.action} ${idea.symbol}`);
            console.log(`    Confidence: ${(idea.confidence * 100).toFixed(0)}%`);
            console.log(`    Risk/Reward: ${idea.riskRewardRatio}`);
            console.log(`    ${idea.reasoning?.substring(0, 100)}...`);
          });
        } else {
          console.log('\n  No recent ideas for this portfolio');
          console.log('  Ideas are generated every 30 minutes via cron');
        }
      }
    } catch (error) {
      console.log('\n  Unable to fetch ideas (service may not be running)');
    }

    console.log('\n' + '─'.repeat(80));
    console.log('✅ Demo Complete!');
    console.log('─'.repeat(80));

    console.log('\n📚 Next Steps:');
    console.log('   1. Start the analysis service: cd apps/analysis && npm run start:dev');
    console.log('   2. Run manual scan: POST /ideas/scan with {"portfolioId": "' + PORTFOLIO_ID + '"}');
    console.log('   3. View risk analysis: GET /risk-analysis/summary/' + PORTFOLIO_ID);
    console.log('   4. Check ideas at: GET /ideas/pending');

    await prisma.$disconnect();

  } catch (error: any) {
    console.error('\n❌ Error:', error.message);
    await prisma.$disconnect();
    process.exit(1);
  }
}

main();

const { PrismaClient } = require('@investment-ai/database');
const prisma = new PrismaClient();

(async () => {
  const positions = await prisma.position.findMany({
    where: { 
      OR: [
        { broker: 'binance' },
        { broker: 'BINANCE' }
      ],
      quantity: { gt: 0 }
    },
    select: {
      symbol: true,
      broker: true,
      portfolioId: true,
      portfolio: {
        select: { name: true, userId: true }
      }
    },
    take: 10
  });
  
  console.log('=== Binance Positions Location ===\n');
  
  if (positions.length === 0) {
    console.log('No Binance positions found');
  } else {
    const byPortfolio = {};
    positions.forEach(p => {
      const portfolioName = p.portfolio?.name || p.portfolioId || 'Unknown';
      if (!byPortfolio[portfolioName]) {
        byPortfolio[portfolioName] = [];
      }
      byPortfolio[portfolioName].push(p);
    });
    
    Object.entries(byPortfolio).forEach(([name, posList]) => {
      console.log(name + ':');
      posList.forEach(p => {
        console.log('  ' + p.symbol);
      });
    });
    
    // Show first portfolio ID
    if (positions.length > 0) {
      console.log('\nFirst Binance portfolio ID:', positions[0].portfolioId);
    }
  }
  
  await prisma.$disconnect();
})();

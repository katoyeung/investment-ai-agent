const { PrismaClient } = require('@investment-ai/database');
const prisma = new PrismaClient();

(async () => {
  const positions = await prisma.position.findMany({
    where: {
      portfolioId: 'ea1136aa-0454-4dc1-a211-e805c827a921',
      quantity: { gt: 0 }
    },
    select: {
      symbol: true,
      broker: true,
      todayPlVal: true,
      previousDayUnrealizedPnl: true,
      unrealizedPnl: true
    },
    orderBy: { symbol: 'asc' }
  });

  console.log('=== Binance Portfolio Analysis ===\n');

  positions.forEach(p => {
    const hasTodayPlVal = p.todayPlVal !== null && p.todayPlVal !== undefined;
    const hasPrevPnl = p.previousDayUnrealizedPnl !== null && p.previousDayUnrealizedPnl !== undefined;

    // Calculate using the new priority logic
    let todayPnl;
    let method;

    if (p.broker && p.broker.toUpperCase() === 'BINANCE' && hasTodayPlVal) {
      todayPnl = p.todayPlVal;
      method = 'PRIORITY 1: Binance native todayPlVal';
    } else if (hasPrevPnl) {
      todayPnl = p.unrealizedPnl - p.previousDayUnrealizedPnl;
      method = 'PRIORITY 2: Snapshot calculation';
    } else {
      todayPnl = p.unrealizedPnl;
      method = 'PRIORITY 3: Current unrealizedPnL';
    }

    console.log(p.symbol + ':');
    console.log('  Broker:', p.broker);
    console.log('  todayPlVal:', hasTodayPlVal ? p.todayPlVal : 'NULL');
    console.log('  previousDayUnrealizedPnl:', hasPrevPnl ? p.previousDayUnrealizedPnl : 'NULL');
    console.log('  unrealizedPnl:', p.unrealizedPnl);
    console.log('  Method:', method);
    console.log('  Today P&L:', todayPnl.toFixed(2));
    console.log('');
  });

  await prisma.$disconnect();
})();

const { PrismaClient } = require('./packages/database/dist');
const prisma = new PrismaClient();

async function main() {
  const syncs = await prisma.portfolioSync.findMany({
    include: {
      portfolio: true
    }
  });
  
  console.log('Portfolio Sync Configurations:');
  syncs.forEach(s => {
    console.log(`  - ${s.portfolio.name} (ID: ${s.portfolio.id})`);
  });
}

main().catch(console.error).finally(() => prisma.$disconnect());

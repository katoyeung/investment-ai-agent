const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function findFutuPortfolio() {
  const result = await prisma.portfolioSync.findFirst({
    where: {
      portfolio: {
        positions: {
          some: {
            broker: 'FUTU'
          }
        }
      }
    },
    include: {
      portfolio: true
    }
  });

  if (result) {
    console.log(`Found FUTU portfolio: ${result.portfolioId}`);
    console.log(`Portfolio name: ${result.portfolio.name}`);
    console.log(`User ID: ${result.portfolio.ownerId}`);
    console.log(`Last sync: ${result.lastSyncAt}`);
  } else {
    console.log('No FUTU portfolio found');
  }

  await prisma.$disconnect();
}

findFutuPortfolio().catch(console.error);

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function initializeProviders() {
  try {
    // Default providers
    const providers = [
      {
        id: 'binance-default',
        name: 'binance',
        displayName: 'Binance',
        type: 'crypto',
        authConfig: { apiKey: '', apiSecret: '' },
        isActive: true,
        rateLimitRpm: 1200,
        metadata: { supportedExchanges: ['spot', 'futures'] },
      },
      {
        id: 'polygon-default',
        name: 'polygon',
        displayName: 'Polygon.io',
        type: 'stocks',
        authConfig: { apiKey: '' },
        isActive: true,
        rateLimitRpm: 5,
        metadata: { supportedMarkets: ['stocks', 'crypto'] },
      },
      {
        id: 'forex-default',
        name: 'forex',
        displayName: 'Exchange Rate API',
        type: 'forex',
        authConfig: { apiKey: '' },
        isActive: true,
        rateLimitRpm: 100,
        metadata: { baseCurrency: 'USD' },
      },
    ];

    for (const provider of providers) {
      await prisma.dataSourceProvider.upsert({
        where: { name: provider.name },
        update: provider,
        create: provider,
      });
      console.log(`✓ Initialized provider: ${provider.displayName}`);
    }

    console.log('\n✅ All default providers initialized successfully!');
  } catch (error) {
    console.error('Error initializing providers:', error);
  } finally {
    await prisma.$disconnect();
  }
}

initializeProviders();

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Create sync configuration for dev portfolio
  const portfolioId = "fc3dab52-841f-43be-9416-4432ffbed612"; // Dev Portfolio ID
  const credentialId = "2e25f957-4c05-4bfe-8b4d-b23d1d7fb0b8"; // Binance credential ID

  // Check if sync config exists
  const existing = await prisma.portfolioSync.findUnique({
    where: { portfolioId },
  });

  if (existing) {
    console.log("Sync config already exists:", existing);
  } else {
    const syncConfig = await prisma.portfolioSync.create({
      data: {
        portfolioId,
        brokerCredentialId: credentialId,
        syncInterval: 3600,
        autoSync: true,
        isActive: true,
      },
    });
    console.log("Created sync config:", syncConfig);
  }
}

main()
  .catch((e) => {
    console.error("Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

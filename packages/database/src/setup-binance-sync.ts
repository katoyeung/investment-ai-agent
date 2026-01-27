import { PrismaClient } from "@prisma/client";
import { config } from "dotenv";
import { join } from "path";

// Load .env from root
config({ path: join(__dirname, "../../../.env") });

const prisma = new PrismaClient();

async function main() {
  console.log("DATABASE_URL:", process.env.DATABASE_URL?.substring(0, 50) + "...");
  
  // Get Binance credentials
  const binanceCred = await prisma.brokerCredential.findFirst({
    where: { type: "BINANCE" }
  });

  if (!binanceCred) {
    console.error("No Binance credential found in database!");
    const allCreds = await prisma.brokerCredential.findMany();
    console.log("Available credentials:");
    allCreds.forEach(c => console.log(`- ${c.id}: ${c.type}`));
    return;
  }

  console.log("✅ Found Binance credential:", binanceCred.id);

  // Our new portfolio ID
  const portfolioId = "ea1136aa-0454-4dc1-a211-e805c827a921"; // Binance (Stella)

  // Check if sync config exists
  const existing = await prisma.portfolioSync.findUnique({
    where: { portfolioId },
  });

  if (existing) {
    console.log("Sync config already exists:", existing);
  } else {
    console.log(`Creating sync config for portfolio ${portfolioId}...`);
    const syncConfig = await prisma.portfolioSync.create({
      data: {
        portfolioId,
        brokerCredentialId: binanceCred.id,
        syncInterval: 3600,
        autoSync: true,
        isActive: true,
      },
    });
    console.log("✅ Created sync config:", syncConfig.id);
    console.log(`   Portfolio: Binance (Stella)`);
    console.log(`   Broker: Binance`);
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

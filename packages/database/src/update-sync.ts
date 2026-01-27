import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const portfolioId = "fc3dab52-841f-43be-9416-4432ffbed612";
  const credentialId = "d6e004f4-e0d7-4515-841c-eff89ab0e82e"; // New credential ID

  await prisma.portfolioSync.update({
    where: { portfolioId },
    data: { brokerCredentialId: credentialId },
  });

  console.log("Updated sync config with new credential ID");
}

main()
  .catch((e) => {
    console.error("Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

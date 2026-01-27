import { PrismaClient } from './src';

const prisma = new PrismaClient();

async function main() {
  const portfolioId = 'ea1136aa-0454-4dc1-a211-e805c827a921';
  const newCredentialId = '9e282bf3-6066-4580-a56e-ad4d9bafa8fe';
  
  const updated = await prisma.portfolioSync.update({
    where: { portfolioId },
    data: { brokerCredentialId: newCredentialId }
  });
  
  console.log('Updated portfolio sync with credential:', updated.brokerCredentialId);
  
  await prisma.$disconnect();
}

main().catch(console.error);

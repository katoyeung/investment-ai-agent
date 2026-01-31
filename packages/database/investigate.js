const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const credentialId = '7cb3f2f9-fe52-456d-8cab-167cd78f32c9';
  const userId = '6cd78582-f4a7-42fd-b37b-ecd7392d0f97';

  console.log('=== Investigation ===\n');

  // Check the credential
  const credential = await prisma.brokerCredential.findUnique({
    where: { id: credentialId },
    include: { broker: true }
  });

  if (!credential) {
    console.log('❌ Credential not found!');
    return;
  }

  console.log('Credential you selected:');
  console.log('  ID:', credential.id);
  console.log('  Owner User ID:', credential.userId);
  console.log('  Broker:', credential.broker.name);
  console.log('  Name:', credential.name);
  console.log('');

  // Check your user
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true }
  });

  console.log('Your logged-in user:');
  console.log('  ID:', user.id);
  console.log('  Email:', user.email);
  console.log('');

  console.log('Match?', credential.userId === userId ? 'YES ✅' : 'NO ❌');

  // Check all users in database
  console.log('\n=== All Users in Database ===');
  const allUsers = await prisma.user.findMany({
    select: { id: true, email: true }
  });

  allUsers.forEach(u => {
    const isCurrent = u.id === userId ? ' (YOU)' : '';
    const isCredOwner = u.id === credential.userId ? ' (CREDENTIAL OWNER)' : '';
    console.log(`  ${u.email}${isCurrent}${isCredOwner}`);
    console.log(`    ID: ${u.id}`);
  });

  // Check all credentials for the user
  console.log('\n=== All Credentials for Your User ===');
  const userCredentials = await prisma.brokerCredential.findMany({
    where: { userId: userId },
    include: { broker: true }
  });

  console.log(`Found ${userCredentials.length} credential(s):`);
  if (userCredentials.length === 0) {
    console.log('  NONE! This is the problem!');
  }
  userCredentials.forEach(c => {
    console.log(`  ${c.broker.name} - ${c.name || 'No name'} (${c.id.substring(0, 8)}...)`);
  });
}

main().catch(console.error).finally(() => prisma.$disconnect());

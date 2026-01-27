import { prisma } from './packages/database/src/index';

async function verifyPrompts() {
  const prompts = await prisma.promptLibrary.findMany({
    where: {
      name: {
        in: ['deep-thinking-idea-generation', 'portfolio-context-idea-generation']
      }
    },
    select: {
      name: true,
      taskType: true,
      version: true,
      isActive: true,
      description: true,
      createdAt: true
    }
  });

  console.log('\n✅ Verified Prompts in Database:');
  console.log('='.repeat(80));
  prompts.forEach(p => {
    console.log(`\n📝 ${p.name}`);
    console.log(`   Task Type: ${p.taskType}`);
    console.log(`   Version: ${p.version}`);
    console.log(`   Active: ${p.isActive}`);
    console.log(`   Description: ${p.description}`);
    console.log(`   Created: ${p.createdAt.toISOString()}`);
  });
  console.log('\n' + '='.repeat(80));

  await prisma.$disconnect();
}

verifyPrompts().catch(console.error);

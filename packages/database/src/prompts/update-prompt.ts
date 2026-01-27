import { prisma } from '../index';
import { seedIdeaGenerationPrompt } from './idea-generation-prompt';

async function updatePrompt() {
  try {
    // Delete existing prompt
    await prisma.promptLibrary.deleteMany({
      where: { name: 'idea-generation' }
    });

    console.log('✓ Deleted existing idea-generation prompt');

    // Re-create with jsonSchema field
    await seedIdeaGenerationPrompt();

    console.log('✓ Re-created idea-generation prompt with jsonSchema field');

    // Verify the prompt was created
    const prompt = await prisma.promptLibrary.findFirst({
      where: { name: 'idea-generation' }
    });

    if (prompt) {
      console.log('✓ Verified prompt exists');
      console.log('  Name:', prompt.name);
      console.log('  Version:', prompt.version);
      console.log('  Has JSON Schema:', !!prompt.jsonSchema);
    }

    await prisma.$disconnect();
  } catch (error) {
    console.error('Error:', error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

updatePrompt();

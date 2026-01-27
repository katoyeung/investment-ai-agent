import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function addGLMProvider() {
  try {
    // Check if GLM provider already exists
    const existing = await prisma.lLMProvider.findUnique({
      where: { name: 'glm' }
    });

    if (existing) {
      console.log('GLM provider already exists, updating...');
      await prisma.lLMProvider.update({
        where: { name: 'glm' },
        data: {
          apiEndpoint: 'https://open.bigmodel.cn/api/paas/v4',
          authConfig: {
            apiKey: '2289de7c08934b718ce249b625530940.ngt60cALDsrOQnj0'
          },
          isActive: true,
          rateLimitRpm: 500
        }
      });
      const provider = await prisma.lLMProvider.findUnique({
        where: { name: 'glm' }
      });
      console.log('Updated GLM provider:', provider);
    } else {
      // Create GLM provider
      const provider = await prisma.lLMProvider.create({
        data: {
          name: 'glm',
          type: 'openai', // GLM uses OpenAI-compatible API
          apiEndpoint: 'https://open.bigmodel.cn/api/paas/v4',
          authConfig: {
            apiKey: '2289de7c08934b718ce249b625530940.ngt60cALDsrOQnj0'
          },
          isActive: true,
          rateLimitRpm: 500
        }
      });
      console.log('Created GLM provider:', provider);
    }

    // Get the provider
    const provider = await prisma.lLMProvider.findUnique({
      where: { name: 'glm' }
    });

    if (!provider) {
      throw new Error('Failed to find/create GLM provider');
    }

    // GLM models to add
    const models = [
      {
        modelName: 'glm-4.7',
        contextWindow: 128000,
        inputCostPer1k: 0.0005,
        outputCostPer1k: 0.0005,
        capabilities: {
          streaming: true,
          functionCalling: true,
          vision: false
        },
        isAvailable: true
      },
      {
        modelName: 'glm-4.6v',
        contextWindow: 128000,
        inputCostPer1k: 0.0005,
        outputCostPer1k: 0.0005,
        capabilities: {
          streaming: true,
          functionCalling: true,
          vision: true
        },
        isAvailable: true
      },
      {
        modelName: 'glm-4.6',
        contextWindow: 128000,
        inputCostPer1k: 0.0005,
        outputCostPer1k: 0.0005,
        capabilities: {
          streaming: true,
          functionCalling: true,
          vision: false
        },
        isAvailable: true
      },
      {
        modelName: 'glm-4.5-air',
        contextWindow: 128000,
        inputCostPer1k: 0.0001,
        outputCostPer1k: 0.0001,
        capabilities: {
          streaming: true,
          functionCalling: false,
          vision: false
        },
        isAvailable: true
      }
    ];

    // Add models
    for (const model of models) {
      const existing = await prisma.lLMModel.findUnique({
        where: {
          providerId_modelName: {
            providerId: provider.id,
            modelName: model.modelName
          }
        }
      });

      if (existing) {
        console.log(`Model ${model.modelName} already exists, skipping...`);
      } else {
        await prisma.lLMModel.create({
          data: {
            providerId: provider.id,
            ...model
          }
        });
        console.log(`Created model: ${model.modelName}`);
      }
    }

    // Set up task routing for idea generation to use GLM
    const glm47 = await prisma.lLMModel.findUnique({
      where: {
        providerId_modelName: {
          providerId: provider.id,
          modelName: 'glm-4.7'
        }
      }
    });

    if (glm47) {
      const existingRouting = await prisma.lLMTaskRouting.findUnique({
        where: { taskType: 'idea_generation' }
      });

      if (!existingRouting) {
        await prisma.lLMTaskRouting.create({
          data: {
            taskType: 'idea_generation',
            preferredModelId: glm47.id,
            fallbackModelId: glm47.id,
            priority: 1,
            enabled: true
          }
        });
        console.log('Created task routing for idea_generation');
      } else {
        console.log('Task routing already exists for idea_generation');
      }
    }

    console.log('✅ GLM provider setup complete!');
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await prisma.$disconnect();
  }
}

addGLMProvider();

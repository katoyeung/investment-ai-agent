import { prisma } from '../index';

export async function seedIdeaGenerationPrompt() {
  // Check if prompt already exists
  const existing = await prisma.promptLibrary.findFirst({
    where: {
      name: 'idea-generation',
      version: '1.0.0',
    },
  });

  if (existing) {
    console.log('✓ Idea generation prompt already exists');
    return existing;
  }

  // JSON Schema for structured output
  const jsonSchema = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['BUY', 'SELL', 'HOLD'],
        description: 'Trading action: BUY for bullish setups, SELL for bearish setups, HOLD if unclear'
      },
      confidence: {
        type: 'number',
        minimum: 0,
        maximum: 1,
        description: 'Confidence level from 0.0 to 1.0'
      },
      reasoning: {
        type: 'string',
        description: 'Brief explanation of the trade setup (1-2 sentences)'
      },
      entryHint: {
        type: 'string',
        description: 'Where to enter the trade (e.g., "at current price", "on a pullback to X")'
      },
      stopLossHint: {
        type: 'string',
        description: 'Where to place the stop loss'
      },
      takeProfitHint: {
        type: 'string',
        description: 'Where to take profit'
      },
      riskReward: {
        type: 'string',
        description: 'Estimated risk/reward ratio (e.g., "1:2", "1:3")'
      }
    },
    required: ['action', 'confidence', 'reasoning', 'entryHint', 'stopLossHint', 'takeProfitHint', 'riskReward'],
    additionalProperties: false
  };

  const systemPrompt = `You are an expert trading analyst. Analyze the given market data and provide a trading recommendation.

CRITICAL OUTPUT REQUIREMENTS:
- You must respond with ONLY a valid JSON object
- No explanations outside the JSON
- No markdown formatting (no \`\`\`json wrappers)
- No reasoning or thinking process outside the JSON
- Just the JSON object and nothing else

Example Response:
{
  "action": "BUY",
  "confidence": 0.75,
  "reasoning": "Strong bullish momentum with oversold RSI",
  "entryHint": "at current price",
  "stopLossHint": "2% below entry",
  "takeProfitHint": "6% above entry",
  "riskReward": "1:3"
}

Be conservative and focus on high-probability setups:
- Only recommend BUY if you see bullish momentum or oversold conditions
- Only recommend SELL if you see bearish momentum or overbought conditions
- Use HOLD if the market is unclear`;

  // Create the prompt
  const prompt = await prisma.promptLibrary.create({
    data: {
      name: 'idea-generation',
      taskType: 'idea_generation',
      version: '1.0.0',
      description: 'Generate investment ideas with trading signals (BUY/SELL/HOLD) based on market data analysis',
      systemPrompt,
      userPromptTemplate: `Analyze this trading opportunity:

{{market_data}}

Respond with ONLY the JSON object as specified in the system prompt.`,
      jsonSchema, // Store JSON schema separately
      variables: ['market_data'],
      isActive: true,
      createdBy: 'system',
    },
  });

  console.log('✓ Created idea-generation prompt template');
  return prompt;
}

// Run if executed directly
if (require.main === module) {
  seedIdeaGenerationPrompt()
    .then(() => console.log('Done!'))
    .catch((error) => console.error('Error:', error));
}

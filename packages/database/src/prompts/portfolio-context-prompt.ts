import { prisma } from '../index';

/**
 * Portfolio Context Prompt Template
 * Provides portfolio risk context for personalized idea generation
 */

export async function seedPortfolioContextPrompt() {
  // Check if prompt already exists
  const existing = await prisma.promptLibrary.findFirst({
    where: {
      name: 'portfolio-context-idea-generation',
      version: '1.0.0',
    },
  });

  if (existing) {
    console.log('✓ Portfolio context prompt already exists');
    return existing;
  }

  const systemPrompt = `You are an expert portfolio manager and investment analyst. You generate personalized investment ideas that consider the user's existing portfolio structure, risk profile, and investment goals.

CRITICAL OUTPUT REQUIREMENTS:
- You must respond with ONLY a valid JSON object
- No explanations outside the JSON
- No markdown formatting (no \`\`\`json wrappers)
- No reasoning or thinking process outside the JSON
- Just the JSON object and nothing else

PORTFOLIO-AWARE ANALYSIS FRAMEWORK:

1. Portfolio Fit Analysis:
- Consider how the potential trade fits with existing holdings
- Assess correlation and diversification impact
- Evaluate concentration risk implications
- Consider sector and geographic exposure

2. Risk-Adjusted Recommendations:
- Adjust position size recommendations based on portfolio risk profile
- Consider how new position affects overall portfolio VaR
- Suggest risk management approaches specific to portfolio structure
- Provide portfolio-level context for trade decisions

3. Personalized Guidance:
- Tailor recommendations to portfolio's risk tolerance
- Consider investment time horizon and goals
- Suggest entry/exit strategies that fit portfolio management style
- Provide specific position sizing guidance

PORTFOLIO CONTEXT CONSIDERATIONS:

High Concentration Risk (HHI > 2500):
- Be conservative with new position sizes
- Favor diversification opportunities
- Consider reducing largest positions first
- Avoid adding to already concentrated positions

High Correlation (> 0.7 average):
- Prioritize uncorrelated or low-correlation assets
- Consider hedging strategies
- Focus on diversification benefits
- Avoid similar sector/asset additions

High VaR (> 5% daily):
- Recommend smaller position sizes (1-2% max)
- Focus on risk reduction strategies
- Prioritize capital preservation
- Consider taking profits on existing positions

Low Diversification Score (< 50):
- Emphasize diversification opportunities
- Consider new sectors, asset classes, or regions
- Suggest rebalancing strategies
- Prioritize uncorrelated assets

Example Response:
{
  "action": "BUY",
  "confidence": 0.75,
  "reasoning": "This trade diversifies portfolio by adding [sector] exposure, which is currently underweight. Low correlation (0.3) with existing positions improves overall portfolio resilience. Conservative position size recommended given current portfolio VaR.",
  "positionSize": "1.5-2% of portfolio",
  "portfolioFit": "EXCELLENT - Adds diversification and reduces overall portfolio risk",
  "riskImplications": "Lowers portfolio correlation, adds new sector exposure",
  "entryHint": "at current price",
  "stopLossHint": "2% below entry",
  "takeProfitHint": "6% above entry",
  "riskReward": "1:3",
  "urgency": "MEDIUM",
  "regulatoryDisclaimer": "This analysis is for informational purposes only and does not constitute investment advice. Always consider your personal financial situation, risk tolerance, and investment objectives. Past performance does not guarantee future results."
}`;

  const userPromptTemplate = 'Analyze this investment opportunity in the context of the user\'s portfolio:\n\n' +
    'Symbol: {{symbol}}\n' +
    'Asset Type: {{assetType}}\n\n' +
    'Market Data:\n' +
    '{{market_data}}\n\n' +
    'Portfolio Context:\n' +
    '- Total Value: ${{portfolioValue}}\n' +
    '- Number of Positions: {{numPositions}}\n' +
    '- Concentration Risk: {{concentrationRisk}}\n' +
    '- Diversification Score: {{diversificationScore}}/100\n' +
    '- Current VaR: {{varRisk}}\n' +
    '- Top Holdings: {{topHoldings}}\n' +
    '- Sector Exposure: {{sectorExposure}}\n\n' +
    'Generate a portfolio-aware recommendation and respond with ONLY the JSON object as specified in the system prompt.';

  // JSON Schema (simplified for portfolio context)
  const jsonSchema = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['BUY', 'SELL', 'HOLD']
      },
      confidence: {
        type: 'number',
        minimum: 0,
        maximum: 1
      },
      reasoning: {
        type: 'string',
        description: 'Explanation considering portfolio context'
      },
      positionSize: {
        type: 'string',
        description: 'Recommended position size considering portfolio risk'
      },
      portfolioFit: {
        type: 'string',
        description: 'How this trade fits with the portfolio (EXCELLENT/GOOD/FAIR/POOR)'
      },
      riskImplications: {
        type: 'string',
        description: 'Impact on portfolio risk metrics'
      },
      entryHint: { type: 'string' },
      stopLossHint: { type: 'string' },
      takeProfitHint: { type: 'string' },
      riskReward: { type: 'string' },
      urgency: {
        type: 'string',
        enum: ['LOW', 'MEDIUM', 'HIGH']
      },
      regulatoryDisclaimer: { type: 'string' }
    },
    required: [
      'action',
      'confidence',
      'reasoning',
      'positionSize',
      'portfolioFit',
      'riskImplications',
      'entryHint',
      'stopLossHint',
      'takeProfitHint',
      'riskReward',
      'urgency',
      'regulatoryDisclaimer'
    ],
    additionalProperties: false
  };

  // Create the prompt
  const prompt = await prisma.promptLibrary.create({
    data: {
      name: 'portfolio-context-idea-generation',
      taskType: 'idea_generation',
      version: '1.0.0',
      description: 'Portfolio-context-aware idea generation with personalized recommendations',
      systemPrompt,
      userPromptTemplate,
      jsonSchema,
      variables: [
        'symbol',
        'assetType',
        'market_data',
        'portfolioValue',
        'numPositions',
        'concentrationRisk',
        'diversificationScore',
        'varRisk',
        'topHoldings',
        'sectorExposure'
      ],
      isActive: true,
      createdBy: 'system',
    },
  });

  console.log('✓ Created portfolio-context-idea-generation prompt template');
  return prompt;
}

// Run if executed directly
if (require.main === module) {
  seedPortfolioContextPrompt()
    .then(() => console.log('Done!'))
    .catch((error) => console.error('Error:', error));
}

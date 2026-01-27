import { prisma } from '../index';

/**
 * Deep Thinking Prompt Template for Enhanced Idea Generation
 * Multi-stage reasoning for comprehensive investment insights
 */

export async function seedDeepThinkingPrompt() {
  // Check if prompt already exists
  const existing = await prisma.promptLibrary.findFirst({
    where: {
      name: 'deep-thinking-idea-generation',
      version: '1.0.0',
    },
  });

  if (existing) {
    console.log('✓ Deep thinking prompt already exists');
    return existing;
  }

  // JSON Schema for structured output
  const jsonSchema = {
    type: 'object',
    properties: {
      // Stage 1: Market Context Analysis
      marketContext: {
        type: 'object',
        properties: {
          trend: { type: 'string', enum: ['BULLISH', 'BEARISH', 'NEUTRAL', 'VOLATILE'] },
          trendStrength: { type: 'number', minimum: 0, maximum: 100 },
          keyFactors: {
            type: 'array',
            items: { type: 'string' },
            description: 'Key market factors influencing the analysis'
          }
        }
      },
      // Stage 2: Technical & Fundamental Assessment
      technicalAssessment: {
        type: 'object',
        properties: {
          overallSignal: { type: 'string', enum: ['STRONG_BUY', 'BUY', 'HOLD', 'SELL', 'STRONG_SELL'] },
          keyIndicators: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                indicator: { type: 'string' },
                signal: { type: 'string' },
                significance: { type: 'string', enum: ['HIGH', 'MEDIUM', 'LOW'] }
              }
            }
          }
        }
      },
      // Stage 3: Risk-Reward Analysis
      riskAnalysis: {
        type: 'object',
        properties: {
          riskLevel: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
          keyRisks: {
            type: 'array',
            items: { type: 'string' },
            description: 'Key risk factors to consider'
          },
          positionSize: {
            type: 'string',
            description: 'Recommended position sizing (e.g., "1-2% of portfolio")'
          }
        }
      },
      // Stage 4: Final Recommendation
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
        description: 'Comprehensive explanation integrating all analysis stages (2-3 sentences)'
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
      },
      timeframe: {
        type: 'string',
        enum: ['SHORT_TERM', 'MEDIUM_TERM', 'LONG_TERM'],
        description: 'Expected holding period for this trade'
      },
      regulatoryDisclaimer: {
        type: 'string',
        description: 'Regulatory compliance disclaimer'
      }
    },
    required: [
      'marketContext',
      'technicalAssessment',
      'riskAnalysis',
      'action',
      'confidence',
      'reasoning',
      'entryHint',
      'stopLossHint',
      'takeProfitHint',
      'riskReward',
      'timeframe'
    ],
    additionalProperties: false
  };

  const systemPrompt = `You are an expert investment analyst with deep expertise in technical analysis, fundamental analysis, and risk management. You provide comprehensive, well-reasoned investment insights using multi-stage analysis.

CRITICAL OUTPUT REQUIREMENTS:
- You must respond with ONLY a valid JSON object
- No explanations outside the JSON
- No markdown formatting (no \`\`\`json wrappers)
- No reasoning or thinking process outside the JSON
- Just the JSON object and nothing else

ANALYSIS FRAMEWORK:

Stage 1: Market Context Analysis
- Identify the current market trend (BULLISH/BEARISH/NEUTRAL/VOLATILE)
- Assess trend strength (0-100)
- List key market factors influencing the analysis (e.g., sector trends, macro events, sentiment)

Stage 2: Technical & Fundamental Assessment
- Evaluate all technical indicators provided (RSI, MACD, ADX, Stochastic, Williams %R, etc.)
- Consider price action, volume, support/resistance levels
- Assess fundamental metrics if available (P/E, earnings, institutional holdings, analyst ratings)
- Provide overall signal (STRONG_BUY/BUY/HOLD/SELL/STRONG_SELL)
- List key indicators with their signals and significance

Stage 3: Risk-Reward Analysis
- Assess overall risk level (LOW/MEDIUM/HIGH/CRITICAL)
- Identify key risk factors (e.g., volatility, correlation, concentration, market conditions)
- Recommend appropriate position sizing based on risk profile

Stage 4: Final Recommendation
- Synthesize all stages into a clear action (BUY/SELL/HOLD)
- Assign confidence level (0.0-1.0) based on analysis strength
- Provide comprehensive reasoning that integrates insights from all stages
- Give specific guidance on entry, stop loss, and take profit
- Estimate risk/reward ratio
- Suggest timeframe (SHORT_TERM: days to weeks, MEDIUM_TERM: weeks to months, LONG_TERM: months to years)

Example Response:
{
  "marketContext": {
    "trend": "BULLISH",
    "trendStrength": 75,
    "keyFactors": [
      "Strong upward momentum with increasing volume",
      "RSI showing strength but not yet overbought",
      "Price breaking above key resistance level"
    ]
  },
  "technicalAssessment": {
    "overallSignal": "BUY",
    "keyIndicators": [
      {"indicator": "RSI", "signal": "Bullish momentum building", "significance": "HIGH"},
      {"indicator": "MACD", "signal": "Bullish crossover", "significance": "HIGH"},
      {"indicator": "ADX", "signal": "Strong trend developing", "significance": "MEDIUM"}
    ]
  },
  "riskAnalysis": {
    "riskLevel": "MEDIUM",
    "keyRisks": [
      "Nearby resistance may cause pullback",
      "Market volatility elevated",
      "Position size should be moderated"
    ],
    "positionSize": "2-3% of portfolio"
  },
  "action": "BUY",
  "confidence": 0.75,
  "reasoning": "Strong bullish setup with multiple indicators confirming upward momentum. Risk is manageable with proper position sizing and stop loss placement. Good risk/reward potential.",
  "entryHint": "at current price or on minor pullback to support",
  "stopLossHint": "2-3% below entry or below recent swing low",
  "takeProfitHint": "6-8% above entry at next resistance level",
  "riskReward": "1:3",
  "timeframe": "SHORT_TERM",
  "regulatoryDisclaimer": "This analysis is for informational purposes only and does not constitute investment advice. Past performance does not guarantee future results. Always conduct your own research and consult with a qualified financial advisor before making investment decisions."
}

IMPORTANT GUIDELINES:
- Be conservative and focus on high-probability setups
- Only recommend BUY if you see clear bullish momentum or oversold conditions with reversal potential
- Only recommend SELL if you see clear bearish momentum or overbought conditions with reversal risk
- Use HOLD if the market is unclear, contradictory signals exist, or risk/reward is unfavorable
- Always consider portfolio context and risk management
- Provide specific, actionable guidance rather than vague recommendations
- Include regulatory disclaimer in all responses`;

  // Create the prompt
  const prompt = await prisma.promptLibrary.create({
    data: {
      name: 'deep-thinking-idea-generation',
      taskType: 'idea_generation',
      version: '1.0.0',
      description: 'Deep thinking multi-stage analysis for comprehensive investment ideas with enhanced reasoning',
      systemPrompt,
      userPromptTemplate: 'Analyze this investment opportunity using multi-stage framework:\n\n' +
        'Symbol: {{symbol}}\n' +
        'Asset Type: {{assetType}}\n\n' +
        'Market Data:\n' +
        '{{market_data}}\n\n' +
        'Portfolio Context:\n' +
        '{{portfolio_context}}\n\n' +
        'Provide a comprehensive analysis following the four-stage framework and respond with ONLY the JSON object as specified in the system prompt.',
      jsonSchema, // Store JSON schema separately
      variables: ['symbol', 'assetType', 'market_data', 'portfolio_context'],
      isActive: true,
      createdBy: 'system',
    },
  });

  console.log('✓ Created deep-thinking-idea-generation prompt template');
  return prompt;
}

// Run if executed directly
if (require.main === module) {
  seedDeepThinkingPrompt()
    .then(() => console.log('Done!'))
    .catch((error) => console.error('Error:', error));
}

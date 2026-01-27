import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { prisma } from "@investment-ai/database";
import { LLMService } from "../llm/llm.service";
import { LLMMessage } from "@investment-ai/shared";
import { randomUUID } from "crypto";
import { MarketDataCollectorService } from "../data-collector/market-data-collector.service";
import { PortfolioRiskAnalyzerService } from "../risk-analyzer/portfolio-risk-analyzer.service";
import { EnhancedDataCollectorService } from "../data-collector/enhanced-data-collector.service";

interface IdeaGenerationContext {
  portfolio: any;
  marketData: any;
  sentiment: any;
  riskMetrics: any;
}

@Injectable()
export class IdeaAgentService {
  private readonly logger = new Logger(IdeaAgentService.name);
  private readonly BINANCE_API = "https://api.binance.com";
  private activeJobs = new Map<string, { startTime: Date; result: any }>();
  // LLM response cache for deterministic results
  private llmResponseCache = new Map<string, { response: any; timestamp: number }>();
  private readonly CACHE_TTL = 60 * 60 * 1000; // 1 hour (Solution 1: Increase cache duration)

  constructor(
    private llmService: LLMService,
    private marketDataCollector: MarketDataCollectorService,
    private riskAnalyzer: PortfolioRiskAnalyzerService,
    private enhancedDataCollector: EnhancedDataCollectorService
  ) {}

  async onModuleInit() {
    this.logger.log("AI Idea Agent initialized");
    // Clean old cache entries every hour
    setInterval(() => this.cleanCache(), 60 * 60 * 1000);
  }

  /**
   * Generate deterministic cache key from market data
   * Includes: symbol, assetType, price, data sources, portfolio context
   */
  private generateCacheKey(symbol: string, assetType: string, marketData: any, portfolioContext: any): string {
    // Create a deterministic string from the inputs
    const keyData = {
      symbol,
      assetType,
      price: marketData.currentPrice,
      change: marketData.priceChangePercent,
      hasFinancial: !!marketData.financial,
      hasTrend: !!marketData.trend,
      hasFundFlow: !!marketData.fundFlow,
      hasInstitutional: !!marketData.institutional,
      portfolioHash: portfolioContext ? JSON.stringify(portfolioContext) : 'none',
    };

    // Simple hash (for production, use crypto.createHash)
    const str = JSON.stringify(keyData);
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }

    return `${symbol}-${assetType}-${Math.abs(hash)}`;
  }

  /**
   * Get cached LLM response if available and not expired
   */
  private getCachedResponse(cacheKey: string): any | null {
    const cached = this.llmResponseCache.get(cacheKey);
    if (!cached) {
      return null;
    }

    const now = Date.now();
    if (now - cached.timestamp > this.CACHE_TTL) {
      this.llmResponseCache.delete(cacheKey);
      return null;
    }

    this.logger.log(`Cache HIT for ${cacheKey}`);
    return cached.response;
  }

  /**
   * Cache LLM response for future use
   */
  private setCachedResponse(cacheKey: string, response: any): void {
    this.llmResponseCache.set(cacheKey, {
      response,
      timestamp: Date.now(),
    });
    this.logger.log(`Cache SET for ${cacheKey}`);
  }

  /**
   * Clean expired cache entries
   */
  private cleanCache(): void {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, value] of this.llmResponseCache.entries()) {
      if (now - value.timestamp > this.CACHE_TTL) {
        this.llmResponseCache.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.logger.log(`Cleaned ${cleaned} expired cache entries`);
    }
  }

  /**
   * Format price with appropriate decimal places based on magnitude
   * - >= $1: 2 decimals (e.g., $123.45)
   * - >= $0.01: 4 decimals (e.g., $0.1234)
   * - < $0.01: 6 decimals (e.g., $0.000123)
   */
  private formatPrice(price: number): string {
    if (price >= 1) {
      return price.toFixed(2);
    } else if (price >= 0.01) {
      return price.toFixed(4);
    } else {
      return price.toFixed(6);
    }
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async scanForIdeas(
    portfolioId?: string,
    overrideAnalysisType?: "TECHNICAL" | "LLM" | "HYBRID",
    jobId?: string,
    overrideSymbols?: string[]
  ) {
    // Create a unique job ID for tracking progress
    const scanJobId = jobId || randomUUID();
    const startTime = new Date();

    this.activeJobs.set(scanJobId, { startTime, result: null });

    try {
      // Clean up old ideas before scanning
      await this.cleanupOldIdeas();

      // Find active portfolio
      let targetPortfolioId = portfolioId;

      if (!targetPortfolioId) {
        const portfolios = await prisma.portfolio.findMany({
          where: { ideaTrackingEnabled: true },
          take: 1,
        });
        if (portfolios.length > 0) {
          targetPortfolioId = portfolios[0].id;
        }
      }

      if (!targetPortfolioId) {
        this.logger.warn("No portfolio with idea tracking enabled found");
        return { success: false, message: "No portfolio found", jobId: scanJobId };
      }

      const portfolio = await prisma.portfolio.findUnique({
        where: { id: targetPortfolioId },
      });

      // If overrideAnalysisType is provided, temporarily override the portfolio's setting
      const analysisType: "TECHNICAL" | "LLM" | "HYBRID" =
        (overrideAnalysisType || (portfolio?.analysisType as "TECHNICAL" | "LLM" | "HYBRID") || "TECHNICAL");
      if (overrideAnalysisType && portfolio) {
        (portfolio as any).analysisType = overrideAnalysisType;
        this.logger.log(`📊 Override Analysis Type: ${overrideAnalysisType}`);
      }

      if (!portfolio) {
        this.logger.warn(`Portfolio ${targetPortfolioId} not found`);
        return { success: false, message: "Portfolio not found", jobId: scanJobId };
      }

      this.logger.log(`📊 Scanning for portfolio: ${portfolio.name}`);

      // Check if specific symbols were provided
      if (overrideSymbols && overrideSymbols.length > 0) {
        this.logger.log(`🎯 Scanning specific symbols: ${overrideSymbols.join(", ")}`);

        // Generate ideas for the specified symbols
        const ideas = await this.generateIdeasForSymbols(
          portfolio,
          overrideSymbols,
          analysisType
        );

        this.logger.log(`✅ Generated ${ideas.length} investment ideas from ${overrideSymbols.length} symbols`);

        // Save ideas directly to database
        let savedCount = 0;
        for (const idea of ideas) {
          const shouldSkip = await this.shouldSkipIdea(
            idea.symbol,
            idea.action,
            portfolio.id
          );

          if (shouldSkip) {
            this.logger.log(
              `⏭️  Skipping ${idea.symbol} ${idea.action} - recent idea already exists`
            );
            continue;
          }

          await this.saveIdeaToDatabase(idea, portfolio.id, []);
          savedCount++;
        }

        this.logger.log(`💾 Saved ${savedCount} new ideas to database`);

        const duration = Date.now() - startTime.getTime();
        const result = {
          success: true,
          ideasGenerated: savedCount,
          jobId: scanJobId,
          duration,
        };

        this.activeJobs.set(scanJobId, { startTime, result });
        return result;
      }

      // Get portfolio positions to generate relevant ideas
      const positions = await prisma.position.findMany({
        where: { portfolioId: portfolio.id, quantity: { gt: 0 } },
        take: 20,
      });

      this.logger.log(`Analyzing ${positions.length} positions using ${analysisType}...`);

      // Generate ideas based on real technical analysis
      const ideas = await this.generateSampleIdeas(portfolio, positions);

      this.logger.log(`✅ Generated ${ideas.length} investment ideas`);

      // Save ideas directly to database (no queue)
      let savedCount = 0;
      for (const idea of ideas) {
        // Skip if similar idea exists recently
        const shouldSkip = await this.shouldSkipIdea(
          idea.symbol,
          idea.action,
          portfolio.id
        );

        if (shouldSkip) {
          this.logger.log(
            `⏭️  Skipping ${idea.symbol} ${idea.action} - recent idea already exists`
          );
          continue;
        }

        await this.saveIdeaToDatabase(idea, portfolio.id, positions);
        savedCount++;
      }

      this.logger.log(`💾 Saved ${savedCount} new ideas to database`);

      // Provide helpful feedback if no ideas were generated with LLM
      if (savedCount === 0 && analysisType === "LLM") {
        this.logger.warn(`⚠️  No ideas generated with LLM analysis. This could be due to:`);
        this.logger.warn(`   - Missing or invalid LLM provider API key`);
        this.logger.warn(`   - LLM provider not accessible from your region`);
        this.logger.warn(`   - All positions received HOLD recommendations from the LLM`);
        this.logger.warn(`💡 Try using TECHNICAL analysis or HYBRID mode instead.`);
      }

      const duration = Date.now() - startTime.getTime();
      const result = {
        success: true,
        ideasGenerated: savedCount,
        jobId: scanJobId,
        duration,
      };

      // Store result for polling
      this.activeJobs.set(scanJobId, { startTime, result });

      return result;
    } catch (error) {
      this.logger.error("❌ Error scanning for ideas:", error);
      const errorMsg = String(error);
      const result = { success: false, error: errorMsg, jobId: scanJobId };

      // Store result for polling
      this.activeJobs.set(scanJobId, { startTime, result });

      return result;
    }
  }

  // Add method to check job status for polling
  getJobStatus(jobId: string) {
    const job = this.activeJobs.get(jobId);
    if (!job) {
      return { status: "not_found" };
    }
    return job.result || { status: "in_progress" };
  }

  private async generateSampleIdeas(
    portfolio: any,
    positions: any[]
  ): Promise<any[]> {
    const ideas = [];

    // Get the portfolio's analysis type setting (default to TECHNICAL)
    const analysisType = portfolio.analysisType || "TECHNICAL";
    this.logger.log(`📊 Analysis Type: ${analysisType}`);

    // Separate positions by asset type
    const cryptoPositions = positions.filter(p => p.assetType === "CRYPTO");
    const stockPositions = positions.filter(p => p.assetType === "STOCK");
    const etfPositions = positions.filter(p => p.assetType === "ETF");

    this.logger.log(
      `📊 Portfolio breakdown: ${cryptoPositions.length} crypto, ${stockPositions.length} stocks, ${etfPositions.length} ETFs`
    );

    // Filter out staked/earn/leveraged tokens that shouldn't be traded (crypto only)
    const excludedPatterns = [
      /^LD/,           // Liquid staking tokens (LDETH, LDBTC)
      /^EARN/,         // Binance Earn products
      /_ST$/,          // Staking tokens
      /UP$/, /DOWN$/,  // Leveraged tokens
      /BULL$/, /BEAR/, // Leveraged tokens
      /^BTCUP/, /^BTCDOWN/,
      /^ETHUP/, /^ETHDOWN/,
    ];

    const isExcludedToken = (symbol: string) => {
      return excludedPatterns.some(pattern => pattern.test(symbol));
    };

    // Choose analysis method based on analysisType
    // ALWAYS use Enhanced LLM for LLM/HYBRID modes (more data sources, deterministic)
    const analysisMethod = analysisType === "LLM" ? "analyzeSymbolWithEnhancedLLM" :
                           analysisType === "HYBRID" ? "analyzeSymbolWithEnhancedLLM" :
                           "analyzeCryptoSymbol"; // default to technical

    // Process crypto positions
    if (cryptoPositions.length > 0) {
      const tradeableCrypto = cryptoPositions.filter(p => !isExcludedToken(p.symbol));

      if (tradeableCrypto.length > 0) {
        // For HYBRID mode, analyze more positions
        const numIdeas = analysisType === "HYBRID"
          ? Math.min(Math.floor(Math.random() * 4) + 3, tradeableCrypto.length) // 3-6 ideas
          : Math.min(Math.floor(Math.random() * 3) + 2, tradeableCrypto.length); // 2-4 ideas

        const shuffled = [...tradeableCrypto].sort(() => Math.random() - 0.5);
        const selectedPositions = shuffled.slice(0, numIdeas);

        for (const position of selectedPositions) {
          try {
            let analysis: any;

            if (analysisType === "TECHNICAL") {
              analysis = await this.analyzeCryptoSymbol(position.symbol);
            } else if (analysisType === "LLM") {
              // ALWAYS use Enhanced LLM (deterministic with caching)
              analysis = await this.analyzeSymbolWithEnhancedLLM(position.symbol, "CRYPTO", portfolio.id);
            } else if (analysisType === "HYBRID") {
              // For HYBRID, try Enhanced LLM first, fall back to technical if LLM fails
              analysis = await this.analyzeSymbolWithEnhancedLLM(position.symbol, "CRYPTO", portfolio.id);
              if (!analysis) {
                this.logger.log(`Enhanced LLM analysis failed for ${position.symbol}, falling back to technical analysis`);
                analysis = await this.analyzeCryptoSymbol(position.symbol);
              }
            }

            if (analysis) {
              ideas.push(analysis);
            }
          } catch (error: any) {
            this.logger.warn(`Failed to analyze ${position.symbol}: ${error.message}`);
            // If Enhanced LLM fails in HYBRID mode, try technical analysis as fallback
            if (analysisType === "HYBRID" || analysisType === "LLM") {
              try {
                const analysis = await this.analyzeCryptoSymbol(position.symbol);
                if (analysis) {
                  ideas.push(analysis);
                }
              } catch (fallbackError: any) {
                this.logger.warn(`Technical analysis also failed for ${position.symbol}: ${fallbackError.message}`);
              }
            }
          }
        }
      }
    }

    // Process stock/ETF positions
    if (stockPositions.length > 0 || etfPositions.length > 0) {
      const stockAndEtfPositions = [...stockPositions, ...etfPositions];
      const numIdeas = Math.min(Math.floor(Math.random() * 2) + 1, stockAndEtfPositions.length); // 1-2 ideas

      const shuffled = [...stockAndEtfPositions].sort(() => Math.random() - 0.5);
      const selectedPositions = shuffled.slice(0, numIdeas);

      for (const position of selectedPositions) {
        try {
          let analysis: any;

          if (analysisType === "TECHNICAL") {
            analysis = await this.analyzeStockSymbol(position.symbol);
          } else if (analysisType === "LLM") {
            // ALWAYS use Enhanced LLM (deterministic with caching)
            analysis = await this.analyzeSymbolWithEnhancedLLM(position.symbol, position.assetType, portfolio.id);
          } else if (analysisType === "HYBRID") {
            // For HYBRID, try Enhanced LLM first, fall back to technical if LLM fails
            analysis = await this.analyzeSymbolWithEnhancedLLM(position.symbol, position.assetType, portfolio.id);
            if (!analysis) {
              this.logger.log(`Enhanced LLM analysis failed for ${position.symbol}, falling back to technical analysis`);
              analysis = await this.analyzeStockSymbol(position.symbol);
            }
          }

          if (analysis) {
            ideas.push(analysis);
          }
        } catch (error: any) {
          this.logger.warn(`Failed to analyze stock/ETF ${position.symbol}: ${error.message}`);
          // If Enhanced LLM fails in HYBRID mode, try technical analysis as fallback
          if (analysisType === "HYBRID" || analysisType === "LLM") {
            try {
              const analysis = await this.analyzeStockSymbol(position.symbol);
              if (analysis) {
                ideas.push(analysis);
              }
            } catch (fallbackError: any) {
              this.logger.warn(`Technical analysis also failed for ${position.symbol}: ${fallbackError.message}`);
            }
          }
        }
      }
    }

    // If no ideas generated and portfolio is completely empty, suggest top cryptos
    // Do NOT suggest cryptos if we have stock/ETF positions but analysis failed
    if (ideas.length === 0 && stockPositions.length === 0 && etfPositions.length === 0 && cryptoPositions.length === 0) {
      this.logger.log("Portfolio is empty, suggesting top cryptos");
      const topCryptoIdeas = await this.analyzeTopCryptos();
      ideas.push(...topCryptoIdeas.slice(0, 2));
    }

    return ideas;
  }

  /**
   * Generate ideas for specific symbols provided by the user
   * This method analyzes the given symbols regardless of portfolio positions
   */
  private async generateIdeasForSymbols(
    portfolio: any,
    symbols: string[],
    analysisType: "TECHNICAL" | "LLM" | "HYBRID"
  ): Promise<any[]> {
    const ideas = [];

    this.logger.log(`📊 Analysis Type: ${analysisType}`);
    this.logger.log(`📊 Scanning ${symbols.length} specific symbols`);

    for (const symbol of symbols) {
      try {
        // Determine if symbol is crypto or stock based on naming pattern
        // Crypto: Already has USDT/USDC suffix, or is BTC/ETH, or is all caps with no suffix
        // Stock: Has a dot (like 9988.HK) or is in the common stock ticker list
        const isCrypto = symbol.includes("USDT") || symbol.includes("USDC") ||
                        symbol === "BTC" || symbol === "ETH" ||
                        symbol === "SOL" || symbol === "BNB" || symbol === "ADA" ||
                        symbol === "XRP" || symbol === "DOGE" || symbol === "MATIC" ||
                        symbol === "DOT" || symbol === "AVAX" || symbol === "LINK";

        let analysis: any;

        if (isCrypto) {
          // For crypto symbols - ensure symbol has USDT suffix
          const cryptoSymbol = symbol.endsWith("USDT") || symbol.endsWith("USDC")
            ? symbol
            : symbol + "USDT";

          if (analysisType === "TECHNICAL") {
            analysis = await this.analyzeCryptoSymbol(cryptoSymbol);
          } else if (analysisType === "LLM") {
            // ALWAYS use Enhanced LLM (deterministic with caching)
            analysis = await this.analyzeSymbolWithEnhancedLLM(cryptoSymbol, "CRYPTO", portfolio.id);
          } else if (analysisType === "HYBRID") {
            // For HYBRID, try Enhanced LLM first, fall back to technical if LLM fails
            analysis = await this.analyzeSymbolWithEnhancedLLM(cryptoSymbol, "CRYPTO", portfolio.id);
            if (!analysis) {
              this.logger.log(`Enhanced LLM analysis failed for ${symbol}, falling back to technical analysis`);
              analysis = await this.analyzeCryptoSymbol(cryptoSymbol);
            }
          }
        } else {
          // For stock symbols
          if (analysisType === "TECHNICAL") {
            analysis = await this.analyzeStockSymbol(symbol);
          } else if (analysisType === "LLM") {
            // ALWAYS use Enhanced LLM (deterministic with caching)
            analysis = await this.analyzeSymbolWithEnhancedLLM(symbol, "STOCK", portfolio.id);
          } else if (analysisType === "HYBRID") {
            // For HYBRID, try Enhanced LLM first, fall back to technical if LLM fails
            analysis = await this.analyzeSymbolWithEnhancedLLM(symbol, "STOCK", portfolio.id);
            if (!analysis) {
              this.logger.log(`Enhanced LLM analysis failed for ${symbol}, falling back to technical analysis`);
              analysis = await this.analyzeStockSymbol(symbol);
            }
          }
        }

        if (analysis) {
          ideas.push(analysis);
        }
      } catch (error: any) {
        this.logger.warn(`Failed to analyze ${symbol}: ${error.message}`);
      }
    }

    return ideas;
  }

  /**
   * Analyze a single crypto symbol using real Binance data and technical indicators
   */
  private async analyzeCryptoSymbol(symbol: string): Promise<any | null> {
    try {
      // Fetch current price and 24h ticker data using native fetch
      const tickerResponse = await fetch(
        `${this.BINANCE_API}/api/v3/ticker/24hr?symbol=${symbol}`
      );
      const ticker: any = await tickerResponse.json();

      const currentPrice = parseFloat(ticker.lastPrice);
      const priceChangePercent = parseFloat(ticker.priceChangePercent);
      const quoteVolume = parseFloat(ticker.quoteVolume);

      // Fetch recent klines (candlesticks) for technical analysis
      const klinesResponse = await fetch(
        `${this.BINANCE_API}/api/v3/klines?symbol=${symbol}&interval=1h&limit=50`
      );
      const klinesData = await klinesResponse.json() as any[][];

      const candles = klinesData.map((k: any[]) => ({
        time: k[0],
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
      }));

      // Calculate technical indicators
      const rsi = this.calculateRSI(candles, 14);
      const ema20 = this.calculateEMA(candles.map((c: any) => c.close), 20);
      const ema50 = this.calculateEMA(candles.map((c: any) => c.close), 50);
      const { support, resistance } = this.findSupportResistance(candles);

      // Determine trading signal
      const lastClose = candles[candles.length - 1].close;
      const lastRSI = rsi[rsi.length - 1];

      let action: "BUY" | "SELL" | "HOLD" = "HOLD";
      let reasoning = "";
      let confidence = 0.5;

      // Bullish signals
      if (lastRSI < 30 && lastClose > ema20 && priceChangePercent > -2) {
        action = "BUY";
        confidence = 0.7 + (30 - lastRSI) / 100; // Higher confidence for very oversold
        reasoning = `RSI oversold (${lastRSI.toFixed(1)}). Price above EMA20. Potential bounce from support at $${support.toFixed(2)}.`;
      } else if (lastClose > ema20 && ema20 > ema50 && lastRSI > 40 && lastRSI < 70) {
        action = "BUY";
        confidence = 0.65 + (lastRSI > 50 ? 0.1 : 0);
        reasoning = `Uptrend confirmed (EMA20 > EMA50). RSI in healthy zone (${lastRSI.toFixed(1)}). Breakout above resistance likely at $${resistance.toFixed(2)}.`;
      } else if (priceChangePercent < -3 && lastRSI < 40) {
        action = "BUY";
        confidence = 0.75;
        reasoning = `Significant dip detected (${priceChangePercent.toFixed(2)}% 24h). Oversold RSI (${lastRSI.toFixed(1)}). Good risk/reward entry.`;
      }
      // Bearish signals
      else if (lastRSI > 70 && lastClose < ema20) {
        action = "SELL";
        confidence = 0.7 + (lastRSI - 70) / 100;
        reasoning = `RSI overbought (${lastRSI.toFixed(1)}). Price below EMA20. Reversal likely near resistance at $${resistance.toFixed(2)}.`;
      } else if (lastClose < ema20 && ema20 < ema50 && lastRSI < 60) {
        action = "SELL";
        confidence = 0.65;
        reasoning = `Downtrend confirmed (EMA20 < EMA50). RSI weakening (${lastRSI.toFixed(1)}). Support at $${support.toFixed(2)}.`;
      } else if (priceChangePercent > 5 && lastRSI > 75) {
        action = "SELL";
        confidence = 0.75;
        reasoning = `Strong pump detected (${priceChangePercent.toFixed(2)}% 24h). RSI extremely overbought (${lastRSI.toFixed(1)}). Take profits recommended.`;
      }

      // Only return ideas with clear signals
      if (action === "HOLD") {
        return null;
      }

      const isBuy = action === "BUY";
      const stopLoss = isBuy ? support : resistance;
      const takeProfit = isBuy ? resistance : support;

      // Calculate position size based on volatility
      const atr = this.calculateATR(candles, 14);
      const volatility = atr / currentPrice; // Volatility as percentage
      const baseQuantity = volatility > 0.03 ? 0.1 : volatility > 0.02 ? 0.2 : 0.3;

      // Calculate risk/reward ratio
      const risk = Math.abs(currentPrice - stopLoss);
      const reward = Math.abs(takeProfit - currentPrice);
      const riskRewardRatio = reward / risk;

      // Skip if risk/reward is poor
      if (riskRewardRatio < 1.5) {
        return null;
      }

      return {
        symbol,
        action,
        quantity: baseQuantity.toFixed(4),
        entryPrice: this.formatPrice(currentPrice),
        stopLoss: this.formatPrice(stopLoss),
        takeProfit: this.formatPrice(takeProfit),
        reasoning: `${action} ${symbol} - ${reasoning} 24h Change: ${priceChangePercent.toFixed(2)}%. Volume: $${(quoteVolume / 1000000).toFixed(1)}M.`,
        confidence: confidence.toFixed(2),
        riskReward: riskRewardRatio.toFixed(1),
        urgency: confidence > 0.75 ? "HIGH" : "MEDIUM",
      };
    } catch (error: any) {
      this.logger.error(`Error analyzing ${symbol}: ${error.message}`);
      return null;
    }
  }

  /**
   * Analyze a stock/ETF symbol using Yahoo Finance REST API and technical indicators
   */
  private async analyzeStockSymbol(symbol: string): Promise<any | null> {
    try {
      // Fetch historical data from Yahoo Finance API (no auth required)
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=3mo`,
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);

      if (!response.ok) {
        this.logger.warn(`${symbol}: HTTP ${response.status}`);
        return null;
      }

      const data: any = await response.json();
      const result = data.chart?.result?.[0];
      if (!result) {
        this.logger.warn(`No data for ${symbol}`);
        return null;
      }

      const meta = result.meta;
      const quotes = result.indicators?.quote?.[0];
      if (!quotes || !quotes.open || quotes.open.length < 50) {
        this.logger.warn(`${symbol}: Insufficient data`);
        return null;
      }

      // Extract current price and previous close
      const currentPrice = meta?.regularMarketPrice || quotes.close[quotes.close.length - 1];
      const prevClose = meta?.previousClose || quotes.close[quotes.close.length - 2];
      const volume = quotes.volume?.[quotes.volume.length - 1] || 0;

      // Calculate 24h change
      const priceChangePercent = ((currentPrice - prevClose) / prevClose) * 100;

      // Prepare candlestick data for technical analysis
      const candles = [];
      const timestamps = result.timestamp || [];
      for (let i = 0; i < quotes.open.length; i++) {
        if (quotes.open[i] !== null) {
          candles.push({
            time: timestamps[i] * 1000,
            open: quotes.open[i],
            high: quotes.high[i],
            low: quotes.low[i],
            close: quotes.close[i],
            volume: quotes.volume[i] || 0,
          });
        }
      }

      if (candles.length < 50) {
        this.logger.warn(`${symbol}: Not enough candles`);
        return null;
      }

      // Calculate technical indicators
      const rsi = this.calculateRSI(candles, 14);
      const ema20 = this.calculateEMA(candles.map((c: any) => c.close), 20);
      const ema50 = this.calculateEMA(candles.map((c: any) => c.close), 50);
      const { support, resistance } = this.findSupportResistance(candles);

      // Determine trading signal
      const lastClose = candles[candles.length - 1].close;
      const lastRSI = rsi[rsi.length - 1];

      let action: "BUY" | "SELL" | "HOLD" = "HOLD";
      let reasoning = "";
      let confidence = 0.5;

      // Bullish signals
      if (lastRSI < 30 && lastClose > ema20 && priceChangePercent > -2) {
        action = "BUY";
        confidence = 0.7 + (30 - lastRSI) / 100;
        reasoning = `RSI oversold (${lastRSI.toFixed(1)}). Price above EMA20. Potential bounce from support at $${support.toFixed(2)}.`;
      } else if (lastClose > ema20 && ema20 > ema50 && lastRSI > 40 && lastRSI < 70) {
        action = "BUY";
        confidence = 0.65 + (lastRSI > 50 ? 0.1 : 0);
        reasoning = `Uptrend confirmed (EMA20 > EMA50). RSI in healthy zone (${lastRSI.toFixed(1)}). Breakout above resistance likely at $${resistance.toFixed(2)}.`;
      } else if (priceChangePercent < -3 && lastRSI < 40) {
        action = "BUY";
        confidence = 0.75;
        reasoning = `Significant dip detected (${priceChangePercent.toFixed(2)}% 24h). Oversold RSI (${lastRSI.toFixed(1)}). Good risk/reward entry.`;
      }
      // Bearish signals
      else if (lastRSI > 70 && lastClose < ema20) {
        action = "SELL";
        confidence = 0.7 + (lastRSI - 70) / 100;
        reasoning = `RSI overbought (${lastRSI.toFixed(1)}). Price below EMA20. Reversal likely near resistance at $${resistance.toFixed(2)}.`;
      } else if (lastClose < ema20 && ema20 < ema50 && lastRSI < 60) {
        action = "SELL";
        confidence = 0.65;
        reasoning = `Downtrend confirmed (EMA20 < EMA50). RSI weakening (${lastRSI.toFixed(1)}). Support at $${support.toFixed(2)}.`;
      } else if (priceChangePercent > 5 && lastRSI > 75) {
        action = "SELL";
        confidence = 0.75;
        reasoning = `Strong pump detected (${priceChangePercent.toFixed(2)}% 24h). RSI extremely overbought (${lastRSI.toFixed(1)}). Take profits recommended.`;
      }

      // Only return ideas with clear signals
      if (action === "HOLD") {
        return null;
      }

      const isBuy = action === "BUY";
      const stopLoss = isBuy ? support : resistance;
      const takeProfit = isBuy ? resistance : support;

      // Calculate position size based on volatility
      const atr = this.calculateATR(candles, 14);
      const volatility = atr / currentPrice;
      const baseQuantity = volatility > 0.03 ? 0.1 : volatility > 0.02 ? 0.2 : 0.3;

      // Calculate risk/reward ratio
      const risk = Math.abs(currentPrice - stopLoss);
      const reward = Math.abs(takeProfit - currentPrice);
      const riskRewardRatio = reward / risk;

      // Skip if risk/reward is poor
      if (riskRewardRatio < 1.5) {
        return null;
      }

      return {
        symbol,
        action,
        quantity: baseQuantity.toFixed(4),
        entryPrice: this.formatPrice(currentPrice),
        stopLoss: this.formatPrice(stopLoss),
        takeProfit: this.formatPrice(takeProfit),
        reasoning: `${action} ${symbol} - ${reasoning} 24h Change: ${priceChangePercent.toFixed(2)}%. Volume: ${(volume / 1000000).toFixed(1)}M.`,
        confidence: confidence.toFixed(2),
        riskReward: riskRewardRatio.toFixed(1),
        urgency: confidence > 0.75 ? "HIGH" : "MEDIUM",
      };
    } catch (error: any) {
      this.logger.error(`Error analyzing stock/ETF ${symbol}: ${error.message}`);
      return null;
    }
  }

  /**
   * Analyze a symbol using LLM-based analysis
   * This method uses AI to generate trading ideas based on market data and context
   */
  private async analyzeSymbolWithLLM(
    symbol: string,
    assetType: string = "CRYPTO"
  ): Promise<any | null> {
    try {
      // First, fetch the basic market data
      let currentPrice: number;
      let priceChangePercent: number;
      let volume: number;
      let marketContext: any = {};

      if (assetType === "CRYPTO") {
        // Fetch crypto data from Binance
        const tickerResponse = await fetch(
          `${this.BINANCE_API}/api/v3/ticker/24hr?symbol=${symbol}`
        );
        const ticker: any = await tickerResponse.json();

        currentPrice = parseFloat(ticker.lastPrice);
        priceChangePercent = parseFloat(ticker.priceChangePercent);
        volume = parseFloat(ticker.quoteVolume);

        // Fetch klines for technical context
        const klinesResponse = await fetch(
          `${this.BINANCE_API}/api/v3/klines?symbol=${symbol}&interval=1h&limit=24`
        );
        const klinesData = await klinesResponse.json() as any[][];

        const recentCandles = klinesData.slice(-10).map((k: any[]) => ({
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
        }));

        marketContext = {
          recentPriceAction: recentCandles,
          high24h: parseFloat(ticker.highPrice),
          low24h: parseFloat(ticker.lowPrice),
        };
      } else {
        // For stocks/ETFs, fetch comprehensive data from Yahoo Finance
        // Fetch 1 year of daily data for technical indicators
        this.logger.log(`Fetching enhanced data for ${symbol} from Yahoo Finance...`);

        const response = await fetch(
          `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=1y`
        );
        const data: any = await response.json();
        const result = data.chart?.result?.[0];
        const meta = result?.meta;
        const quotes = result?.indicators?.quote?.[0];

        this.logger.debug(`${symbol} Yahoo Finance meta keys:`, meta ? Object.keys(meta).join(', ') : 'null');
        this.logger.debug(`${symbol} data points: ${quotes?.close?.length || 0}`);

        if (!meta || !quotes || quotes.close.length < 200) {
          this.logger.warn(`Insufficient data for ${symbol}: ${!meta ? 'no meta' : !quotes ? 'no quotes' : `only ${quotes.close.length} data points`}`);
          return null;
        }

        const closes = quotes.close.filter((c: number | null) => c !== null) as number[];
        const highs = quotes.high.filter((h: number | null) => h !== null) as number[];
        const lows = quotes.low.filter((l: number | null) => l !== null) as number[];
        const volumes = quotes.volume.filter((v: number | null) => v !== null) as number[];

        this.logger.debug(`${symbol} Filtered data: ${closes.length} closes, ${volumes.length} volumes`);

        currentPrice = meta?.regularMarketPrice || closes[closes.length - 1];
        const prevClose = meta?.previousClose;

        if (!prevClose) {
          this.logger.warn(`${symbol}: No previousClose data available`);
          priceChangePercent = 0;
        } else {
          priceChangePercent = ((currentPrice - prevClose) / prevClose) * 100;
        }

        volume = meta?.regularMarketVolume || volumes[volumes.length - 1] || 0;

        // Calculate Technical Indicators
        const rsi = this.calculateRSIFromCloses(closes);
        const currentRSI = rsi[rsi.length - 1];

        // Moving Averages
        const ma20 = this.calculateSMA(closes, 20);
        const ma50 = this.calculateSMA(closes, 50);
        const ma200 = this.calculateSMA(closes, 200);

        // Bollinger Bands
        const bb = this.calculateBollingerBands(closes, 20, 2);
        const bbPosition = ((currentPrice - bb.lower) / (bb.upper - bb.lower)) * 100;

        // MACD
        const macd = this.calculateMACD(closes);
        const macdSignal = macd.histogram > 0 ? "bullish" : "bearish";

        // Volume Analysis
        const avgVolume = this.calculateSMA(volumes, 20);
        const volumeRatio = volume / avgVolume;

        // Price Position
        const priceVs52w = ((currentPrice - meta?.fiftyTwoWeekLow) / (meta?.fiftyTwoWeekHigh - meta?.fiftyTwoWeekLow)) * 100;

        marketContext = {
          high52w: meta?.fiftyTwoWeekHigh,
          low52w: meta?.fiftyTwoWeekLow,
          marketCap: meta?.marketCap,
          // Technical Indicators
          technicalIndicators: {
            rsi: currentRSI,
            rsiStatus: currentRSI > 70 ? "overbought" : currentRSI < 30 ? "oversold" : "neutral",
            ma20: ma20,
            ma50: ma50,
            ma200: ma200,
            aboveMA20: currentPrice > ma20,
            aboveMA50: currentPrice > ma50,
            aboveMA200: currentPrice > ma200,
            trend: currentPrice > ma20 && ma20 > ma50 ? "uptrend" : currentPrice < ma20 && ma20 < ma50 ? "downtrend" : "sideways",
            bollingerBands: {
              upper: bb.upper,
              middle: bb.middle,
              lower: bb.lower,
              position: bbPosition,
              signal: bbPosition > 80 ? "near upper" : bbPosition < 20 ? "near lower" : "middle"
            },
            macd: {
              value: macd.value,
              signal: macd.signal,
              histogram: macd.histogram,
              trend: macdSignal
            },
            volumeAnalysis: {
              current: volume,
              average: avgVolume,
              ratio: volumeRatio,
              signal: volumeRatio > 1.5 ? "high" : volumeRatio < 0.5 ? "low" : "normal"
            }
          },
          // Price Position
          pricePosition: {
            current: currentPrice,
            vs52wHigh: ((meta?.fiftyTwoWeekHigh - currentPrice) / currentPrice * 100).toFixed(2),
            vs52wLow: ((currentPrice - meta?.fiftyTwoWeekLow) / currentPrice * 100).toFixed(2),
            percentile: priceVs52w.toFixed(1),
            near52wHigh: priceVs52w > 80,
            near52wLow: priceVs52w < 20
          },
          // Financial Metrics (from summary)
          financialMetrics: {
            trailingPE: meta?.trailingPE,
            forwardPE: meta?.forwardPE,
            pegRatio: meta?.pegRatio,
            priceToBook: meta?.bookValue ? (currentPrice / meta?.bookValue) : null,
            dividendYield: meta?.dividendYield ? (meta?.dividendYield * 100) : null,
            eps: meta?.epsTrailingTwelveMonths,
            marketCapStr: meta?.marketCap ? this.formatMarketCap(meta.marketCap) : null
          }
        };

        this.logger.log(`Enhanced data for ${symbol}: RSI=${currentRSI.toFixed(1)}, Trend=${marketContext.technicalIndicators.trend}, P/E=${marketContext.financialMetrics.trailingPE?.toFixed(1) || 'N/A'}`);

        // Debug: Log the full marketContext structure
        this.logger.debug(`Full marketContext for ${symbol}:`, JSON.stringify(marketContext, null, 2));
      }

      // Fetch prompt from Prompt Library
      const promptTemplate = await prisma.promptLibrary.findFirst({
        where: {
          taskType: 'idea_generation',
          isActive: true,
        },
        orderBy: {
          version: 'desc',
        },
      });

      if (!promptTemplate) {
        this.logger.warn('No active prompt template found for idea_generation');
        return null;
      }

      this.logger.log(`Using prompt template: ${promptTemplate.name} v${promptTemplate.version}`);

      // Use JSON schema from database field if available
      const jsonSchema = promptTemplate.jsonSchema as any;
      if (jsonSchema) {
        this.logger.log('Using JSON schema from prompt template');
      } else {
        this.logger.warn('No JSON schema found in prompt template');
      }

      // Prepare market data for variable substitution
      const marketDataJson = JSON.stringify({
        symbol,
        assetType,
        currentPrice,
        priceChange24h: priceChangePercent,
        volume24h: volume,
        ...marketContext,
      }, null, 2);

      // Substitute variables in user prompt template
      const userPrompt = promptTemplate.userPromptTemplate.replace(
        /{{market_data}}/g,
        marketDataJson
      );

      const messages: LLMMessage[] = [
        { role: "system", content: promptTemplate.systemPrompt },
        { role: "user", content: userPrompt }
      ];

      // Get model for idea generation
      const model = await this.llmService.getModelForTask("idea_generation");
      if (!model) {
        this.logger.warn("No LLM model available for idea generation, falling back to technical analysis");
        return null;
      }

      const response = await this.llmService.generate({
        model: model.modelName,
        messages,
        temperature: 0, // DETERMINISTIC: Same input = same output
        maxTokens: 2000, // Increased to handle verbose models and ensure complete JSON
        responseSchema: jsonSchema, // Structured output for JSON schema compliance
        taskType: 'idea_generation',
        metadata: {
          symbol,
          assetType,
          hasJsonSchema: !!jsonSchema,
          promptTemplate: promptTemplate.name,
        },
      } as any);

      // Parse the LLM response
      const jsonContent = response.content.trim();

      // Extract JSON from the content - more robust approach
      // Try to find the last complete JSON object in the response
      // (models often add reasoning before the final JSON)
      let jsonMatch = null;

      // First, try to match the entire response as JSON
      try {
        JSON.parse(jsonContent);
        jsonMatch = [jsonContent];
      } catch {
        // Not pure JSON, try to find JSON object in the content
        // Look for the pattern that starts with {"action" and ends with }
        const objectPattern = /\{[\s\S]*?"action"[\s\S]*?"riskReward"[\s\S]*?\}/g;
        const matches = Array.from(jsonContent.matchAll(objectPattern));

        if (matches.length > 0) {
          // Use the last match (models often put the final JSON at the end)
          jsonMatch = [matches[matches.length - 1][0]];
        }
      }

      if (!jsonMatch) {
        this.logger.warn(`Failed to extract complete JSON for ${symbol}. Response length: ${jsonContent.length}. Preview: ${jsonContent.substring(0, 300)}...`);
        return null;
      }

      let llmAnalysis;
      try {
        llmAnalysis = JSON.parse(jsonMatch[0]);
        this.logger.log(`Successfully parsed JSON for ${symbol}: action=${llmAnalysis.action}, confidence=${llmAnalysis.confidence}`);
      } catch (error) {
        this.logger.warn(`Failed to parse JSON for ${symbol}: ${error}. Matched content: ${jsonMatch[0].substring(0, 200)}...`);
        return null;
      }

      // Handle HOLD action - save it but skip further processing
      if (llmAnalysis.action === "HOLD") {
        this.logger.log(`${symbol}: LLM recommends HOLD with reasoning: ${llmAnalysis.reasoning?.substring(0, 100)}...`);

        // Return HOLD idea with minimal data
        return {
          symbol,
          action: "HOLD",
          quantity: 0,
          entryPrice: 0,
          stopLoss: 0,
          takeProfit: 0,
          reasoning: llmAnalysis.reasoning || "No clear trading signal",
          confidence: llmAnalysis.confidence || 0.5,
          riskReward: 0,
          urgency: "LOW",
          metadata: {
            entryHint: llmAnalysis.entryHint || "N/A",
            stopLossHint: llmAnalysis.stopLossHint || "N/A",
            takeProfitHint: llmAnalysis.takeProfitHint || "N/A",
            riskReward: llmAnalysis.riskReward || "N/A"
          }
        };
      }

      // Only proceed if we have a clear action
      if (!["BUY", "SELL"].includes(llmAnalysis.action)) {
        this.logger.warn(`${symbol}: Unknown action ${llmAnalysis.action}, skipping`);
        return null;
      }

      const action = llmAnalysis.action;
      const isBuy = action === "BUY";

      // Calculate prices based on LLM hints
      let entryPrice = currentPrice;
      let stopLoss: number;
      let takeProfit: number;

      // Estimate stop loss and take profit based on price action and LLM hints
      const atrPercent = 0.02; // Assume 2% average true range

      if (isBuy) {
        stopLoss = currentPrice * (1 - atrPercent * 1.5); // 1.5x ATR below
        takeProfit = currentPrice * (1 + atrPercent * 3); // 3x ATR above
      } else {
        stopLoss = currentPrice * (1 + atrPercent * 1.5); // 1.5x ATR above
        takeProfit = currentPrice * (1 - atrPercent * 3); // 3x ATR below
      }

      // Calculate position size
      const baseQuantity = 0.2; // LLM suggests, use moderate position

      // Calculate risk/reward ratio
      const risk = Math.abs(entryPrice - stopLoss);
      const reward = Math.abs(takeProfit - entryPrice);
      const riskRewardRatio = reward / risk;

      // Skip if risk/reward is poor
      if (riskRewardRatio < 1.5) {
        this.logger.log(`${symbol}: Poor risk/reward ratio (${riskRewardRatio.toFixed(2)}), skipping`);
        return null;
      }

      return {
        symbol,
        action,
        quantity: baseQuantity.toFixed(4),
        entryPrice: this.formatPrice(entryPrice),
        stopLoss: this.formatPrice(stopLoss),
        takeProfit: this.formatPrice(takeProfit),
        reasoning: `${action} ${symbol} - ${llmAnalysis.reasoning || 'LLM Analysis'} 24h Change: ${priceChangePercent.toFixed(2)}%. LLM Confidence: ${(llmAnalysis.confidence * 100).toFixed(0)}%.`,
        confidence: (llmAnalysis.confidence || 0.7).toFixed(2),
        riskReward: riskRewardRatio.toFixed(1),
        urgency: (llmAnalysis.confidence || 0.7) > 0.75 ? "HIGH" : "MEDIUM",
        analysisSource: "LLM",
      };
    } catch (error: any) {
      // Check for specific error types and provide helpful feedback
      if (error.message?.includes('403') || error.message?.includes('Country')) {
        this.logger.error(`LLM API error for ${symbol}: API access restricted. Please check your LLM provider API key and region settings.`);
      } else if (error.message?.includes('401') || error.message?.includes('Unauthorized')) {
        this.logger.error(`LLM API error for ${symbol}: Invalid API key. Please configure a valid API key for the LLM provider.`);
      } else if (error.message?.includes('No model available')) {
        this.logger.warn(`No LLM model available for ${symbol}. Please configure LLM models in the database.`);
      } else {
        this.logger.error(`Error in LLM analysis for ${symbol}: ${error.message}`);
      }
      return null;
    }
  }

  /**
   * Enhanced LLM analysis with portfolio context and additional data
   * Integrates data collector and risk analyzer for comprehensive insights
   */
  private async analyzeSymbolWithEnhancedLLM(
    symbol: string,
    assetType: string = "CRYPTO",
    portfolioId?: string
  ): Promise<any | null> {
    try {
      this.logger.log(`Enhanced LLM analysis for ${symbol} with ALL data sources`);

      // Step 1: Fetch basic market data (price, volume, 24h change) WITHOUT making LLM call
      let currentPrice: number;
      let priceChangePercent: number;
      let volume: number;
      let high24h: number;
      let low24h: number;

      if (assetType === "CRYPTO") {
        // Fetch crypto data from Binance
        const tickerResponse = await fetch(
          `${this.BINANCE_API}/api/v3/ticker/24hr?symbol=${symbol}`
        );
        const ticker: any = await tickerResponse.json();

        currentPrice = parseFloat(ticker.lastPrice);
        priceChangePercent = parseFloat(ticker.priceChangePercent);
        volume = parseFloat(ticker.quoteVolume);
        high24h = parseFloat(ticker.highPrice);
        low24h = parseFloat(ticker.lowPrice);

        this.logger.log(`Basic market data for ${symbol}: Price=$${currentPrice}, Change=${priceChangePercent.toFixed(2)}%, Vol=$${volume.toFixed(0)}`);
      } else {
        // For stocks/ETFs - we need at least basic price data
        // This is a simplified version - in production you'd want more comprehensive data
        const response = await fetch(
          `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=1d`
        );
        const data: any = await response.json();
        const meta = data.chart?.result?.[0]?.meta;

        if (!meta) {
          this.logger.warn(`Could not fetch basic market data for ${symbol}`);
          return null;
        }

        currentPrice = meta.regularMarketPrice || 0;
        const prevClose = meta.previousClose || currentPrice;
        priceChangePercent = ((currentPrice - prevClose) / prevClose) * 100;
        volume = meta.regularMarketVolume || 0;
        high24h = 0; // Not available from this endpoint
        low24h = 0;
      }

      // Step 2: Fetch ALL enhanced data using the new enhanced data collector
      const [financial, trend, analyst, fundFlow, institutional] = await Promise.all([
        this.enhancedDataCollector.getFinancialData(symbol).catch(() => ({ success: false, data: undefined, source: 'fallback', timestamp: new Date() })),
        this.enhancedDataCollector.getTrendAnalysis(symbol, assetType).catch(() => ({ success: false, data: undefined, source: 'fallback', timestamp: new Date() })),
        assetType !== "CRYPTO" ? this.enhancedDataCollector.getAnalystRatings(symbol).catch(() => ({ success: false, data: undefined, source: 'fallback', timestamp: new Date() })) : null,
        this.enhancedDataCollector.getFundFlow(symbol, assetType).catch(() => ({ success: false, data: undefined, source: 'fallback', timestamp: new Date() })),
        assetType !== "CRYPTO" ? this.enhancedDataCollector.getInstitutionalHoldings(symbol).catch(() => ({ success: false, data: undefined, source: 'fallback', timestamp: new Date() })) : null,
      ]);

      this.logger.log(`Data sources for ${symbol}: financial=${financial.success}, trend=${trend.success}, analyst=${analyst?.success}, fundFlow=${fundFlow.success}, institutional=${institutional?.success}`);

      // Get portfolio risk context if portfolioId is provided
      let portfolioContext = null;
      if (portfolioId) {
        try {
          const riskSummary = await this.riskAnalyzer.getPortfolioRiskSummary(portfolioId);
          portfolioContext = {
            concentration: riskSummary.concentration,
            diversificationScore: riskSummary.correlation.diversificationScore,
            varRisk: `${riskSummary.var.varPercentage.toFixed(2)}%`,
            topHoldings: riskSummary.concentration.largestPositions.slice(0, 5).map((p) => ({
              symbol: p.symbol,
              percentage: p.percentage.toFixed(2),
            })),
            riskLevel: riskSummary.riskLevel,
          };
        } catch (error: any) {
          this.logger.warn(`Could not fetch portfolio context: ${error.message}`);
        }
      }

      // Prepare base market data object for LLM (without making LLM call yet)
      const baseMarketData = {
        symbol,
        assetType,
        // Basic Market Data (always included)
        currentPrice,
        priceChangePercent,
        volume,
        high24h,
        low24h,
        // Financial Data (NEW)
        financial: financial.success ? {
          peRatio: financial.data?.peRatio,
          eps: financial.data?.eps,
          revenueGrowth: financial.data?.revenueGrowth,
          profitMargin: financial.data?.profitMargin,
          debtToEquity: financial.data?.debtToEquity,
          marketCap: financial.data?.marketCap,
        } : null,
        // Historical Trend Data (NEW)
        trend: trend.success ? {
          trend1Y: trend.data?.trends?.find(t => t.timeframe === '1Y'),
          trend3M: trend.data?.trends?.find(t => t.timeframe === '3M'),
          trend1M: trend.data?.trends?.find(t => t.timeframe === '1M'),
          supportLevels: trend.data?.supportLevels,
          resistanceLevels: trend.data?.resistanceLevels,
          patterns: trend.data?.patterns,
          distanceFrom52wHigh: trend.data?.distanceFrom52wHigh,
          distanceFrom52wLow: trend.data?.distanceFrom52wLow,
        } : null,
        // Analyst Ratings (ENHANCED)
        analystRatings: analyst?.success ? {
          consensus: analyst.data?.consensus,
          totalAnalysts: analyst.data?.totalAnalysts,
          priceTargets: analyst.data?.priceTargets,
          strongBuy: analyst.data?.strongBuy,
          buy: analyst.data?.buy,
          hold: analyst.data?.hold,
          sell: analyst.data?.sell,
          strongSell: analyst.data?.strongSell,
          ratingTrend: analyst.data?.ratingTrend,
        } : null,
        // Fund Flow Data (ENHANCED)
        fundFlow: fundFlow.success ? {
          netFlow: fundFlow.data?.netFlow,
          flowRate: fundFlow.data?.flowRate,
          period: fundFlow.data?.period,
          institutionalFlow: fundFlow.data?.institutionalFlow,
          retailFlow: fundFlow.data?.retailFlow,
          smartMoneyIndex: fundFlow.data?.smartMoneyIndex,
          priceVsFlowDivergence: fundFlow.data?.priceVsFlowDivergence,
        } : null,
        // Institutional Holdings (ENHANCED)
        institutional: institutional?.success ? {
          totalOwnership: institutional.data?.totalInstitutionalOwnership,
          totalInstitutions: institutional.data?.totalInstitutions,
          topHolders: institutional.data?.topHolders,
          insiderSentiment: institutional.data?.insiderSentiment,
          ownershipTrend: institutional.data?.ownershipTrend,
        } : null,
        // Portfolio context
        portfolioContext,
      };

      // CHECK CACHE FIRST for deterministic results
      const cacheKey = this.generateCacheKey(symbol, assetType, baseMarketData, portfolioContext);
      const cachedResponse = this.getCachedResponse(cacheKey);
      if (cachedResponse) {
        this.logger.log(`✅ Using cached analysis for ${symbol}`);
        return cachedResponse;
      }

      // Try to use deep thinking prompt template if available
      const promptTemplate = await prisma.promptLibrary.findFirst({
        where: {
          name: 'deep-thinking-idea-generation',
          isActive: true,
        },
        orderBy: {
          version: 'desc',
        },
      });

      if (promptTemplate) {
        this.logger.log('Using deep-thinking prompt template for enhanced analysis');

        const jsonSchema = promptTemplate.jsonSchema as any;

        // Prepare the user prompt with enhanced data
        const marketDataJson = JSON.stringify(baseMarketData, null, 2);

        const userPrompt = promptTemplate.userPromptTemplate
          .replace(/{{symbol}}/g, symbol)
          .replace(/{{assetType}}/g, assetType)
          .replace(/{{market_data}}/g, marketDataJson)
          .replace(/{{portfolio_context}}/g, portfolioContext ? JSON.stringify(portfolioContext, null, 2) : 'Not available');

        const messages: LLMMessage[] = [
          { role: "system", content: promptTemplate.systemPrompt },
          { role: "user", content: userPrompt }
        ];

        // Get model for idea generation
        const model = await this.llmService.getModelForTask("idea_generation");
        if (!model) {
          this.logger.warn("No LLM model available for enhanced idea generation, falling back to basic analysis");
          return this.analyzeSymbolWithLLM(symbol, assetType);
        }

        const response = await this.llmService.generate({
          model: model.modelName,
          messages,
          temperature: 0, // DETERMINISTIC: Same input = same output
          maxTokens: 3000,
          responseSchema: jsonSchema,
          taskType: 'idea_generation',
          metadata: {
            symbol,
            assetType,
            hasPortfolioContext: !!portfolioContext,
            hasEnhancedData: !!(fundFlow?.success || institutional?.success || analyst?.success),
            promptTemplate: promptTemplate.name,
          },
        } as any);

        // Parse the enhanced LLM response
        try {
          const jsonContent = response.content.trim();

          // Extract JSON from the content
          let jsonMatch = null;
          try {
            JSON.parse(jsonContent);
            jsonMatch = [jsonContent];
          } catch {
            const objectPattern = /\{[\s\S]*?"action"[\s\S]*?\}/;
            const matches = Array.from(jsonContent.matchAll(new RegExp(objectPattern, 'g')));

            if (matches.length > 0) {
              jsonMatch = [matches[matches.length - 1][0]];
            }
          }

          if (!jsonMatch) {
            this.logger.warn(`Could not extract JSON for ${symbol}, falling back to basic analysis`);
            return this.analyzeSymbolWithLLM(symbol, assetType);
          }

          const enhancedAnalysis = JSON.parse(jsonMatch[0]);

          // Handle both "action" (schema) and "recommendation" (some LLMs return this)
          const action = enhancedAnalysis.action || enhancedAnalysis.recommendation || "HOLD";

          // Solution 2: Use standardized reasoning format
          let reasoning = this.formatReasoning(enhancedAnalysis, symbol, baseMarketData);

          // Final fallback if formatReasoning returned empty
          if (!reasoning || reasoning === 'No detailed analysis available.') {
            // Try to use LLM's reasoning if available
            const llmReasoning = enhancedAnalysis.rationale || enhancedAnalysis.reasoning;
            if (llmReasoning) {
              reasoning = llmReasoning;
            } else {
              reasoning = `${action} ${symbol} - Enhanced LLM analysis`;
            }
          }

          // Ensure reasoning is a string
          if (typeof reasoning !== 'string') {
            reasoning = `${action} ${symbol} - Enhanced LLM analysis`;
          }

          this.logger.log(`Formatted reasoning for ${symbol}: ${reasoning.substring(0, 100)}...`);

          // LLM now provides entryPrice, stopLoss, takeProfit directly
          // Only set stop_loss and take_profit if they have actual values (not for HOLD or missing values)
          const hasValidPrices = action !== "HOLD" &&
                                enhancedAnalysis.stopLoss &&
                                enhancedAnalysis.takeProfit &&
                                enhancedAnalysis.stopLoss !== 0 &&
                                enhancedAnalysis.takeProfit !== 0;

          return {
            symbol,
            action,
            quantity: enhancedAnalysis.quantity || 0,
            entryPrice: enhancedAnalysis.entryPrice || currentPrice,
            stopLoss: hasValidPrices ? enhancedAnalysis.stopLoss : null,
            takeProfit: hasValidPrices ? enhancedAnalysis.takeProfit : null,
            reasoning,
            confidence: enhancedAnalysis.confidence || 0.5,
            riskReward: enhancedAnalysis.riskReward || 0,
            urgency: (enhancedAnalysis.confidence || 0.5) > 0.75 ? "HIGH" : "MEDIUM",
            timeframe: enhancedAnalysis.timeframe || "MEDIUM_TERM",
            marketContext: enhancedAnalysis.marketContext,
            technicalAssessment: enhancedAnalysis.technicalAssessment,
            riskAnalysis: enhancedAnalysis.riskAnalysis,
            regulatoryDisclaimer: enhancedAnalysis.regulatoryDisclaimer,
            analysisSource: "Enhanced LLM",
            hasEnhancedData: true,
          };

          // CACHE THE RESULT for future deterministic results
          this.setCachedResponse(cacheKey, enhancedAnalysis);

          return enhancedAnalysis;
        } catch (parseError: any) {
          this.logger.warn(`Failed to parse enhanced LLM response: ${parseError.message}, falling back to technical analysis`);
          // Fallback to technical analysis for consistency
          return assetType === "CRYPTO"
            ? this.analyzeCryptoSymbol(symbol)
            : this.analyzeStockSymbol(symbol);
        }
      }

      // If no deep thinking prompt, fall back to technical analysis
      this.logger.log('No deep-thinking prompt template found, using technical analysis');
      return assetType === "CRYPTO"
        ? this.analyzeCryptoSymbol(symbol)
        : this.analyzeStockSymbol(symbol);
    } catch (error: any) {
      this.logger.error(`Error in enhanced LLM analysis for ${symbol}: ${error.message}`);
      // Final fallback to technical analysis (consistent behavior)
      return assetType === "CRYPTO"
        ? this.analyzeCryptoSymbol(symbol)
        : this.analyzeStockSymbol(symbol);
    }
  }

  /**
   * Analyze top cryptocurrencies for trading opportunities
   */
  private async analyzeTopCryptos(excludeSymbols: string[] = []): Promise<any[]> {
    const topSymbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "AVAXUSDT", "MATICUSDT", "DOTUSDT"];
    const available = topSymbols.filter(s => !excludeSymbols.includes(s));

    const ideas = [];
    for (const symbol of available.slice(0, 5)) {
      try {
        const analysis = await this.analyzeCryptoSymbol(symbol);
        if (analysis) {
          ideas.push(analysis);
          if (ideas.length >= 2) break; // Get 2-3 good ideas
        }
      } catch (error) {
        // Skip if analysis fails
        continue;
      }
    }

    return ideas;
  }

  /**
   * Calculate RSI (Relative Strength Index)
   */
  private calculateRSI(candles: any[], period: number = 14): number[] {
    const closes = candles.map(c => c.close);
    const rsi: number[] = [];

    for (let i = 0; i < closes.length; i++) {
      if (i < period) {
        rsi.push(50); // Neutral for initial values
        continue;
      }

      let gains = 0;
      let losses = 0;

      for (let j = i - period + 1; j <= i; j++) {
        const change = closes[j] - closes[j - 1];
        if (change > 0) {
          gains += change;
        } else {
          losses += Math.abs(change);
        }
      }

      const avgGain = gains / period;
      const avgLoss = losses / period;

      if (avgLoss === 0) {
        rsi.push(100);
      } else {
        const rs = avgGain / avgLoss;
        rsi.push(100 - (100 / (1 + rs)));
      }
    }

    return rsi;
  }

  /**
   * Calculate EMA (Exponential Moving Average)
   */
  private calculateEMA(prices: number[], period: number): number {
    const k = 2 / (period + 1);
    let ema = prices[0];

    for (let i = 1; i < prices.length; i++) {
      ema = prices[i] * k + ema * (1 - k);
    }

    return ema;
  }

  /**
   * Calculate ATR (Average True Range) for volatility
   */
  private calculateATR(candles: any[], period: number = 14): number {
    const trueRanges: number[] = [];

    for (let i = 1; i < candles.length; i++) {
      const high = candles[i].high;
      const low = candles[i].low;
      const prevClose = candles[i - 1].close;

      const tr = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low - prevClose)
      );

      trueRanges.push(tr);
    }

    // Simple average of last 'period' true ranges
    const recentTRs = trueRanges.slice(-period);
    const atr = recentTRs.reduce((sum, tr) => sum + tr, 0) / recentTRs.length;

    return atr;
  }

  /**
   * Find support and resistance levels from recent price action
   */
  private findSupportResistance(candles: any[]): { support: number; resistance: number } {
    const recentCandles = candles.slice(-20);
    const highs = recentCandles.map(c => c.high);
    const lows = recentCandles.map(c => c.low);

    // Find resistance: recent highs
    const sortedHighs = [...highs].sort((a, b) => a - b);
    const resistance = sortedHighs[Math.floor(sortedHighs.length * 0.9)]; // 90th percentile

    // Find support: recent lows
    const sortedLows = [...lows].sort((a, b) => a - b);
    const support = sortedLows[Math.floor(sortedLows.length * 0.1)]; // 10th percentile

    return { support, resistance };
  }

  /**
   * Calculate RSI from array of closing prices
   */
  private calculateRSIFromCloses(closes: number[], period: number = 14): number[] {
    const rsi: number[] = [];

    for (let i = 0; i < closes.length; i++) {
      if (i < period) {
        rsi.push(50); // Neutral for initial values
        continue;
      }

      let gains = 0;
      let losses = 0;

      for (let j = i - period + 1; j <= i; j++) {
        const change = closes[j] - closes[j - 1];
        if (change > 0) {
          gains += change;
        } else {
          losses += Math.abs(change);
        }
      }

      const avgGain = gains / period;
      const avgLoss = losses / period;

      if (avgLoss === 0) {
        rsi.push(100);
      } else {
        const rs = avgGain / avgLoss;
        rsi.push(100 - (100 / (1 + rs)));
      }
    }

    return rsi;
  }

  /**
   * Calculate Simple Moving Average
   */
  private calculateSMA(values: number[], period: number): number {
    if (values.length < period) {
      return values[values.length - 1] || 0;
    }

    const slice = values.slice(-period);
    const sum = slice.reduce((a, b) => a + b, 0);
    return sum / period;
  }

  /**
   * Calculate Bollinger Bands
   */
  private calculateBollingerBands(closes: number[], period: number = 20, stdDev: number = 2): { upper: number; middle: number; lower: number } {
    if (closes.length < period) {
      const currentPrice = closes[closes.length - 1];
      return { upper: currentPrice, middle: currentPrice, lower: currentPrice };
    }

    const slice = closes.slice(-period);
    const sma = slice.reduce((a, b) => a + b, 0) / period;

    // Calculate standard deviation
    const squaredDiffs = slice.map(price => Math.pow(price - sma, 2));
    const variance = squaredDiffs.reduce((a, b) => a + b, 0) / period;
    const stdDeviation = Math.sqrt(variance);

    return {
      middle: sma,
      upper: sma + (stdDeviation * stdDev),
      lower: sma - (stdDeviation * stdDev)
    };
  }

  /**
   * Calculate MACD (Moving Average Convergence Divergence)
   * Returns { value, signal, histogram }
   */
  private calculateMACD(closes: number[], fastPeriod: number = 12, slowPeriod: number = 26, signalPeriod: number = 9): { value: number; signal: number; histogram: number } {
    if (closes.length < slowPeriod + signalPeriod) {
      return { value: 0, signal: 0, histogram: 0 };
    }

    // Calculate EMAs
    const emaFast = this.calculateEMAFromArray(closes, fastPeriod);
    const emaSlow = this.calculateEMAFromArray(closes, slowPeriod);

    // MACD line = Fast EMA - Slow EMA
    const macdLine = emaFast - emaSlow;

    // For simplicity, return the current MACD value
    // In a full implementation, you'd calculate the signal line from MACD history
    return {
      value: macdLine,
      signal: macdLine * 0.9, // Simplified signal line
      histogram: macdLine * 0.1 // Simplified histogram
    };
  }

  /**
   * Helper to calculate EMA from array (doesn't store state)
   */
  private calculateEMAFromArray(prices: number[], period: number): number {
    const k = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;

    for (let i = period; i < prices.length; i++) {
      ema = prices[i] * k + ema * (1 - k);
    }

    return ema;
  }

  /**
   * Format market cap to human readable string
   */
  private formatMarketCap(marketCap: number): string {
    if (marketCap >= 1e12) {
      return `${(marketCap / 1e12).toFixed(2)}T`;
    } else if (marketCap >= 1e9) {
      return `${(marketCap / 1e9).toFixed(2)}B`;
    } else if (marketCap >= 1e6) {
      return `${(marketCap / 1e6).toFixed(2)}M`;
    } else {
      return `${marketCap.toLocaleString()}`;
    }
  }

  /**
   * Generate regulatory compliance disclaimer
   * Returns appropriate disclaimer based on analysis type and region
   */
  private getRegulatoryDisclaimer(analysisType: string = "general"): string {
    const baseDisclaimer =
      "⚠️ DISCLAIMER: This analysis is for informational and educational purposes only. " +
      "It does NOT constitute investment advice, financial advice, trading advice, " +
      "or any other type of advice. ";

    const riskDisclaimer =
      "Trading and investing involves significant risk of loss. " +
      "Past performance does not guarantee future results. " +
      "You should never invest money that you cannot afford to lose. ";

    const actionDisclaimer =
      "Always conduct your own research (DYOR) and due diligence before making any investment decisions. " +
      "Consider consulting with a qualified financial advisor, tax professional, or legal counsel " +
      "before making any investment decisions. ";

    const aiDisclaimer =
      "This analysis was generated by an AI system and may contain errors or inaccuracies. " +
      "The AI system does not have access to your complete financial situation, risk tolerance, " +
      "or investment objectives. ";

    const noRecommendationDisclaimer =
      "This is NOT a recommendation to buy, sell, or hold any security. " +
      "Any action taken based on this analysis is solely at your own risk. ";

    const shortDisclaimer = `${baseDisclaimer}${riskDisclaimer}${actionDisclaimer}${noRecommendationDisclaimer}`;

    const fullDisclaimer = `${baseDisclaimer}${riskDisclaimer}${actionDisclaimer}${aiDisclaimer}${noRecommendationDisclaimer}`;

    // Return shorter disclaimer for existing ideas, full for new ones
    return analysisType === "short" ? shortDisclaimer : fullDisclaimer;
  }

  /**
   * Append regulatory disclaimer to idea reasoning if not already present
   */
  private ensureRegulatoryCompliance(idea: any): any {
    const disclaimer = this.getRegulatoryDisclaimer("short");

    // Check if reasoning already contains a disclaimer
    const hasDisclaimer =
      idea.reasoning &&
      (idea.reasoning.includes("DISCLAIMER") ||
       idea.reasoning.includes("informational purposes only") ||
       idea.reasoning.includes("does not constitute"));

    // If no disclaimer in reasoning and LLM didn't provide one, append it
    if (!hasDisclaimer && !idea.regulatoryDisclaimer) {
      idea.regulatoryDisclaimer = disclaimer;
    }

    // Also ensure metadata includes disclaimer flag
    if (!idea.metadata) {
      idea.metadata = {};
    }
    idea.metadata.includesRegulatoryDisclaimer = !!idea.regulatoryDisclaimer || hasDisclaimer;

    return idea;
  }

  private async saveIdeaToDatabase(
    idea: any,
    portfolioId: string,
    positions: any[]
  ) {
    try {
      // Ensure regulatory compliance before saving
      idea = this.ensureRegulatoryCompliance(idea);

      // Determine idea type based on existing positions
      let ideaType: string | null = "NEW_POSITION";
      const existingPosition = positions.find((p: any) => p.symbol === idea.symbol);

      // Special handling for HOLD recommendations
      if (idea.action === "HOLD") {
        ideaType = "HOLD"; // HOLD recommendations use special type
        // Use existing position quantity if available
        if (existingPosition) {
          idea.quantity = existingPosition.quantity || 0;
        } else {
          idea.quantity = 0;
        }
      } else if (existingPosition) {
        // User already holds this position
        if (idea.action === "SELL") {
          ideaType = "CLOSE_POSITION"; // Sell existing holdings
        } else {
          ideaType = "ADD_TO_POSITION"; // Buy more of existing holding
        }
      } else {
        // User doesn't hold this position
        if (idea.action === "SELL") {
          ideaType = "SHORT_POSITION"; // Open short (if margin available)
        } else {
          ideaType = "NEW_POSITION"; // Open new long
        }
      }

      // Clean up reasoning if it's a JSON string
      let cleanedReasoning = idea.reasoning || '';
      if (cleanedReasoning.startsWith('{')) {
        try {
          const analysisObj = JSON.parse(cleanedReasoning);
          // Extract meaningful text from analysis object
          if (analysisObj.stage4_portfolio_context?.recommendationRationale) {
            cleanedReasoning = analysisObj.stage4_portfolio_context.recommendationRationale;
          } else if (analysisObj.stage4_risk_management?.recommendationRationale) {
            cleanedReasoning = analysisObj.stage4_risk_management.recommendationRationale;
          } else if (analysisObj.stage4_portfolio_context?.assessment) {
            cleanedReasoning = analysisObj.stage4_portfolio_context.assessment;
          } else if (analysisObj.stage3_portfolio_context?.assessment) {
            cleanedReasoning = analysisObj.stage3_portfolio_context.assessment;
          } else if (analysisObj.stage1_fundamentals?.assessment) {
            cleanedReasoning = analysisObj.stage1_fundamentals.assessment;
          } else {
            // Fallback: truncate the JSON to first 300 chars
            cleanedReasoning = cleanedReasoning.substring(0, 300) + '...';
          }
        } catch (e) {
          // If parsing fails, just truncate
          cleanedReasoning = cleanedReasoning.substring(0, 300) + '...';
        }
      }

      await prisma.investmentIdea.create({
        data: {
          portfolioId,
          agentVersion: "1.0.0",
          ideaType,
          symbol: idea.symbol,
          action: idea.action,
          quantity: parseFloat(idea.quantity) || 0,
          entryPrice: idea.entryPrice ? parseFloat(idea.entryPrice) : null,
          stopLoss: idea.stopLoss ? parseFloat(idea.stopLoss) : null,
          takeProfit: idea.takeProfit ? parseFloat(idea.takeProfit) : null,
          reasoning: cleanedReasoning,
          confidence: parseFloat(idea.confidence) || 0.5,
          riskRewardRatio: idea.riskReward ? parseFloat(idea.riskReward) : null,
          urgency: idea.urgency || "MEDIUM",
          status: "PENDING",
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
          dataSource: idea.analysisSource || "AI Analysis",
          generatedFor: portfolioId,
          metadata: idea.metadata || null,
        },
      });
      this.logger.log(`✅ Saved idea: ${idea.symbol} ${idea.action} (${ideaType})`);
    } catch (error) {
      this.logger.error(`❌ Error saving idea: ${error}`);
      throw error;
    }
  }

  private async gatherContext(): Promise<IdeaGenerationContext> {
    // Gather portfolio data
    const positions = await prisma.position.findMany({
      where: { quantity: { gt: 0 } },
      take: 50,
    });

    const portfolio = {
      positions,
      totalValue: positions.reduce((sum, p) => sum + (p.marketValue || 0), 0),
    };

    // Get latest market data
    const recentPrices = await prisma.marketData.findMany({
      orderBy: { time: "desc" },
      take: 100,
    });

    // Get sentiment signals
    const sentiment = await prisma.sentimentSignal.findMany({
      orderBy: { time: "desc" },
      take: 50,
    });

    return {
      portfolio,
      marketData: recentPrices,
      sentiment,
      riskMetrics: {},
    };
  }

  private async generateIdeas(context: IdeaGenerationContext): Promise<any[]> {
    // Get the prompt template
    const prompt = await this.llmService.getPrompt("user.market-analysis");
    if (!prompt) {
      this.logger.warn("Market analysis prompt not found");
      return [];
    }

    const messages: LLMMessage[] = [
      { role: "system", content: prompt.systemPrompt },
      {
        role: "user",
        content: prompt.userPromptTemplate.replace(
          /{{(\w+)}}/g,
          (_: string, key: string) => JSON.stringify((context as any)[key] || {})
        ),
      },
    ];

    try {
      const model = await this.llmService.getModelForTask("idea_generation");
      if (!model) {
        throw new Error("No model available for idea generation");
      }

      const response = await this.llmService.generate({
        model: model.modelName,
        messages,
        temperature: 0.7,
        maxTokens: 2048,
      });

      // Parse LLM response for ideas
      return this.parseIdeasFromResponse(response.content);
    } catch (error) {
      this.logger.error("Error generating ideas:", error);
      return [];
    }
  }

  private parseIdeasFromResponse(content: string): any[] {
    try {
      // Try to extract JSON from response
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return parsed.ideas || [];
      }
    } catch (error) {
      this.logger.error("Error parsing ideas from LLM response:", error);
    }
    return [];
  }

  async getPendingIdeas(): Promise<any[]> {
    return prisma.investmentIdea.findMany({
      where: {
        status: "PENDING",
        expiresAt: { gte: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async updateIdeaStatus(
    id: string,
    status: string,
    userDecision?: string,
    actualOutcome?: number
  ): Promise<any> {
    return prisma.investmentIdea.update({
      where: { id },
      data: {
        status,
        userDecision,
        actualOutcome,
        executedAt: status === "EXECUTED" ? new Date() : undefined,
      },
    });
  }

  /**
   * Format reasoning into consistent detailed sections (Solution 2: Standardize output)
   * Ensures all responses show the same breakdown structure
   */
  private formatReasoning(
    analysis: any,
    symbol: string,
    baseMarketData: any
  ): string {
    const sections: string[] = [];

    // Extract analysis stages if available
    const stages = analysis?.analysis || analysis;

    // Section 1: Fundamentals
    const fundamentals = stages?.stage1_fundamentals || stages?.stage1_fundamental || analysis?.fundamentals;
    if (fundamentals?.valuation || fundamentals?.assessment) {
      sections.push(`Fundamentals: ${fundamentals.valuation || fundamentals.assessment}`);
    } else if (baseMarketData?.financial?.marketCap) {
      sections.push(`Fundamentals: Market cap of $${this.formatMarketCap(baseMarketData.financial.marketCap)} ${baseMarketData.financial.peRatio ? `(P/E: ${baseMarketData.financial.peRatio.toFixed(1)})` : ''}. ${baseMarketData.financial.revenueGrowth ? `Revenue growth: ${(baseMarketData.financial.revenueGrowth * 100).toFixed(1)}%` : ''}`);
    } else {
      sections.push(`Fundamentals: Market data available but no detailed metrics provided for deep valuation analysis`);
    }

    // Section 2: Fund Flows
    const fundFlows = stages?.stage2_fundamentals?.fundFlows || baseMarketData?.fundFlow;
    if (fundFlows?.netFlow !== undefined) {
      const flow = fundFlows.netFlow > 0 ? 'inflow' : 'outflow';
      const flowAmount = Math.abs(fundFlows.netFlow) > 1000000
        ? `$${(Math.abs(fundFlows.netFlow) / 1000000).toFixed(0)}M`
        : `$${(Math.abs(fundFlows.netFlow) / 1000).toFixed(0)}K`;
      sections.push(`Fund Flows: ${fundFlows.netFlow > 0 ? 'Positive' : 'Strong bearish'} signal with net ${flow} of ${flowAmount} in ${baseMarketData.fundFlow?.period || '24h'}.`);
      if (baseMarketData.fundFlow?.institutionalFlow !== undefined) {
        sections.push(`Both institutional (${baseMarketData.fundFlow.institutionalFlow > 0 ? '+' : ''}$${(baseMarketData.fundFlow.institutionalFlow / 1000000).toFixed(0)}M) and retail (${baseMarketData.fundFlow.retailFlow > 0 ? '+' : ''}$${(baseMarketData.fundFlow.retailFlow / 1000000).toFixed(0)}M) flows are ${baseMarketData.fundFlow.institutionalFlow > 0 ? 'positive' : 'negative'} with ${baseMarketData.fundFlow.institutionalFlow > 0 ? 'bullish' : 'bearish'} sentiment.`);
      }
      if (baseMarketData.fundFlow?.smartMoneyIndex !== undefined) {
        sections.push(`Smart Money Index at ${baseMarketData.fundFlow.smartMoneyIndex} indicates ${baseMarketData.fundFlow.smartMoneyIndex > 50 ? 'strong' : 'weak'} institutional conviction.`);
      }
    }

    // Section 3: Risk
    const risk = stages?.stage1_fundamentals?.riskAssessment || stages?.stage4_risk_management?.portfolioContext || analysis?.risk;
    if (risk?.concentrationRisk || risk?.assessment) {
      sections.push(`Risk: ${risk.concentrationRisk || risk.assessment}`);
    } else if (baseMarketData?.portfolioContext) {
      const concentration = baseMarketData.portfolioContext.concentration;
      if (concentration?.largestPositions?.[0]?.percentage > 50) {
        sections.push(`Risk: High concentration risk in portfolio (CRITICAL) with ${concentration.largestPositions[0].percentage}% in ${concentration.largestPositions[0].symbol}. Adding ${symbol} would ${concentration.largestPositions[0].symbol === symbol ? 'increase' : 'affect'} exposure.`);
      }
    }

    // Section 4: Technical
    const technical = stages?.stage2_technicals || stages?.stage2_technical || baseMarketData?.trend;
    if (technical?.trendAnalysis || technical?.assessment) {
      sections.push(`Technical: ${technical.trendAnalysis || technical.assessment}`);
    } else if (baseMarketData?.trend) {
      const trend1Y = baseMarketData.trend.trend1Y?.trendStrength || 'NEUTRAL';
      const trend1M = baseMarketData.trend.trend1M?.trendStrength || 'NEUTRAL';
      sections.push(`Technical: Both 1Y and 1M trends are ${trend1Y} and ${trend1M} respectively with ${baseMarketData.trend.trend1Y?.trendStrength || 'zero'} strength.`);
    }

    // Section 5: Sentiment
    const sentiment = stages?.stage3_sentiment || analysis?.sentiment;
    if (sentiment?.marketSentiment) {
      sections.push(`Sentiment: ${sentiment.marketSentiment}`);
    } else if (baseMarketData?.fundFlow?.netFlow !== undefined) {
      sections.push(`Sentiment: ${baseMarketData.fundFlow.netFlow < 0 ? 'Bearish' : 'Bullish'} fund flows dominate.`);
      if (baseMarketData.fundFlow?.priceVsFlowDivergence !== undefined) {
        sections.push(`Price vs flow divergence is ${baseMarketData.fundFlow.priceVsFlowDivergence ? 'true' : 'false'}, meaning price action ${baseMarketData.fundFlow.priceVsFlowDivergence ? 'diverges from' : 'aligns with'} ${baseMarketData.fundFlow.netFlow < 0 ? 'negative' : 'positive'} flows.`);
      }
    }

    // Section 6: Portfolio
    const portfolio = stages?.stage3_portfolio_context || stages?.stage4_portfolio_context || analysis?.portfolio;
    if (portfolio?.concentrationRisk || portfolio?.assessment) {
      sections.push(`Portfolio: ${portfolio.concentrationRisk || portfolio.assessment}`);
    } else if (baseMarketData?.portfolioContext) {
      const concentration = baseMarketData.portfolioContext.concentration;
      if (concentration?.largestPositions?.length > 0) {
        const top3 = concentration.largestPositions.slice(0, 3);
        const top3Pct = top3.reduce((sum: number, p: any) => sum + p.percentage, 0);
        sections.push(`Portfolio: ${concentration.largestPositions[0].percentage > 50 ? 'CRITICAL' : concentration.largestPositions[0].percentage > 30 ? 'WARNING' : 'OK'} - Portfolio has ${concentration.largestPositions[0].percentage}% in ${concentration.largestPositions[0].symbol}, ${top3Pct.toFixed(1)}% in top ${top3.length} positions.`);
      }
    }

    // Join sections with newlines
    return sections.join('\n\n') || analysis?.rationale || analysis?.reasoning || 'No detailed analysis available.';
  }

  /**
   * Clean up old and stale ideas to prevent database bloat
   * - Expired ideas (older than expiresAt)
   * - Rejected ideas older than 7 days
   * - Executed ideas older than 30 days
   */
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async cleanupOldIdeas() {
    try {
      const now = new Date();

      // Delete expired PENDING ideas
      const expiredDeleted = await prisma.investmentIdea.deleteMany({
        where: {
          status: "PENDING",
          expiresAt: { lt: now },
        },
      });

      // Delete rejected ideas older than 7 days
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const rejectedDeleted = await prisma.investmentIdea.deleteMany({
        where: {
          status: "REJECTED",
          createdAt: { lt: sevenDaysAgo },
        },
      });

      // Delete executed ideas older than 30 days
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const executedDeleted = await prisma.investmentIdea.deleteMany({
        where: {
          status: "EXECUTED",
          executedAt: { lt: thirtyDaysAgo },
        },
      });

      const totalDeleted =
        expiredDeleted.count + rejectedDeleted.count + executedDeleted.count;

      if (totalDeleted > 0) {
        this.logger.log(
          `🧹 Cleaned up ${totalDeleted} old ideas (expired: ${expiredDeleted.count}, rejected: ${rejectedDeleted.count}, executed: ${executedDeleted.count})`
        );
      }
    } catch (error) {
      this.logger.error("Error cleaning up old ideas:", error);
    }
  }

  /**
   * Clear ALL pending ideas (manual cleanup triggered by user)
   * This is more aggressive than the automatic cleanup
   */
  async clearAllPendingIdeas(): Promise<number> {
    try {
      const result = await prisma.investmentIdea.deleteMany({
        where: {
          status: "PENDING",
        },
      });

      this.logger.log(`🧹 Cleared all ${result.count} pending ideas`);
      return result.count;
    } catch (error) {
      this.logger.error("Error clearing all pending ideas:", error);
      throw error;
    }
  }

  /**
   * Check if an idea already exists for the same symbol and action
   * to prevent duplicate ideas
   */
  private async shouldSkipIdea(
    symbol: string,
    action: string,
    portfolioId: string
  ): Promise<boolean> {
    const recentIdea = await prisma.investmentIdea.findFirst({
      where: {
        symbol,
        action,
        portfolioId,
        status: "PENDING",
        createdAt: {
          gte: new Date(Date.now() - 2 * 60 * 60 * 1000), // Last 2 hours
        },
      },
    });

    return !!recentIdea;
  }
}

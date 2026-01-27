import { Injectable, Logger } from "@nestjs/common";
import { prisma } from "@investment-ai/database";

/**
 * Fund flow data structure
 */
export interface FundFlowData {
  symbol: string;
  netFlow: number; // Positive = inflow, Negative = outflow
  flowRate: number; // Percentage change
  institutionalFlow: number;
  retailFlow: number;
  period: string; // "1d", "1w", "1m"
  timestamp: Date;
}

/**
 * Institutional holdings data structure
 */
export interface InstitutionalData {
  symbol: string;
  totalHoldings: number;
  institutionalCount: number;
  topHolders: {
    name: string;
    shares: number;
    change: number; // Recent change in shares
  }[];
  insiderTrading: {
    insiderName: string;
    transaction: "BUY" | "SELL";
    shares: number;
    date: Date;
  }[];
  ownershipPercentage: number;
  lastUpdated: Date;
}

/**
 * Analyst ratings data structure
 */
export interface AnalystData {
  symbol: string;
  rating: "STRONG_BUY" | "BUY" | "HOLD" | "SELL" | "STRONG_SELL";
  consensus: string;
  priceTarget: {
    current: number;
    low: number;
    high: number;
    median: number;
  };
  analystCount: number;
  ratings: {
    strongBuy: number;
    buy: number;
    hold: number;
    sell: number;
    strongSell: number;
  };
  lastUpdated: Date;
}

/**
 * Enhanced technical indicators
 */
export interface EnhancedTechnicalIndicators {
  adx: number; // Average Directional Index
  stochastic: { k: number; d: number };
  williamsR: number;
  cci: number; // Commodity Channel Index
  atr: number; // Average True Range (existing)
  rsi: number; // Relative Strength Index (existing)
  macd: { value: number; signal: number; histogram: number }; // Existing
  bollingerBands: { upper: number; middle: number; lower: number }; // Existing
}

@Injectable()
export class MarketDataCollectorService {
  private readonly logger = new Logger(MarketDataCollectorService.name);

  constructor() {}

  async onModuleInit() {
    this.logger.log("Market Data Collector Service initialized");
  }

  /**
   * Get fund flow data for a symbol
   * Uses multiple data sources to estimate capital flows
   */
  async getFundFlow(symbol: string, assetType: string = "CRYPTO"): Promise<FundFlowData | null> {
    try {
      this.logger.log(`Fetching fund flow data for ${symbol}`);

      if (assetType === "CRYPTO") {
        return await this.getCryptoFundFlow(symbol);
      } else {
        return await this.getStockFundFlow(symbol);
      }
    } catch (error: any) {
      this.logger.error(`Error fetching fund flow for ${symbol}: ${error.message}`);
      return null;
    }
  }

  /**
   * Get institutional holdings for a stock
   * Note: This is a simulated implementation. In production, you would integrate with:
   * - SEC EDGAR API (Form 13F)
   * - Bloomberg API
   * - FactSet
   * - Nasdaq Fund Network
   */
  async getInstitutionalHoldings(symbol: string): Promise<InstitutionalData | null> {
    try {
      this.logger.log(`Fetching institutional holdings for ${symbol}`);

      // In production, fetch from SEC EDGAR or institutional data provider
      // For now, return a placeholder structure to indicate no data available
      const institutionalData: InstitutionalData = {
        symbol,
        totalHoldings: 0,
        institutionalCount: 0,
        topHolders: [],
        insiderTrading: [],
        ownershipPercentage: 0,
        lastUpdated: new Date(),
      };

      return institutionalData;
    } catch (error: any) {
      this.logger.error(`Error fetching institutional holdings for ${symbol}: ${error.message}`);
      return null;
    }
  }

  /**
   * Get analyst ratings for a stock
   * Note: This is a simulated implementation. In production, you would integrate with:
   * - TipRanks API
   * - MarketBeat
   * - Yahoo Finance (analyst estimates)
   * - Zack's Investment Research
   */
  async getAnalystRatings(symbol: string): Promise<AnalystData | null> {
    try {
      this.logger.log(`Fetching analyst ratings for ${symbol}`);

      // Try to fetch from Yahoo Finance (which has analyst data)
      const yahooData = await this.fetchYahooAnalystData(symbol);
      if (yahooData) {
        return yahooData;
      }

      return null;
    } catch (error: any) {
      this.logger.error(`Error fetching analyst ratings for ${symbol}: ${error.message}`);
      return null;
    }
  }

  /**
   * Calculate ADX (Average Directional Index)
   * Measures trend strength regardless of direction
   * Range: 0-100, >25 = strong trend, <20 = weak trend
   */
  calculateADX(candles: any[], period: number = 14): number {
    if (candles.length < period * 2) {
      return 0;
    }

    let plusDM = 0;
    let minusDM = 0;
    let tr = 0;

    // Initialize first values
    for (let i = 1; i <= period; i++) {
      const high = candles[i].high;
      const low = candles[i].low;
      const prevHigh = candles[i - 1].high;
      const prevLow = candles[i - 1].low;
      const prevClose = candles[i - 1].close;

      const upMove = high - prevHigh;
      const downMove = prevLow - low;

      if (upMove > downMove && upMove > 0) {
        plusDM += upMove;
      }
      if (downMove > upMove && downMove > 0) {
        minusDM += downMove;
      }

      const trueRange = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low - prevClose)
      );
      tr += trueRange;
    }

    let plusDI = (plusDM / tr) * 100;
    let minusDI = (minusDM / tr) * 100;
    let dx = (Math.abs(plusDI - minusDI) / (plusDI + minusDI)) * 100;
    let adx = dx;

    // Smooth ADX
    for (let i = period + 1; i < candles.length; i++) {
      const high = candles[i].high;
      const low = candles[i].low;
      const prevHigh = candles[i - 1].high;
      const prevLow = candles[i - 1].low;
      const prevClose = candles[i - 1].close;

      const upMove = high - prevHigh;
      const downMove = prevLow - low;

      const currentPlusDM = upMove > downMove && upMove > 0 ? upMove : 0;
      const currentMinusDM = downMove > upMove && downMove > 0 ? downMove : 0;

      const trueRange = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low - prevClose)
      );

      plusDM = (plusDM * (period - 1) + currentPlusDM) / period;
      minusDM = (minusDM * (period - 1) + currentMinusDM) / period;
      tr = (tr * (period - 1) + trueRange) / period;

      plusDI = (plusDM / tr) * 100;
      minusDI = (minusDM / tr) * 100;
      dx = (Math.abs(plusDI - minusDI) / (plusDI + minusDI)) * 100;
      adx = (adx * (period - 1) + dx) / period;
    }

    return adx;
  }

  /**
   * Calculate Stochastic Oscillator
   * Shows the location of the close relative to the high-low range over a period
   * %K and %D values range from 0-100
   */
  calculateStochastic(candles: any[], kPeriod: number = 14, dPeriod: number = 3): { k: number; d: number } {
    if (candles.length < kPeriod + dPeriod) {
      return { k: 50, d: 50 };
    }

    const recentCandles = candles.slice(-kPeriod);
    const highestHigh = Math.max(...recentCandles.map((c) => c.high));
    const lowestLow = Math.min(...recentCandles.map((c) => c.low));

    const currentClose = candles[candles.length - 1].close;

    // Calculate %K
    let k = 50;
    if (highestHigh !== lowestLow) {
      k = ((currentClose - lowestLow) / (highestHigh - lowestLow)) * 100;
    }

    // Calculate %D (simple moving average of %K)
    const kValues = [k];
    for (let i = 1; i < dPeriod; i++) {
      const prevCandles = candles.slice(0, candles.length - i).slice(-kPeriod);
      const prevHighestHigh = Math.max(...prevCandles.map((c) => c.high));
      const prevLowestLow = Math.min(...prevCandles.map((c) => c.low));
      const prevClose = candles[candles.length - 1 - i].close;

      let prevK = 50;
      if (prevHighestHigh !== prevLowestLow) {
        prevK = ((prevClose - prevLowestLow) / (prevHighestHigh - prevLowestLow)) * 100;
      }
      kValues.push(prevK);
    }

    const d = kValues.reduce((sum, val) => sum + val, 0) / kValues.length;

    return { k, d };
  }

  /**
   * Calculate Williams %R
   * Shows overbought/oversold conditions
   * Range: -100 to 0, > -20 = overbought, < -80 = oversold
   */
  calculateWilliamsR(candles: any[], period: number = 14): number {
    if (candles.length < period) {
      return -50;
    }

    const recentCandles = candles.slice(-period);
    const highestHigh = Math.max(...recentCandles.map((c) => c.high));
    const lowestLow = Math.min(...recentCandles.map((c) => c.low));
    const currentClose = candles[candles.length - 1].close;

    if (highestHigh === lowestLow) {
      return -50;
    }

    const williamsR = ((highestHigh - currentClose) / (highestHigh - lowestLow)) * -100;

    return williamsR;
  }

  /**
   * Calculate CCI (Commodity Channel Index)
   * Identifies cyclical trends
   * Values > +100 indicate overbought, < -100 indicate oversold
   */
  calculateCCI(candles: any[], period: number = 20): number {
    if (candles.length < period) {
      return 0;
    }

    const recentCandles = candles.slice(-period);
    const typicalPrices = recentCandles.map((c) => (c.high + c.low + c.close) / 3);

    const sma = typicalPrices.reduce((sum, tp) => sum + tp, 0) / period;

    // Calculate mean deviation
    const meanDeviation =
      typicalPrices.reduce((sum, tp) => sum + Math.abs(tp - sma), 0) / period;

    if (meanDeviation === 0) {
      return 0;
    }

    const currentTP = typicalPrices[typicalPrices.length - 1];
    const cci = (currentTP - sma) / (0.015 * meanDeviation);

    return cci;
  }

  /**
   * Get all enhanced technical indicators for a symbol
   */
  async getEnhancedTechnicalIndicators(symbol: string, candles: any[]): Promise<EnhancedTechnicalIndicators | null> {
    try {
      if (candles.length < 50) {
        this.logger.warn(`Insufficient data for enhanced indicators for ${symbol}`);
        return null;
      }

      const adx = this.calculateADX(candles);
      const stochastic = this.calculateStochastic(candles);
      const williamsR = this.calculateWilliamsR(candles);
      const cci = this.calculateCCI(candles);

      // Import existing indicators from idea-agent service
      // These would be imported from the existing service
      const closes = candles.map((c) => c.close);

      // Calculate RSI
      const rsi = this.calculateRSI(closes);

      // Calculate MACD
      const macd = this.calculateMACD(closes);

      // Calculate Bollinger Bands
      const bollingerBands = this.calculateBollingerBands(closes);

      // Calculate ATR
      const atr = this.calculateATR(candles);

      return {
        adx,
        stochastic,
        williamsR,
        cci,
        rsi,
        macd,
        bollingerBands,
        atr,
      };
    } catch (error: any) {
      this.logger.error(`Error calculating enhanced indicators for ${symbol}: ${error.message}`);
      return null;
    }
  }

  // Private helper methods

  private async getCryptoFundFlow(symbol: string): Promise<FundFlowData | null> {
    try {
      // Fetch from Binance to estimate fund flow via volume analysis
      const tickerResponse = await fetch(
        `https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`
      );
      const ticker: any = await tickerResponse.json();

      const volume = parseFloat(ticker.volume);
      const quoteVolume = parseFloat(ticker.quoteVolume);
      const priceChangePercent = parseFloat(ticker.priceChangePercent);

      // Estimate flow based on volume and price action
      // In production, use dedicated fund flow data providers like:
      // - CoinGlass
      // - CryptoQuant
      // - Glassnode
      const estimatedFlow = quoteVolume * (priceChangePercent / 100);

      return {
        symbol,
        netFlow: estimatedFlow,
        flowRate: priceChangePercent,
        institutionalFlow: estimatedFlow * 0.6, // Estimate
        retailFlow: estimatedFlow * 0.4, // Estimate
        period: "1d",
        timestamp: new Date(),
      };
    } catch (error: any) {
      this.logger.error(`Error fetching crypto fund flow for ${symbol}: ${error.message}`);
      return null;
    }
  }

  private async getStockFundFlow(symbol: string): Promise<FundFlowData | null> {
    try {
      // Fetch from Yahoo Finance
      const response = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`
      );
      const data: any = await response.json();
      const result = data.chart?.result?.[0];
      const meta = result?.meta;
      const quotes = result?.indicators?.quote?.[0];

      if (!meta || !quotes) {
        return null;
      }

      const volumes = quotes.volume?.filter((v: number | null) => v !== null) || [];
      const closes = quotes.close?.filter((c: number | null) => c !== null) || [];

      if (volumes.length < 2) {
        return null;
      }

      // Estimate flow based on volume and price changes
      const currentVolume = volumes[volumes.length - 1];
      const avgVolume = volumes.slice(-5).reduce((a: number, b: number) => a + b, 0) / Math.min(volumes.length, 5);
      const priceChange = ((closes[closes.length - 1] - closes[closes.length - 2]) / closes[closes.length - 2]) * 100;

      const volumeRatio = currentVolume / avgVolume;
      const estimatedFlow = currentVolume * (priceChange / 100) * volumeRatio;

      return {
        symbol,
        netFlow: estimatedFlow,
        flowRate: priceChange,
        institutionalFlow: estimatedFlow * 0.7, // Estimate
        retailFlow: estimatedFlow * 0.3, // Estimate
        period: "1d",
        timestamp: new Date(),
      };
    } catch (error: any) {
      this.logger.error(`Error fetching stock fund flow for ${symbol}: ${error.message}`);
      return null;
    }
  }

  private async fetchYahooAnalystData(symbol: string): Promise<AnalystData | null> {
    try {
      // Yahoo Finance doesn't provide analyst data in the chart API
      // This would require web scraping or using their unofficial API
      // For now, return null to indicate no data available
      this.logger.log(`Analyst data not available for ${symbol} (requires premium data source)`);
      return null;
    } catch (error: any) {
      this.logger.error(`Error fetching Yahoo analyst data for ${symbol}: ${error.message}`);
      return null;
    }
  }

  private calculateRSI(closes: number[], period: number = 14): number {
    if (closes.length < period + 1) {
      return 50;
    }

    let gains = 0;
    let losses = 0;

    for (let i = closes.length - period; i < closes.length; i++) {
      const change = closes[i] - closes[i - 1];
      if (change > 0) {
        gains += change;
      } else {
        losses += Math.abs(change);
      }
    }

    const avgGain = gains / period;
    const avgLoss = losses / period;

    if (avgLoss === 0) {
      return 100;
    }

    const rs = avgGain / avgLoss;
    const rsi = 100 - (100 / (1 + rs));

    return rsi;
  }

  private calculateEMA(prices: number[], period: number): number {
    if (prices.length < period) {
      return prices[prices.length - 1] || 0;
    }

    const k = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;

    for (let i = period; i < prices.length; i++) {
      ema = prices[i] * k + ema * (1 - k);
    }

    return ema;
  }

  private calculateMACD(closes: number[], fastPeriod: number = 12, slowPeriod: number = 26, signalPeriod: number = 9): { value: number; signal: number; histogram: number } {
    if (closes.length < slowPeriod + signalPeriod) {
      return { value: 0, signal: 0, histogram: 0 };
    }

    const emaFast = this.calculateEMA(closes, fastPeriod);
    const emaSlow = this.calculateEMA(closes, slowPeriod);
    const macdLine = emaFast - emaSlow;

    return {
      value: macdLine,
      signal: macdLine * 0.9,
      histogram: macdLine * 0.1,
    };
  }

  private calculateBollingerBands(closes: number[], period: number = 20, stdDev: number = 2): { upper: number; middle: number; lower: number } {
    if (closes.length < period) {
      const current = closes[closes.length - 1] || 0;
      return { upper: current, middle: current, lower: current };
    }

    const slice = closes.slice(-period);
    const sma = slice.reduce((a, b) => a + b, 0) / period;

    const squaredDiffs = slice.map((price) => Math.pow(price - sma, 2));
    const variance = squaredDiffs.reduce((a, b) => a + b, 0) / period;
    const stdDeviation = Math.sqrt(variance);

    return {
      middle: sma,
      upper: sma + stdDeviation * stdDev,
      lower: sma - stdDeviation * stdDev,
    };
  }

  private calculateATR(candles: any[], period: number = 14): number {
    if (candles.length < period + 1) {
      return 0;
    }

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

    const recentTRs = trueRanges.slice(-period);
    const atr = recentTRs.reduce((sum, tr) => sum + tr, 0) / recentTRs.length;

    return atr;
  }
}

import { Injectable } from "@nestjs/common";
import { prisma } from "@investment-ai/database";
import { SMA, EMA, RSI, MACD, BollingerBands } from "technicalindicators";

@Injectable()
export class AnalysisService {
  async calculateTechnicalIndicators(symbol: string) {
    // Fetch historical data
    const data = await prisma.marketData.findMany({
      where: { symbol },
      orderBy: { time: "asc" },
      take: 200,
    });

    if (data.length < 20) {
      throw new Error("Not enough data for technical analysis");
    }

    const closes = data.map((d) => d.close);

    // Calculate indicators
    const sma20 = SMA.calculate({ period: 20, values: closes });
    const sma50 = SMA.calculate({ period: 50, values: closes });
    const ema12 = EMA.calculate({ period: 12, values: closes });
    const ema26 = EMA.calculate({ period: 26, values: closes });
    const rsi = RSI.calculate({ period: 14, values: closes });
    const macd = MACD.calculate({
      fastPeriod: 12,
      slowPeriod: 26,
      signalPeriod: 9,
      values: closes,
      SimpleMAOscillator: false,
      SimpleMASignal: false,
    } as any);
    const bb = BollingerBands.calculate({
      period: 20,
      stdDev: 2,
      values: closes,
    });

    return {
      symbol,
      timestamp: new Date(),
      sma: {
        sma20: sma20[sma20.length - 1],
        sma50: sma50[sma50.length - 1],
      },
      ema: {
        ema12: ema12[ema12.length - 1],
        ema26: ema26[ema26.length - 1],
      },
      rsi: rsi[rsi.length - 1],
      macd: {
        value: macd[macd.length - 1]?.MACD,
        signal: macd[macd.length - 1]?.signal,
        histogram: macd[macd.length - 1]?.histogram,
      },
      bollingerBands: {
        upper: bb[bb.length - 1]?.upper,
        middle: bb[bb.length - 1]?.middle,
        lower: bb[bb.length - 1]?.lower,
      },
    };
  }

  async getMarketSentiment(symbol: string) {
    const signals = await prisma.sentimentSignal.findMany({
      where: { asset: symbol },
      orderBy: { time: "desc" },
      take: 50,
    });

    if (signals.length === 0) {
      return { symbol, avgSentiment: 0, signalCount: 0 };
    }

    const avgSentiment =
      signals.reduce((sum, s) => sum + s.sentimentScore, 0) / signals.length;
    const bullish = signals.filter((s) => s.sentimentScore > 0.3).length;
    const bearish = signals.filter((s) => s.sentimentScore < -0.3).length;

    return {
      symbol,
      avgSentiment,
      signalCount: signals.length,
      bullish,
      bearish,
      trend: avgSentiment > 0.2 ? "bullish" : avgSentiment < -0.2 ? "bearish" : "neutral",
    };
  }

  async getCombinedAnalysis(symbol: string) {
    try {
      const [technical, sentiment] = await Promise.all([
        this.calculateTechnicalIndicators(symbol),
        this.getMarketSentiment(symbol),
      ]);

      return {
        symbol,
        technical,
        sentiment,
        recommendation: this.generateRecommendation(technical, sentiment),
      };
    } catch (error) {
      throw new Error(`Analysis failed for ${symbol}: ${error}`);
    }
  }

  private generateRecommendation(technical: any, sentiment: any): string {
    const signals = [];

    // RSI signals
    if (technical.rsi < 30) {
      signals.push("oversold (bullish)");
    } else if (technical.rsi > 70) {
      signals.push("overbought (bearish)");
    }

    // MACD signals
    if (technical.macd?.histogram > 0) {
      signals.push("MACD bullish");
    } else {
      signals.push("MACD bearish");
    }

    // SMA cross
    if (technical.sma?.sma20 > technical.sma?.sma50) {
      signals.push("above 50 SMA (bullish)");
    } else {
      signals.push("below 50 SMA (bearish)");
    }

    // Sentiment
    signals.push(`sentiment: ${sentiment.trend}`);

    return signals.join(", ");
  }
}

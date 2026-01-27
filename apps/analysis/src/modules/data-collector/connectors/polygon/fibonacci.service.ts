/**
 * Fibonacci Analysis Utility
 * Calculates Fibonacci retracement and extension levels for technical analysis
 */

export interface FibonacciLevel {
  level: string; // e.g., "23.6%", "38.2%", etc.
  price: number;
  type: 'retracement' | 'extension';
}

export interface FibonacciAnalysis {
  symbol: string;
  trend: 'UP' | 'DOWN';
  swingHigh: number;
  swingLow: number;
  swingHighDate?: string;
  swingLowDate?: string;
  retracements: FibonacciLevel[];
  extensions: FibonacciLevel[];
  currentPrice: number;
  currentLevel?: string;
  distanceFromCurrent?: number;
  nearestSupport?: number;
  nearestResistance?: number;
}

export class FibonacciCalculator {
  /**
   * Calculate Fibonacci retracement levels
   * Common retracement levels: 23.6%, 38.2%, 50%, 61.8%, 78.6%
   */
  static calculateRetracements(
    high: number,
    low: number,
    levels: number[] = [0.236, 0.382, 0.5, 0.618, 0.786]
  ): FibonacciLevel[] {
    const diff = high - low;
    const retracements: FibonacciLevel[] = [];

    for (const level of levels) {
      const price = high - (diff * level);
      retracements.push({
        level: `${(level * 100).toFixed(1)}%`,
        price: Math.round(price * 100) / 100,
        type: 'retracement',
      });
    }

    return retracements;
  }

  /**
   * Calculate Fibonacci extension levels
   * Common extension levels: 127.2%, 161.8%, 200%, 261.8%
   */
  static calculateExtensions(
    high: number,
    low: number,
    levels: number[] = [1.272, 1.618, 2.0, 2.618]
  ): FibonacciLevel[] {
    const diff = high - low;
    const extensions: FibonacciLevel[] = [];

    for (const level of levels) {
      // For extensions above the high (in uptrend)
      const priceUp = high + (diff * (level - 1));
      // For extensions below the low (in uptrend)
      const priceDown = low - (diff * (level - 1));

      extensions.push({
        level: `${(level * 100).toFixed(1)}%`,
        price: Math.round(priceUp * 100) / 100,
        type: 'extension',
      });

      extensions.push({
        level: `${(level * 100).toFixed(1)}%`,
        price: Math.round(priceDown * 100) / 100,
        type: 'extension',
      });
    }

    return extensions;
  }

  /**
   * Find swing high and low points from price data
   * Improved algorithm to find significant swing points
   */
  static findSwingPoints(
    prices: number[],
    lookback: number = 5
  ): { swingHigh: number; swingLow: number; highIndex: number; lowIndex: number } {
    let swingHigh = -Infinity;
    let swingLow = Infinity;
    let highIndex = 0;
    let lowIndex = 0;

    // Find overall high and low in the dataset
    for (let i = lookback; i < prices.length - lookback; i++) {
      const window = prices.slice(i - lookback, i + lookback + 1);
      const maxInWindow = Math.max(...window);
      const minInWindow = Math.min(...window);

      // Check if this is a swing high (higher than surrounding points)
      if (prices[i] === maxInWindow && prices[i] > swingHigh) {
        swingHigh = prices[i];
        highIndex = i;
      }

      // Check if this is a swing low (lower than surrounding points)
      if (prices[i] === minInWindow && prices[i] < swingLow) {
        swingLow = prices[i];
        lowIndex = i;
      }
    }

    // Fallback: if no swing points found, use first and last points
    if (swingHigh === -Infinity || swingLow === Infinity) {
      swingHigh = Math.max(...prices);
      swingLow = Math.min(...prices);
      highIndex = prices.indexOf(swingHigh);
      lowIndex = prices.indexOf(swingLow);
    }

    return { swingHigh, swingLow, highIndex, lowIndex };
  }

  /**
   * Perform complete Fibonacci analysis
   */
  static analyze(
    symbol: string,
    prices: number[],
    dates?: Date[],
    currentPrice?: number
  ): FibonacciAnalysis {
    if (prices.length < 20) {
      throw new Error('Need at least 20 price points for Fibonacci analysis');
    }

    // Find swing high and low
    const { swingHigh, swingLow, highIndex, lowIndex } = this.findSwingPoints(prices);

    // Determine trend direction
    const trend: 'UP' | 'DOWN' = highIndex > lowIndex ? 'UP' : 'DOWN';

    // Calculate retracements and extensions
    const retracements = this.calculateRetracements(swingHigh, swingLow);
    const extensions = this.calculateExtensions(swingHigh, swingLow);

    // Find current price level
    const price = currentPrice ?? prices[prices.length - 1];
    let currentLevel: string | undefined;
    let distanceFromCurrent: number | undefined;

    // Find which Fibonacci level is closest to current price
    let minDistance = Infinity;
    for (const level of [...retracements, ...extensions]) {
      const distance = Math.abs(level.price - price);
      if (distance < minDistance) {
        minDistance = distance;
        currentLevel = level.level;
      }
    }

    distanceFromCurrent = minDistance;

    // Find nearest support and resistance
    const nearestSupport = retracements
      .filter((r) => r.price <= price)
      .sort((a, b) => b.price - a.price)[0]?.price;

    const nearestResistance = retracements
      .filter((r) => r.price >= price)
      .sort((a, b) => a.price - b.price)[0]?.price;

    return {
      symbol,
      trend,
      swingHigh,
      swingLow,
      swingHighDate: dates?.[highIndex]?.toISOString(),
      swingLowDate: dates?.[lowIndex]?.toISOString(),
      retracements,
      extensions: extensions.slice(0, 4), // Limit extensions
      currentPrice: price,
      currentLevel,
      distanceFromCurrent,
      nearestSupport,
      nearestResistance,
    };
  }

  /**
   * Format Fibonacci analysis for display
   */
  static formatAnalysis(analysis: FibonacciAnalysis): string {
    const lines: string[] = [];

    lines.push(`\n=== Fibonacci Analysis for ${analysis.symbol} ===`);
    lines.push(`Trend: ${analysis.trend}`);
    lines.push(`Swing High: $${analysis.swingHigh.toFixed(2)}`);
    lines.push(`Swing Low: $${analysis.swingLow.toFixed(2)}`);
    lines.push(`Current Price: $${analysis.currentPrice.toFixed(2)}`);
    lines.push(`\n--- Retracement Levels ---`);

    for (const level of analysis.retracements) {
      const indicator = Math.abs(level.price - analysis.currentPrice) < 1 ? ' ⬅ Current' : '';
      lines.push(`  ${level.level}: $${level.price.toFixed(2)}${indicator}`);
    }

    lines.push(`\n--- Key Levels ---`);
    lines.push(`  Nearest Support: $${analysis.nearestSupport?.toFixed(2) ?? 'N/A'}`);
    lines.push(`  Nearest Resistance: $${analysis.nearestResistance?.toFixed(2) ?? 'N/A'}`);
    lines.push(`  Current Position: ${analysis.currentLevel ?? 'Unknown'}`);

    return lines.join('\n');
  }
}

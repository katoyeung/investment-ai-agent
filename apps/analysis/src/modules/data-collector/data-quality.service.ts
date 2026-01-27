import { Injectable, Logger } from '@nestjs/common';
import { FinancialData } from '@investment-ai/shared';

/**
 * Quality score (0-100)
 */
export interface QualityScore {
  freshness: number;      // 0-100
  completeness: number;   // 0-100
  accuracy?: number;      // 0-100 (optional)
  overall: number;        // 0-100 (weighted average)
}

/**
 * Quality report for data validation
 */
export interface QualityReport {
  source: string;
  symbol: string;
  dataType: string;
  score: QualityScore;
  missingFields: string[];
  stalenessMs: number;
  anomalies: string[];
  timestamp: Date;
}

/**
 * Freshness thresholds (in milliseconds)
 */
const FRESHNESS_THRESHOLDS = {
  EXCELLENT: 5 * 60 * 1000,     // 5 minutes
  GOOD: 15 * 60 * 1000,          // 15 minutes
  ACCEPTABLE: 60 * 60 * 1000,    // 1 hour
  STALE: 2 * 60 * 60 * 1000,     // 2 hours
};

/**
 * DataQualityService
 *
 * Validates data quality with:
 * - Freshness scoring (based on data age)
 * - Completeness scoring (based on required fields)
 * - Anomaly detection (impossible values)
 * - Automatic quality logging to database
 */
@Injectable()
export class DataQualityService {
  private readonly logger = new Logger(DataQualityService.name);

  /**
   * Validate financial data quality
   */
  async validateFinancialData(
    source: string,
    data: FinancialData,
    fetchedAt: Date
  ): Promise<QualityReport> {
    const now = new Date();
    const stalenessMs = now.getTime() - fetchedAt.getTime();

    // Check freshness
    const freshnessScore = this.calculateFreshnessScore(stalenessMs);

    // Check completeness (required fields)
    const requiredFields = ['symbol', 'timestamp'];
    const importantFields = ['peRatio', 'eps', 'revenue', 'marketCap'];
    const missingFields = this.checkMissingFields(data, [...requiredFields, ...importantFields]);
    const completenessScore = this.calculateCompletenessScore(data, importantFields);

    // Detect anomalies
    const anomalies = this.detectAnomalies(data);

    const score: QualityScore = {
      freshness: freshnessScore,
      completeness: completenessScore,
      accuracy: undefined, // Would need reference data
      overall: this.calculateOverallScore({
        freshness: freshnessScore,
        completeness: completenessScore,
      }),
    };

    // Log to database
    await this.saveQualityMetrics(
      source,
      data.symbol || 'UNKNOWN',
      'financial',
      score,
      missingFields,
      stalenessMs,
      anomalies
    );

    return {
      source,
      symbol: data.symbol || 'UNKNOWN',
      dataType: 'financial',
      score,
      missingFields,
      stalenessMs,
      anomalies,
      timestamp: now,
    };
  }

  /**
   * Calculate freshness score based on data age
   */
  private calculateFreshnessScore(stalenessMs: number): number {
    if (stalenessMs < FRESHNESS_THRESHOLDS.EXCELLENT) return 100;
    if (stalenessMs < FRESHNESS_THRESHOLDS.GOOD) return 80;
    if (stalenessMs < FRESHNESS_THRESHOLDS.ACCEPTABLE) return 60;
    if (stalenessMs < FRESHNESS_THRESHOLDS.STALE) return 40;
    return 20;
  }

  /**
   * Check which required fields are missing
   */
  private checkMissingFields(data: any, fields: string[]): string[] {
    const missing: string[] = [];

    for (const field of fields) {
      if (data[field] === undefined || data[field] === null) {
        missing.push(field);
      }
    }

    return missing;
  }

  /**
   * Calculate completeness score (percentage of important fields present)
   */
  private calculateCompletenessScore(data: any, importantFields: string[]): number {
    if (!data) return 0;

    const presentFields = importantFields.filter(
      (f) => data[f] !== undefined && data[f] !== null
    );

    return Math.round((presentFields.length / importantFields.length) * 100);
  }

  /**
   * Detect anomalies in financial data
   */
  private detectAnomalies(data: FinancialData): string[] {
    const anomalies: string[] = [];

    // Detect impossible values
    if (data.peRatio !== undefined) {
      if (data.peRatio < -1000) {
        anomalies.push('P/E ratio seems too negative');
      } else if (data.peRatio > 10000) {
        anomalies.push('P/E ratio seems too high');
      }
    }

    if (data.marketCap !== undefined) {
      if (data.marketCap < 0) {
        anomalies.push('Negative market cap');
      }
    }

    if (data.profitMargin !== undefined) {
      if (data.profitMargin < -100 || data.profitMargin > 100) {
        anomalies.push('Profit margin outside normal range (-100% to 100%)');
      }
    }

    if (data.revenueGrowth !== undefined) {
      if (data.revenueGrowth < -100 || data.revenueGrowth > 1000) {
        anomalies.push('Revenue growth seems extreme');
      }
    }

    if (data.dividendYield !== undefined) {
      if (data.dividendYield < 0 || data.dividendYield > 1) {
        anomalies.push('Dividend yield outside normal range (0% to 100%)');
      }
    }

    return anomalies;
  }

  /**
   * Calculate overall quality score (weighted average)
   */
  private calculateOverallScore(scores: {
    freshness?: number;
    completeness?: number;
    accuracy?: number;
  }): number {
    const weights = {
      freshness: 0.4,
      completeness: 0.6,
      accuracy: 0.0, // Not available yet
    };

    let total = 0;
    let weightSum = 0;

    if (scores.freshness !== undefined) {
      total += scores.freshness * weights.freshness;
      weightSum += weights.freshness;
    }

    if (scores.completeness !== undefined) {
      total += scores.completeness * weights.completeness;
      weightSum += weights.completeness;
    }

    if (scores.accuracy !== undefined) {
      total += scores.accuracy * weights.accuracy;
      weightSum += weights.accuracy;
    }

    return weightSum > 0 ? Math.round(total / weightSum) : 0;
  }

  /**
   * Save quality metrics to database
   */
  private async saveQualityMetrics(
    source: string,
    symbol: string,
    dataType: string,
    score: QualityScore,
    missingFields: string[],
    stalenessMs: number,
    anomalies: string[]
  ): Promise<void> {
    try {
      const { PrismaClient } = require('@investment-ai/database');
      const prisma = new PrismaClient({
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        }
      });

      await prisma.dataQualityMetrics.create({
        data: {
          id: `quality-${Date.now()}-${Math.random()}`,
          source,
          symbol,
          freshnessScore: score.freshness,
          completenessScore: score.completeness,
          accuracyScore: score.accuracy,
          stalenessMs,
          missingFields,
          anomalyDetected: anomalies.length > 0,
          anomalyDetails: anomalies.length > 0 ? { anomalies } : null,
          timestamp: new Date(),
        },
      });

      await prisma.$disconnect();
    } catch (error) {
      this.logger.error('Failed to save quality metrics:', error);
    }
  }

  /**
   * Get quality report for a symbol
   */
  async getQualityReport(symbol: string, hours = 24): Promise<any[]> {
    try {
      const { PrismaClient } = require('@investment-ai/database');
      const prisma = new PrismaClient({
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        }
      });

      const since = new Date(Date.now() - hours * 60 * 60 * 1000);

      const metrics = await prisma.dataQualityMetrics.findMany({
        where: {
          symbol,
          timestamp: { gte: since },
        },
        orderBy: { timestamp: 'desc' },
      });

      await prisma.$disconnect();

      return metrics;
    } catch (error) {
      this.logger.error('Failed to get quality report:', error);
      return [];
    }
  }

  /**
   * Get quality summary for a source
   */
  async getQualitySummary(source: string, hours = 24): Promise<{
    avgFreshness: number;
    avgCompleteness: number;
    totalRecords: number;
    anomaliesDetected: number;
  }> {
    try {
      const { PrismaClient } = require('@investment-ai/database');
      const prisma = new PrismaClient({
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        }
      });

      const since = new Date(Date.now() - hours * 60 * 60 * 1000);

      const metrics = await prisma.dataQualityMetrics.findMany({
        where: {
          source,
          timestamp: { gte: since },
        },
      });

      await prisma.$disconnect();

      if (metrics.length === 0) {
        return {
          avgFreshness: 0,
          avgCompleteness: 0,
          totalRecords: 0,
          anomaliesDetected: 0,
        };
      }

      const avgFreshness =
        metrics.reduce((sum: number, m: any) => sum + m.freshnessScore, 0) / metrics.length;
      const avgCompleteness =
        metrics.reduce((sum: number, m: any) => sum + m.completenessScore, 0) / metrics.length;
      const anomaliesDetected = metrics.filter((m: any) => m.anomalyDetected).length;

      return {
        avgFreshness: Math.round(avgFreshness),
        avgCompleteness: Math.round(avgCompleteness),
        totalRecords: metrics.length,
        anomaliesDetected,
      };
    } catch (error) {
      this.logger.error('Failed to get quality summary:', error);
      return {
        avgFreshness: 0,
        avgCompleteness: 0,
        totalRecords: 0,
        anomaliesDetected: 0,
      };
    }
  }
}

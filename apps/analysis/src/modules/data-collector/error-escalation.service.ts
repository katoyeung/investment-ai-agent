import { Injectable, Logger } from '@nestjs/common';

/**
 * Failure report for error escalation
 */
export interface FailureReport {
  source: string;
  symbol?: string;
  operation: string;
  error: string;
  timestamp: Date;
  context?: Record<string, any>;
  correlationId?: string; // For tracking requests across services
}

/**
 * ErrorEscalationService
 *
 * Tracks consecutive failures and escalates to alerts when thresholds are exceeded:
 * - WARNING after 3 consecutive failures
 * - CRITICAL after 5 consecutive failures
 * - Clears on successful request
 */
@Injectable()
export class ErrorEscalationService {
  private readonly logger = new Logger(ErrorEscalationService.name);

  // Track consecutive failures
  private readonly failureCounts = new Map<string, number>();
  private readonly lastFailureTime = new Map<string, Date>();

  // Escalation thresholds
  private readonly WARNING_THRESHOLD = 3;
  private readonly CRITICAL_THRESHOLD = 5;

  /**
   * Report a failure for tracking
   */
  async reportFailure(report: FailureReport): Promise<void> {
    const key = this.buildKey(report.source, report.symbol, report.operation);

    // Track failure count
    const count = (this.failureCounts.get(key) || 0) + 1;
    this.failureCounts.set(key, count);
    this.lastFailureTime.set(key, report.timestamp);

    // Log to database
    await this.logFailure(report);

    // Check if escalation needed
    if (count >= this.CRITICAL_THRESHOLD) {
      await this.escalateCritical(report, count);
    } else if (count >= this.WARNING_THRESHOLD) {
      await this.escalateWarning(report, count);
    } else {
      this.logger.debug(
        `Failure ${count}/${this.WARNING_THRESHOLD} for ${report.source}` +
        `${report.symbol ? ':' + report.symbol : ''}`
      );
    }
  }

  /**
   * Report a successful request (clears failure count)
   */
  async reportSuccess(source: string, symbol?: string, operation?: string): Promise<void> {
    const key = this.buildKey(source, symbol, operation);

    const previousCount = this.failureCounts.get(key) || 0;

    if (previousCount > 0) {
      this.logger.log(
        `Service recovered for ${source}` +
        `${symbol ? ':' + symbol : ''}` +
        `${operation ? ` (${operation})` : ''} ` +
        `after ${previousCount} failures`
      );
    }

    this.failureCounts.delete(key);
    this.lastFailureTime.delete(key);
  }

  /**
   * Build a unique key for tracking
   */
  private buildKey(source: string, symbol?: string, operation?: string): string {
    const parts = [source, symbol || 'global', operation || 'all'];
    return parts.join(':');
  }

  /**
   * Log failure to database
   */
  private async logFailure(report: FailureReport): Promise<void> {
    try {
      const { PrismaClient } = require('@investment-ai/database');
      const prisma = new PrismaClient({
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        }
      });

      // Log as API call failure (for consistency)
      await prisma.apiCallLog.create({
        data: {
          id: `failure-${Date.now()}-${Math.random()}`,
          requestId: `failure-${Date.now()}`,
          source: report.source,
          method: report.operation,
          symbol: report.symbol,
          success: false,
          errorMessage: report.error,
          timestamp: report.timestamp,
          retryAttempt: 0,
          metadata: report.context,
        },
      });

      await prisma.$disconnect();
    } catch (error) {
      this.logger.error('Failed to log failure:', error);
    }
  }

  /**
   * Escalate to CRITICAL alert
   */
  private async escalateCritical(report: FailureReport, count: number): Promise<void> {
    const message =
      `CRITICAL: ${report.source} has failed ${count} times` +
      `${report.symbol ? ` for ${report.symbol}` : ''}. ` +
      `Operation: ${report.operation}. ` +
      `Error: ${report.error}`;

    this.logger.error(message);

    // Create alert in database
    await this.createAlert({
      ruleId: 'escalation-critical',
      source: report.source,
      metricType: 'consecutive_failures',
      severity: 'CRITICAL',
      message,
      data: {
        failureCount: count,
        operation: report.operation,
        symbol: report.symbol,
        error: report.error,
        ...report.context,
      },
    });

    // TODO: Send webhook/email notification
  }

  /**
   * Escalate to WARNING alert
   */
  private async escalateWarning(report: FailureReport, count: number): Promise<void> {
    const message =
      `WARNING: ${report.source} has failed ${count} times` +
      `${report.symbol ? ` for ${report.symbol}` : ''}. ` +
      `Operation: ${report.operation}. ` +
      `Error: ${report.error}`;

    this.logger.warn(message);

    // Create alert in database
    await this.createAlert({
      ruleId: 'escalation-warning',
      source: report.source,
      metricType: 'consecutive_failures',
      severity: 'WARNING',
      message,
      data: {
        failureCount: count,
        operation: report.operation,
        symbol: report.symbol,
        error: report.error,
        ...report.context,
      },
    });
  }

  /**
   * Create alert in database
   */
  private async createAlert(alert: {
    ruleId: string;
    source: string;
    metricType: string;
    severity: string;
    message: string;
    data?: any;
  }): Promise<void> {
    try {
      const { PrismaClient } = require('@investment-ai/database');
      const prisma = new PrismaClient({
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        }
      });

      await prisma.alertHistory.create({
        data: {
          ruleId: alert.ruleId,
          source: alert.source,
          metricType: alert.metricType,
          severity: alert.severity,
          message: alert.message,
          data: alert.data,
          createdAt: new Date(),
        },
      });

      await prisma.$disconnect();
    } catch (error) {
      this.logger.error('Failed to create alert:', error);
    }
  }

  /**
   * Get failure statistics for all sources
   */
  getFailureStats(): Record<string, { count: number; lastFailure: Date | null }> {
    const stats: Record<string, any> = {};

    for (const [key, count] of this.failureCounts.entries()) {
      const [source, symbol, operation] = key.split(':');

      const displayKey = symbol !== 'global'
        ? `${source}:${symbol}`
        : source;

      stats[displayKey] = {
        count,
        lastFailure: this.lastFailureTime.get(key) || null,
        operation: operation !== 'all' ? operation : undefined,
      };
    }

    return stats;
  }

  /**
   * Get failures for a specific source
   */
  getFailuresForSource(source: string): { count: number; lastFailure: Date | null } {
    let totalCount = 0;
    let mostRecent: Date | null = null;

    for (const [key, count] of this.failureCounts.entries()) {
      if (key.startsWith(`${source}:`)) {
        totalCount += count;
        const lastTime = this.lastFailureTime.get(key);
        if (lastTime && (!mostRecent || lastTime > mostRecent)) {
          mostRecent = lastTime;
        }
      }
    }

    return { count: totalCount, lastFailure: mostRecent };
  }

  /**
   * Manually clear failures for a source
   */
  clearFailures(source: string, symbol?: string): void {
    const prefix = symbol ? `${source}:${symbol}` : `${source}:`;

    for (const key of this.failureCounts.keys()) {
      if (key.startsWith(prefix)) {
        this.failureCounts.delete(key);
        this.lastFailureTime.delete(key);
      }
    }

    this.logger.log(`Cleared failures for ${source}${symbol ? ':' + symbol : ''}`);
  }
}

/**
 * MonitoringService
 *
 * Provides comprehensive health monitoring for all market data sources.
 * Runs health checks every 30 seconds and triggers alerts on status changes.
 */

import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

// Health status levels
export type HealthStatus = 'HEALTHY' | 'DEGRADED' | 'DOWN';

// Health status for a single source
export interface SourceHealthStatus {
  source: string;
  status: HealthStatus;
  successRate: number;
  averageLatency: number;
  isRateLimited: boolean;
  lastCheckAt: Date;
  lastSuccessAt?: Date;
  lastFailureAt?: Date;
  consecutiveFailures: number;
}

// Monitoring dashboard summary
export interface MonitoringDashboard {
  timestamp: Date;
  sources: SourceHealthStatus[];
  summary: {
    totalSources: number;
    healthy: number;
    degraded: number;
    down: number;
    activeAlerts: number;
  };
}

// Alert for notification
export interface Alert {
  id: string;
  ruleId: string;
  source: string;
  metricType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  message: string;
  createdAt: Date;
  resolvedAt?: Date;
  data?: any;
}

@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);

  // In-memory cache of health statuses (updated every 30 seconds)
  private healthStatuses = new Map<string, SourceHealthStatus>();

  // Alert deduplication (track recent alerts to avoid spam)
  private recentAlerts = new Map<string, Date>();
  private readonly ALERT_DEDUPLICATION_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

  // Track when monitoring started
  private readonly monitoringStartedAt = new Date();

  constructor() {
    this.logger.log('MonitoringService initialized');
  }

  /**
   * Health check scheduler - runs every 30 seconds
   */
  @Cron('*/30 * * * * *', {
    timeZone: 'UTC',
  })
  async healthCheck(): Promise<void> {
    this.logger.debug('Running health check...');

    try {
      const { PrismaClient } = require('@investment-ai/database');
      const prisma = new PrismaClient({
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        }
      });

      // Get all source statuses from database
      const sourceStatuses = await prisma.marketDataSourceStatus.findMany({
        where: {
          updatedAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000) // Last 24 hours
          }
        }
      });

      // Calculate health status for each source
      for (const sourceStatus of sourceStatuses) {
        const health = await this.calculateHealthStatus(sourceStatus.source);
        this.healthStatuses.set(sourceStatus.source, health);

        // Check for status changes and trigger alerts
        await this.checkForStatusChanges(sourceStatus.source, health);

        // Check for rate limit alerts
        if (health.isRateLimited) {
          await this.triggerRateLimitAlert(sourceStatus.source, health);
        }

        // Check for high latency alerts
        if (health.averageLatency > 5000) { // 5 seconds
          await this.triggerLatencyAlert(sourceStatus.source, health);
        }
      }

      await prisma.$disconnect();

      this.logger.debug(`Health check completed: ${this.healthStatuses.size} sources monitored`);
    } catch (error: any) {
      this.logger.error(`Health check failed: ${error.message}`);
    }
  }

  /**
   * Calculate health status for a source
   * HEALTHY: success rate >= 90%, latency < 5s, not rate limited
   * DEGRADED: success rate >= 50%, not rate limited
   * DOWN: success rate < 50% or rate limited
   */
  private async calculateHealthStatus(source: string): Promise<SourceHealthStatus> {
    const { PrismaClient } = require('@investment-ai/database');
    const prisma = new PrismaClient({
      datasources: {
        db: {
          url: process.env.DATABASE_URL
        }
      }
    });

    // Get API call logs from the last 5 minutes for real-time status
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    const recentLogs = await prisma.apiCallLog.findMany({
      where: {
        source,
        timestamp: {
          gte: fiveMinutesAgo
        }
      },
      orderBy: {
        timestamp: 'desc'
      },
      take: 100
    });

    await prisma.$disconnect();

    // Calculate metrics
    const totalCalls = recentLogs.length;
    const successfulCalls = recentLogs.filter((log: any) => log.success).length;
    const successRate = totalCalls > 0 ? (successfulCalls / totalCalls) * 100 : 0;

    // Calculate average latency (only for successful calls)
    const successfulWithLatency = recentLogs.filter((log: any) => log.success && log.latencyMs != null);
    const averageLatency = successfulWithLatency.length > 0
      ? successfulWithLatency.reduce((sum: number, log: any) => sum + (log.latencyMs || 0), 0) / successfulWithLatency.length
      : 0;

    // Find most recent success/failure
    const lastSuccess = recentLogs.find((log: any) => log.success);
    const lastFailure = recentLogs.find((log: any) => !log.success);

    // Get source status for rate limit info
    const sourceStatus = await prisma.marketDataSourceStatus.findUnique({
      where: { source }
    });

    // Calculate consecutive failures
    let consecutiveFailures = 0;
    for (const log of recentLogs) {
      if (!log.success) {
        consecutiveFailures++;
      } else {
        break;
      }
    }

    // Determine health status
    let status: HealthStatus;
    if (sourceStatus?.isRateLimited || successRate < 50) {
      status = 'DOWN';
    } else if (successRate < 90 || averageLatency > 2000) {
      status = 'DEGRADED';
    } else {
      status = 'HEALTHY';
    }

    return {
      source,
      status,
      successRate,
      averageLatency,
      isRateLimited: sourceStatus?.isRateLimited || false,
      lastCheckAt: new Date(),
      lastSuccessAt: lastSuccess?.timestamp,
      lastFailureAt: lastFailure?.timestamp,
      consecutiveFailures
    };
  }

  /**
   * Check for status changes and trigger alerts
   */
  private async checkForStatusChanges(source: string, newHealth: SourceHealthStatus): Promise<void> {
    const previousHealth = this.healthStatuses.get(source);

    if (!previousHealth) {
      // First health check, no previous status to compare
      return;
    }

    // Status changed from HEALTHY/DEGRADED to DOWN
    if (previousHealth.status !== 'DOWN' && newHealth.status === 'DOWN') {
      await this.createAlert({
        ruleId: 'source-down',
        source,
        metricType: 'health_status',
        severity: 'CRITICAL',
        message: `Source ${source} is DOWN (success rate: ${newHealth.successRate.toFixed(1)}%, rate limited: ${newHealth.isRateLimited})`,
        data: {
          previousStatus: previousHealth.status,
          newStatus: newHealth.status,
          successRate: newHealth.successRate,
          averageLatency: newHealth.averageLatency,
          consecutiveFailures: newHealth.consecutiveFailures
        }
      });
    }

    // Status changed from HEALTHY to DEGRADED
    if (previousHealth.status === 'HEALTHY' && newHealth.status === 'DEGRADED') {
      await this.createAlert({
        ruleId: 'source-degraded',
        source,
        metricType: 'health_status',
        severity: 'WARNING',
        message: `Source ${source} is DEGRADED (success rate: ${newHealth.successRate.toFixed(1)}%, latency: ${newHealth.averageLatency.toFixed(0)}ms)`,
        data: {
          previousStatus: previousHealth.status,
          newStatus: newHealth.status,
          successRate: newHealth.successRate,
          averageLatency: newHealth.averageLatency
        }
      });
    }

    // Status recovered from DOWN/DEGRADED to HEALTHY
    if ((previousHealth.status === 'DOWN' || previousHealth.status === 'DEGRADED') && newHealth.status === 'HEALTHY') {
      await this.createAlert({
        ruleId: 'source-recovered',
        source,
        metricType: 'health_status',
        severity: 'INFO',
        message: `Source ${source} has recovered to HEALTHY (success rate: ${newHealth.successRate.toFixed(1)}%, latency: ${newHealth.averageLatency.toFixed(0)}ms)`,
        data: {
          previousStatus: previousHealth.status,
          newStatus: newHealth.status,
          successRate: newHealth.successRate,
          averageLatency: newHealth.averageLatency
        }
      });
    }
  }

  /**
   * Trigger rate limit alert
   */
  private async triggerRateLimitAlert(source: string, health: SourceHealthStatus): Promise<void> {
    const alertKey = `rate-limit-${source}`;

    // Check if we recently sent this alert
    if (this.recentAlerts.has(alertKey)) {
      const lastAlertTime = this.recentAlerts.get(alertKey)!;
      if (Date.now() - lastAlertTime.getTime() < this.ALERT_DEDUPLICATION_WINDOW_MS) {
        return; // Skip duplicate alert
      }
    }

    await this.createAlert({
      ruleId: 'rate-limit-exceeded',
      source,
      metricType: 'rate_limit',
      severity: 'WARNING',
      message: `Source ${source} is rate limited`,
      data: {
        successRate: health.successRate,
        averageLatency: health.averageLatency
      }
    });

    this.recentAlerts.set(alertKey, new Date());
  }

  /**
   * Trigger high latency alert
   */
  private async triggerLatencyAlert(source: string, health: SourceHealthStatus): Promise<void> {
    const alertKey = `high-latency-${source}`;

    // Check if we recently sent this alert
    if (this.recentAlerts.has(alertKey)) {
      const lastAlertTime = this.recentAlerts.get(alertKey)!;
      if (Date.now() - lastAlertTime.getTime() < this.ALERT_DEDUPLICATION_WINDOW_MS) {
        return; // Skip duplicate alert
      }
    }

    await this.createAlert({
      ruleId: 'high-latency',
      source,
      metricType: 'latency',
      severity: 'WARNING',
      message: `Source ${source} has high latency: ${health.averageLatency.toFixed(0)}ms`,
      data: {
        averageLatency: health.averageLatency,
        successRate: health.successRate
      }
    });

    this.recentAlerts.set(alertKey, new Date());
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

      this.logger.warn(`[ALERT] ${alert.severity}: ${alert.message}`);
    } catch (error: any) {
      this.logger.error(`Failed to create alert: ${error.message}`);
    }
  }

  /**
   * Get monitoring dashboard with all source health statuses
   */
  async getMonitoringDashboard(): Promise<MonitoringDashboard> {
    const sources = Array.from(this.healthStatuses.values());

    const summary = {
      totalSources: sources.length,
      healthy: sources.filter(s => s.status === 'HEALTHY').length,
      degraded: sources.filter(s => s.status === 'DEGRADED').length,
      down: sources.filter(s => s.status === 'DOWN').length,
      activeAlerts: await this.getActiveAlertsCount()
    };

    return {
      timestamp: new Date(),
      sources,
      summary
    };
  }

  /**
   * Get health status for a specific source
   */
  async getSourceHealth(source: string): Promise<SourceHealthStatus | null> {
    return this.healthStatuses.get(source) || null;
  }

  /**
   * Get active alerts count
   */
  private async getActiveAlertsCount(): Promise<number> {
    try {
      const { PrismaClient } = require('@investment-ai/database');
      const prisma = new PrismaClient({
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        }
      });

      const count = await prisma.alertHistory.count({
        where: {
          resolvedAt: null,
          createdAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000) // Last 24 hours
          }
        }
      });

      await prisma.$disconnect();

      return count;
    } catch (error: any) {
      this.logger.error(`Failed to get active alerts count: ${error.message}`);
      return 0;
    }
  }

  /**
   * Manually trigger a health check (for testing or on-demand)
   */
  async triggerHealthCheck(): Promise<void> {
    await this.healthCheck();
  }

  /**
   * Get monitoring statistics
   */
  getMonitoringStats(): {
    uptime: number;
    sourcesMonitored: number;
    lastHealthCheck: Date | null;
  } {
    return {
      uptime: Date.now() - this.monitoringStartedAt.getTime(),
      sourcesMonitored: this.healthStatuses.size,
      lastHealthCheck: this.healthStatuses.size > 0
        ? Array.from(this.healthStatuses.values()).sort((a, b) => b.lastCheckAt.getTime() - a.lastCheckAt.getTime())[0]?.lastCheckAt || null
        : null
    };
  }
}

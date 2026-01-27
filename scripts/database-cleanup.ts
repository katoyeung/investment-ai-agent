/**
 * Database Cleanup Utility
 *
 * Cleans up old data from database tables to prevent unbounded growth
 * Run periodically (e.g., weekly or monthly)
 *
 * Usage:
 *   npx ts-node database-cleanup.ts [--dry-run] [--days=30]
 */

import { PrismaClient } from '@investment-ai/database';

const prisma = new PrismaClient();

// Configuration
const DEFAULT_RETENTION_DAYS = 30;
const BATCH_SIZE = 1000;

interface CleanupOptions {
  dryRun: boolean;
  retentionDays: number;
}

async function cleanupApiCallLogs(options: CleanupOptions) {
  console.log('==========================================');
  console.log('Cleaning up API call logs...');
  console.log('==========================================');

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - options.retentionDays);

  // Count records to delete
  const count = await prisma.apiCallLog.count({
    where: {
      timestamp: {
        lt: cutoffDate,
      },
    },
  });

  console.log(`  Found ${count} records older than ${options.retentionDays} days`);

  if (count === 0) {
    console.log('  Nothing to clean up');
    return 0;
  }

  if (options.dryRun) {
    console.log(`  [DRY RUN] Would delete ${count} records`);
    return count;
  }

  // Delete in batches
  let deleted = 0;
  while (deleted < count) {
    const result = await prisma.apiCallLog.deleteMany({
      where: {
        timestamp: {
          lt: cutoffDate,
        },
      },
      take: BATCH_SIZE,
    });

    deleted += result.count;
    console.log(`  Deleted ${deleted}/${count} records...`);
  }

  console.log(`  ✓ Deleted ${deleted} records`);
  return deleted;
}

async function cleanupAlertHistory(options: CleanupOptions) {
  console.log('==========================================');
  console.log('Cleaning up alert history...');
  console.log('==========================================');

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - options.retentionDays);

  // Only delete resolved alerts older than retention period
  const where = {
    resolvedAt: {
      lt: cutoffDate,
      },
    } as const;

  // Count records to delete
  const count = await prisma.alertHistory.count({ where });

  console.log(`  Found ${count} resolved alerts older than ${options.retentionDays} days`);

  if (count === 0) {
    console.log('  Nothing to clean up');
    return 0;
  }

  if (options.dryRun) {
    console.log(`  [DRY RUN] Would delete ${count} records`);
    return count;
  }

  // Delete in batches
  let deleted = 0;
  while (deleted < count) {
    const result = await prisma.alertHistory.deleteMany({
      where,
      take: BATCH_SIZE,
    });

    deleted += result.count;
    console.log(`  Deleted ${deleted}/${count} records...`);
  }

  console.log(`  ✓ Deleted ${deleted} records`);
  return deleted;
}

async function cleanupDataQualityMetrics(options: CleanupOptions) {
  console.log('==========================================');
  console.log('Cleaning up data quality metrics...');
  console.log('==========================================');

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - options.retentionDays);

  const where = {
    timestamp: {
      lt: cutoffDate,
    },
  } as const;

  // Count records to delete
  const count = await prisma.dataQualityMetrics.count({ where });

  console.log(`  Found ${count} records older than ${options.retentionDays} days`);

  if (count === 0) {
    console.log('  Nothing to clean up');
    return 0;
  }

  if (options.dryRun) {
    console.log(`  [DRY RUN] Would delete ${count} records`);
    return count;
  }

  // Delete in batches
  let deleted = 0;
  while (deleted < count) {
    const result = await prisma.dataQualityMetrics.deleteMany({
      where,
      take: BATCH_SIZE,
    });

    deleted += result.count;
    console.log(`  Deleted ${deleted}/${count} records...`);
  }

  console.log(`  ✓ Deleted ${deleted} records`);
  return deleted;
}

async function getDatabaseStats() {
  console.log('==========================================');
  console.log('Database Statistics');
  console.log('==========================================');

  const [apiLogs, alerts, qualityMetrics, sources] = await Promise.all([
    prisma.apiCallLog.count(),
    prisma.alertHistory.count(),
    prisma.dataQualityMetrics.count(),
    prisma.marketDataSourceStatus.count(),
  ]);

  console.log(`  API Call Logs: ${apiLogs.toLocaleString()} records`);
  console.log(`  Alert History: ${alerts.toLocaleString()} records`);
  console.log(`  Data Quality Metrics: ${qualityMetrics.toLocaleString()} records`);
  console.log(`  Market Data Sources: ${sources.toLocaleString()} records`);
  console.log('');
}

async function main() {
  const args = process.argv.slice(2);

  const options: CleanupOptions = {
    dryRun: args.includes('--dry-run'),
    retentionDays: DEFAULT_RETENTION_DAYS,
  };

  // Parse retention days
  const daysArg = args.find(arg => arg.startsWith('--days='));
  if (daysArg) {
    const days = parseInt(daysArg.split('=')[1]);
    if (!isNaN(days) && days > 0) {
      options.retentionDays = days;
    }
  }

  console.log('==========================================');
  console.log('Database Cleanup Utility');
  console.log('==========================================');
  console.log(`Retention Period: ${options.retentionDays} days`);
  console.log(`Dry Run: ${options.dryRun ? 'YES (no changes will be made)' : 'NO'}`);
  console.log('');

  // Show current stats
  await getDatabaseStats();

  if (!options.dryRun) {
    console.log('Starting cleanup...');
    console.log('');
  }

  // Run cleanup tasks
  const results = {
    apiLogs: await cleanupApiCallLogs(options),
    alerts: await cleanupAlertHistory(options),
    qualityMetrics: await cleanupDataQualityMetrics(options),
  };

  console.log('');
  console.log('==========================================');
  console.log('Cleanup Summary');
  console.log('==========================================');

  const totalDeleted =
    (results.apiLogs || 0) +
    (results.alerts || 0) +
    (results.qualityMetrics || 0);

  if (options.dryRun) {
    console.log(`Would delete ${totalDeleted.toLocaleString()} total records`);
    console.log('');
    console.log('Run without --dry-run to perform actual cleanup');
  } else {
    console.log(`✓ Deleted ${totalDeleted.toLocaleString()} total records`);
    console.log('  - API Call Logs:', (results.apiLogs || 0).toLocaleString());
    console.log('  - Alert History:', (results.alerts || 0).toLocaleString());
    console.log('  - Data Quality Metrics:', (results.qualityMetrics || 0).toLocaleString());
  }

  console.log('');

  // Show updated stats
  if (!options.dryRun) {
    await getDatabaseStats();
  }

  console.log('==========================================');
  console.log('Cleanup Complete!');
  console.log('==========================================');
}

main()
  .catch((error) => {
    console.error('Error during cleanup:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

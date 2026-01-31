"use strict";
/**
 * Alert Rule Seeding Script
 *
 * Populates the database with default alert rules for monitoring
 * Run with: npx ts-node seed-alert-rules.ts
 */
Object.defineProperty(exports, "__esModule", { value: true });
const database_1 = require("@investment-ai/database");
const prisma = new database_1.PrismaClient();
const alertRules = [
    {
        name: 'High Error Rate - Critical',
        source: null, // Applies to all sources
        metricType: 'consecutive_failures',
        condition: 'gte',
        threshold: 5,
        timeWindow: 300, // 5 minutes
        severity: 'CRITICAL',
        enabled: true,
        metadata: {
            description: 'Triggers when source has 5+ consecutive failures',
            action: 'Immediate investigation required',
        },
    },
    {
        name: 'High Error Rate - Warning',
        source: null,
        metricType: 'consecutive_failures',
        condition: 'gte',
        threshold: 3,
        timeWindow: 300,
        severity: 'WARNING',
        enabled: true,
        metadata: {
            description: 'Triggers when source has 3+ consecutive failures',
            action: 'Monitor closely',
        },
    },
    {
        name: 'High Latency',
        source: null,
        metricType: 'latency',
        condition: 'gt',
        threshold: 10000, // 10 seconds
        timeWindow: 60,
        severity: 'WARNING',
        enabled: true,
        metadata: {
            description: 'Triggers when average API latency exceeds 10s',
            action: 'Check API provider status',
        },
    },
    {
        name: 'Critical Latency',
        source: null,
        metricType: 'latency',
        condition: 'gt',
        threshold: 30000, // 30 seconds
        timeWindow: 60,
        severity: 'CRITICAL',
        enabled: true,
        metadata: {
            description: 'Triggers when average API latency exceeds 30s',
            action: 'Immediate investigation',
        },
    },
    {
        name: 'Rate Limit Exceeded',
        source: null,
        metricType: 'rate_limit',
        condition: 'eq',
        threshold: 1,
        timeWindow: 60,
        severity: 'WARNING',
        enabled: true,
        metadata: {
            description: 'Triggers when source becomes rate limited',
            action: 'Wait for cooldown, then retry',
        },
    },
    {
        name: 'Low Success Rate - Critical',
        source: null,
        metricType: 'success_rate',
        condition: 'lt',
        threshold: 50, // <50%
        timeWindow: 300,
        severity: 'CRITICAL',
        enabled: true,
        metadata: {
            description: 'Triggers when success rate drops below 50%',
            action: 'Source is DOWN - investigate immediately',
        },
    },
    {
        name: 'Low Success Rate - Warning',
        source: null,
        metricType: 'success_rate',
        condition: 'lt',
        threshold: 90, // <90%
        timeWindow: 300,
        severity: 'WARNING',
        enabled: true,
        metadata: {
            description: 'Triggers when success rate drops below 90%',
            action: 'Source is DEGRADED - monitor closely',
        },
    },
    {
        name: 'Source Health - Down',
        source: null,
        metricType: 'health_status',
        condition: 'eq',
        threshold: 0, // 0 = DOWN
        timeWindow: 60,
        severity: 'CRITICAL',
        enabled: true,
        metadata: {
            description: 'Triggers when source health status is DOWN',
            action: 'Source is DOWN - investigate immediately',
        },
    },
    {
        name: 'Source Health - Degraded',
        source: null,
        metricType: 'health_status',
        condition: 'eq',
        threshold: 1, // 1 = DEGRADED
        timeWindow: 60,
        severity: 'WARNING',
        enabled: true,
        metadata: {
            description: 'Triggers when source health status is DEGRADED',
            action: 'Monitor closely for potential issues',
        },
    },
    {
        name: 'Low Data Quality',
        source: null,
        metricType: 'quality_score',
        condition: 'lt',
        threshold: 50,
        timeWindow: 300,
        severity: 'WARNING',
        enabled: true,
        metadata: {
            description: 'Triggers when data quality score drops below 50',
            action: 'Investigate data freshness and completeness',
        },
    },
    // Source-specific rules for Polygon (stricter due to low rate limit)
    {
        name: 'Polygon Rate Limit Warning',
        source: 'polygon',
        metricType: 'requests_per_minute',
        condition: 'gt',
        threshold: 4, // Warning at 4/min (limit is 5)
        timeWindow: 60,
        severity: 'WARNING',
        enabled: true,
        metadata: {
            description: 'Triggers when Polygon approaches rate limit',
            action: 'Reduce request frequency',
        },
    },
    // Yahoo Finance specific
    {
        name: 'Yahoo Finance High Error Rate',
        source: 'yahoo_finance',
        metricType: 'consecutive_failures',
        condition: 'gte',
        threshold: 10,
        timeWindow: 300,
        severity: 'WARNING',
        enabled: true,
        metadata: {
            description: 'Yahoo Finance has higher failure tolerance (unofficial API)',
            action: 'Retry with backoff',
        },
    },
];
async function seedAlertRules() {
    console.log('Seeding alert rules...');
    let created = 0;
    let updated = 0;
    for (const rule of alertRules) {
        const existing = await prisma.alertRule.findFirst({
            where: {
                name: rule.name,
            },
        });
        if (existing) {
            // Update existing rule
            await prisma.alertRule.update({
                where: { id: existing.id },
                data: {
                    ...rule,
                    updatedAt: new Date(),
                },
            });
            updated++;
            console.log(`  ✏️  Updated: ${rule.name}`);
        }
        else {
            // Create new rule
            await prisma.alertRule.create({
                data: {
                    id: `rule-${Date.now()}-${Math.random().toString(36).substring(2, 15)}`,
                    ...rule,
                },
            });
            created++;
            console.log(`  ✅ Created: ${rule.name}`);
        }
    }
    console.log('');
    console.log('Seeding complete!');
    console.log(`  Created: ${created} rules`);
    console.log(`  Updated: ${updated} rules`);
    console.log(`  Total: ${created + updated} rules`);
}
async function main() {
    try {
        await seedAlertRules();
    }
    catch (error) {
        console.error('Error seeding alert rules:', error);
        process.exit(1);
    }
    finally {
        await prisma.$disconnect();
    }
}
main();
//# sourceMappingURL=seed-alert-rules.js.map
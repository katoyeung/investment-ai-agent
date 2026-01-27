-- Migration: Add monitoring and data quality tracking tables
-- Date: 2025-01-25
-- Description: Add tables for API call logging, data quality metrics, and alert management

-- Create data_quality_metrics table
CREATE TABLE IF NOT EXISTS "data_quality_metrics" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "freshnessScore" INTEGER NOT NULL,
    "completenessScore" INTEGER NOT NULL,
    "accuracyScore" INTEGER,
    "stalenessMs" INTEGER,
    "missingFields" JSONB,
    "anomalyDetected" BOOLEAN NOT NULL DEFAULT false,
    "anomalyDetails" JSONB,
    "timestamp" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "data_quality_metrics_pkey" PRIMARY KEY ("id")
);

-- Create indexes for data_quality_metrics
CREATE INDEX IF NOT EXISTS "data_quality_metrics_source_timestamp_idx" ON "data_quality_metrics"("source", "timestamp" DESC);
CREATE INDEX IF NOT EXISTS "data_quality_metrics_symbol_timestamp_idx" ON "data_quality_metrics"("symbol", "timestamp" DESC);

-- Create api_call_log table
CREATE TABLE IF NOT EXISTS "api_call_log" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "endpoint" TEXT,
    "symbol" TEXT,
    "method" TEXT NOT NULL,
    "statusCode" INTEGER,
    "latencyMs" INTEGER,
    "success" BOOLEAN NOT NULL,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "retryAttempt" INTEGER NOT NULL DEFAULT 0,
    "timestamp" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,

    CONSTRAINT "api_call_log_pkey" PRIMARY KEY ("id")
);

-- Create unique index and regular indexes for api_call_log
CREATE UNIQUE INDEX IF NOT EXISTS "api_call_log_requestId_key" ON "api_call_log"("requestId");
CREATE INDEX IF NOT EXISTS "api_call_log_source_timestamp_idx" ON "api_call_log"("source", "timestamp" DESC);
CREATE INDEX IF NOT EXISTS "api_call_log_success_timestamp_idx" ON "api_call_log"("success", "timestamp" DESC);
CREATE INDEX IF NOT EXISTS "api_call_log_symbol_timestamp_idx" ON "api_call_log"("symbol", "timestamp" DESC);

-- Create alert_rules table
CREATE TABLE IF NOT EXISTS "alert_rules" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT,
    "metricType" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "threshold" DOUBLE PRECISION NOT NULL,
    "timeWindow" INTEGER NOT NULL,
    "severity" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastTriggeredAt" TIMESTAMP(3),
    "triggerCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id")
);

-- Create index for alert_rules
CREATE INDEX IF NOT EXISTS "alert_rules_enabled_metricType_idx" ON "alert_rules"("enabled", "metricType");

-- Create alert_history table
CREATE TABLE IF NOT EXISTS "alert_history" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "metricType" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "data" JSONB,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_history_pkey" PRIMARY KEY ("id")
);

-- Create indexes for alert_history
CREATE INDEX IF NOT EXISTS "alert_history_source_createdAt_idx" ON "alert_history"("source", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "alert_history_severity_createdAt_idx" ON "alert_history"("severity", "createdAt" DESC);

-- Add comments for documentation
COMMENT ON TABLE "data_quality_metrics" IS 'Tracks data quality scores for fetched financial data';
COMMENT ON TABLE "api_call_log" IS 'Logs all API calls to external data sources for debugging and metrics';
COMMENT ON TABLE "alert_rules" IS 'Configuration rules for triggering alerts';
COMMENT ON TABLE "alert_history" IS 'History of triggered alerts';

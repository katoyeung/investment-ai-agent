import { Module } from "@nestjs/common";
import { MarketDataCollectorService } from "./market-data-collector.service";
import { EnhancedDataCollectorService } from "./enhanced-data-collector.service";
import { RetryOrchestrator } from "./retry-orchestrator.service";
import { ErrorEscalationService } from "./error-escalation.service";
import { DataQualityService } from "./data-quality.service";
import { FinancialDataCacheService } from "./financial-data-cache.service";

@Module({
  providers: [
    MarketDataCollectorService,
    EnhancedDataCollectorService,
    RetryOrchestrator,
    ErrorEscalationService,
    DataQualityService,
    FinancialDataCacheService,
  ],
  exports: [
    MarketDataCollectorService,
    EnhancedDataCollectorService,
    RetryOrchestrator,
    ErrorEscalationService,
    DataQualityService,
    FinancialDataCacheService,
  ],
})
export class DataCollectorModule {}

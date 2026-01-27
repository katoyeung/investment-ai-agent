import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { BullModule } from "@nestjs/bull";
import { ScheduleModule } from "@nestjs/schedule";
import { AnalysisModule } from "./modules/analysis/analysis.module";
import { LLMModule } from "./modules/llm/llm.module";
import { IdeaAgentModule } from "./modules/idea-agent/idea-agent.module";
import { DataCollectorModule } from "./modules/data-collector/data-collector.module";
import { RiskAnalyzerModule } from "./modules/risk-analyzer/risk-analyzer.module";
import { DataCollectorController } from "./modules/data-collector/data-collector.controller";
import { RiskAnalyzerController } from "./modules/risk-analyzer/risk-analyzer.controller";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    BullModule.forRoot({
      redis: {
        host: process.env.REDIS_HOST || "localhost",
        port: parseInt(process.env.REDIS_PORT || "6379"),
        password: process.env.REDIS_PASSWORD,
      },
    }),
    AnalysisModule,
    LLMModule,
    IdeaAgentModule,
    DataCollectorModule,
    RiskAnalyzerModule,
  ],
  controllers: [DataCollectorController, RiskAnalyzerController],
})
export class AppModule {}

import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bull";
import { IdeaAgentService } from "./idea-agent.service";
import { IdeaAgentController } from "./idea-agent.controller";
import { LLMModule } from "../llm/llm.module";
import { DataCollectorModule } from "../data-collector/data-collector.module";
import { RiskAnalyzerModule } from "../risk-analyzer/risk-analyzer.module";

@Module({
  imports: [
    BullModule.registerQueue({ name: "ideas" }),
    LLMModule,
    DataCollectorModule,
    RiskAnalyzerModule,
  ],
  controllers: [IdeaAgentController],
  providers: [IdeaAgentService],
  exports: [IdeaAgentService],
})
export class IdeaAgentModule {}

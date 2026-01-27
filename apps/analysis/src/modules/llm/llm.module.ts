import { Module } from "@nestjs/common";
import { LLMService } from "./llm.service";
import { LLMController } from "./llm.controller";
import { LLMConfigController } from "./llm-config.controller";
import { LLMLoggerController } from "./llm-logger.controller";
import { LLMLoggerService } from "./llm-logger.service";
import { ModelFetcherService } from "./model-fetcher.service";

@Module({
  controllers: [LLMController, LLMConfigController, LLMLoggerController],
  providers: [LLMService, LLMLoggerService, ModelFetcherService],
  exports: [LLMService, LLMLoggerService],
})
export class LLMModule {}

import { Controller, Get, Post, Body, Param, Query } from "@nestjs/common";
import { LLMService } from "./llm.service";
import { LLMRequest } from "@investment-ai/shared";

@Controller("llm")
export class LLMController {
  constructor(private readonly llmService: LLMService) {}

  @Get("providers")
  async getProviders() {
    return this.llmService.getModels();
  }

  @Get("models")
  async getModels(@Query("provider") provider?: string) {
    return this.llmService.getModels(provider);
  }

  @Get("prompts")
  async getPrompts(@Query("name") name?: string) {
    // Implementation would query prompt library
    return [];
  }

  @Post("generate")
  async generate(@Body() request: LLMRequest) {
    return this.llmService.generate(request);
  }
}

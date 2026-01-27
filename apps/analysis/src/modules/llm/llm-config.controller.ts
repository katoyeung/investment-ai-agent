import { Controller, Get, Post, Put, Delete, Body, Param, Query } from "@nestjs/common";
import { LLMService } from "./llm.service";
import { ModelFetcherService } from "./model-fetcher.service";

@Controller("llm/config")
export class LLMConfigController {
  constructor(
    private readonly llmService: LLMService,
    private readonly modelFetcher: ModelFetcherService
  ) {}

  // ==================== PROVIDERS ====================

  @Get("providers")
  async getProviders() {
    return this.llmService.getProvidersList();
  }

  @Post("providers")
  async createProvider(@Body() body: any) {
    return this.llmService.createProvider(body);
  }

  @Get("provider-models/:name")
  async getProviderModels(
    @Param("name") name: string,
    @Query("search") search?: string,
    @Query("limit") limit?: number
  ) {
    try {
      console.log(`Fetching models for provider: ${name}, search: ${search}`);
      const models = search
        ? await this.modelFetcher.searchModels(name, search, parseInt(limit as any) || 20)
        : await this.modelFetcher.fetchModelsForProvider(name);
      console.log(`Found ${models.length} models`);
      return models;
    } catch (error: any) {
      console.error(`Error fetching models:`, error);
      throw error;
    }
  }

  @Get("providers/:id/test")
  async testProvider(@Param("id") id: string, @Query("modelId") modelId?: string) {
    return this.llmService.testProvider(id, modelId);
  }

  @Put("providers/:id")
  async updateProvider(@Param("id") id: string, @Body() body: any) {
    return this.llmService.updateProvider(id, body);
  }

  @Delete("providers/:id")
  async deleteProvider(@Param("id") id: string) {
    return this.llmService.deleteProvider(id);
  }

  // ==================== TASK ROUTING ====================

  @Get("task-routing")
  async getTaskRouting() {
    return this.llmService.getTaskRouting();
  }

  @Post("task-routing")
  async createTaskRouting(@Body() body: any) {
    return this.llmService.createTaskRouting(body);
  }

  @Put("task-routing/:taskType")
  async updateTaskRouting(@Param("taskType") taskType: string, @Body() body: any) {
    return this.llmService.updateTaskRouting(taskType, body);
  }

  @Delete("task-routing/:taskType")
  async deleteTaskRouting(@Param("taskType") taskType: string) {
    return this.llmService.deleteTaskRouting(taskType);
  }

  @Post("task-routing/:taskType/set-default")
  async setDefaultRouting(@Param("taskType") taskType: string, @Body() body: { providerName: string; modelName?: string }) {
    return this.llmService.setDefaultRouting(taskType, body);
  }

  // ==================== PROMPT TEMPLATES ====================

  @Get("prompts")
  async getPrompts(@Query("taskType") taskType?: string) {
    return this.llmService.getPrompts(taskType);
  }

  @Post("prompts")
  async createPrompt(@Body() body: any) {
    return this.llmService.createPrompt(body);
  }

  @Put("prompts/:id")
  async updatePrompt(@Param("id") id: string, @Body() body: any) {
    return this.llmService.updatePrompt(id, body);
  }

  @Delete("prompts/:id")
  async deletePrompt(@Param("id") id: string) {
    return this.llmService.deletePrompt(id);
  }

  @Post("prompts/:id/activate")
  async activatePrompt(@Param("id") id: string) {
    return this.llmService.activatePrompt(id);
  }
}

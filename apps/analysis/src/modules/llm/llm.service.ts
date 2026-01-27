import { Injectable, Logger } from "@nestjs/common";
import { prisma } from "@investment-ai/database";
import { LLMProvider, LLMModel, LLMMessage, LLMRequest, LLMResponse } from "@investment-ai/shared";
import { LLMLoggerService } from "./llm-logger.service";

interface OpenAIConfig {
  apiKey: string;
  baseURL?: string;
}

interface AnthropicConfig {
  apiKey: string;
  baseURL?: string;
}

interface OllamaConfig {
  baseURL: string;
}

@Injectable()
export class LLMService {
  private readonly logger = new Logger(LLMService.name);
  private providerConfigs: Map<string, any> = new Map();

  constructor(private readonly llmLogger: LLMLoggerService) {}

  async onModuleInit() {
    await this.loadProviderConfigs();
  }

  private async loadProviderConfigs() {
    const providers = await prisma.lLMProvider.findMany({
      where: { isActive: true },
      include: { models: true },
    });

    for (const provider of providers) {
      const config = provider.authConfig as any;
      this.providerConfigs.set(provider.name, {
        ...config,
        endpoint: provider.apiEndpoint,
        type: provider.type,
      });
    }

    this.logger.log(`Loaded ${providers.length} LLM providers`);
  }

  async getProvider(name: string): Promise<LLMProvider | null> {
    const provider = await prisma.lLMProvider.findUnique({
      where: { name },
      include: { models: true },
    });

    if (!provider) return null;

    return {
      id: provider.id,
      name: provider.name,
      type: provider.type as any,
      apiEndpoint: provider.apiEndpoint,
      authConfig: provider.authConfig as any,
      isActive: provider.isActive,
      rateLimitRpm: provider.rateLimitRpm,
    };
  }

  async getModels(providerName?: string): Promise<LLMModel[]> {
    const where = providerName
      ? { provider: { name: providerName, isActive: true }, isAvailable: true }
      : { provider: { isActive: true }, isAvailable: true };

    const models = await prisma.lLMModel.findMany({
      where,
      include: { provider: true },
    });

    return models.map((m) => ({
      id: m.id,
      providerId: m.providerId,
      modelName: m.modelName,
      contextWindow: m.contextWindow,
      inputCostPer1k: m.inputCostPer1k,
      outputCostPer1k: m.outputCostPer1k,
      capabilities: m.capabilities as any,
      isAvailable: m.isAvailable,
    }));
  }

  async getModelForTask(taskType: string): Promise<LLMModel | null> {
    const routing = await prisma.lLMTaskRouting.findUnique({
      where: { taskType },
    });

    if (!routing || !routing.enabled) {
      // Default to first available model
      const models = await this.getModels();
      return models[0] || null;
    }

    // Check if preferredModelId is an OpenRouter model name (contains '/')
    if (routing.preferredModelId.includes('/')) {
      // For OpenRouter models, create a synthetic model object
      return {
        id: routing.preferredModelId,
        providerId: 'openrouter',
        modelName: routing.preferredModelId,
        contextWindow: 128000,
        inputCostPer1k: 0,
        outputCostPer1k: 0,
        capabilities: { streaming: true, functionCalling: true, vision: false },
        isAvailable: true,
      };
    }

    // For database models, fetch from database
    const preferredModel = await prisma.lLMModel.findUnique({
      where: { id: routing.preferredModelId },
    });

    if (!preferredModel) return null;

    return {
      id: preferredModel.id,
      providerId: preferredModel.providerId,
      modelName: preferredModel.modelName,
      contextWindow: preferredModel.contextWindow,
      inputCostPer1k: preferredModel.inputCostPer1k,
      outputCostPer1k: preferredModel.outputCostPer1k,
      capabilities: preferredModel.capabilities as any,
      isAvailable: preferredModel.isAvailable ?? true,
    };
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
    // Check if this is an OpenRouter model name (contains '/')
    const isOpenRouterModel = request.model.includes('/');

    let provider: any;
    let model: any;
    let providerName: string;

    if (isOpenRouterModel) {
      // Use OpenRouter provider directly for model names with '/'
      provider = await prisma.lLMProvider.findFirst({
        where: { name: 'openrouter', isActive: true }
      });

      if (!provider) {
        throw new Error('OpenRouter provider not found or not active');
      }

      providerName = provider.name;

      // Create synthetic model object
      model = {
        id: request.model,
        providerId: provider.id,
        modelName: request.model,
        contextWindow: 128000,
        inputCostPer1k: 0,
        outputCostPer1k: 0,
        capabilities: { streaming: true, functionCalling: true, vision: false },
        isAvailable: true,
      };
    } else {
      // For database models, look up in database
      model = await this.getModelById(request.model);
      if (!model) {
        throw new Error(`Model not found: ${request.model}`);
      }

      provider = await prisma.lLMProvider.findUnique({
        where: { id: model.providerId },
      });

      if (!provider) {
        throw new Error(`Provider not found for model: ${request.model}`);
      }

      providerName = provider.name;
    }

    // Start logging
    const requestId = await this.llmLogger.startCall({
      taskType: (request as any).taskType,
      provider: providerName,
      model: request.model,
      inputMessages: request.messages,
      temperature: request.temperature,
      maxTokens: request.maxTokens,
      metadata: (request as any).metadata,
    });

    // Route to appropriate provider implementation
    try {
      let response: LLMResponse;

      switch (provider.type) {
        case "openai":
          response = await this.generateOpenAI(provider, request);
          break;
        case "anthropic":
          response = await this.generateAnthropic(provider, request);
          break;
        case "ollama":
          response = await this.generateOllama(provider, request);
          break;
        default:
          throw new Error(`Unsupported provider type: ${provider.type}`);
      }

      // Complete logging on success
      await this.llmLogger.completeCall(requestId, {
        outputContent: response.content,
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        totalTokens: response.usage.totalTokens,
      });

      return response;
    } catch (error: any) {
      // Extract the actual provider error for clearer messaging
      let userFacingError = `LLM API Error: ${error.message || 'Unknown error'}`;

      // Check for provider-specific error in metadata
      if (error.error?.metadata?.raw) {
        try {
          const rawError = JSON.parse(error.error.metadata.raw);
          if (rawError.error) {
            const providerError = rawError.error;
            userFacingError = `Provider Error (${error.error.metadata.provider_name || 'Unknown'}): ${providerError.message || providerError.code || 'Unknown error'}`;
            if (providerError.code) {
              userFacingError += ` (Code: ${providerError.code})`;
            }
          }
        } catch (e) {
          // If parsing fails, fall back to generic error
        }
      }

      // Log detailed error for debugging
      this.logger.error(userFacingError);
      if (error.error?.metadata?.raw) {
        this.logger.error(`Raw Provider Response: ${error.error.metadata.raw}`);
      }

      await this.llmLogger.failCall(requestId, {
        errorMessage: userFacingError,
      });
      throw error;
    }
  }

  private async generateOpenAI(provider: any, request: LLMRequest): Promise<LLMResponse> {
    const config = provider.authConfig as OpenAIConfig;

    // Dynamic import of OpenAI SDK
    const OpenAI = (await import("openai")).default;

    const openai = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL || provider.apiEndpoint,
      defaultHeaders: {
        'HTTP-Referer': 'http://localhost:3000',
        'X-Title': 'Investment AI Agent',
      },
    });

    // Build request body
    const requestBody: any = {
      model: request.model,
      messages: request.messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 2048,
    };

    // Add response_format if responseSchema is provided (structured output)
    if ((request as any).responseSchema) {
      const schema = (request as any).responseSchema;
      requestBody.response_format = {
        type: 'json_schema',
        json_schema: {
          name: schema.name || 'trading_signal',
          strict: true,
          schema: schema,
        },
      };
      this.logger.log(`Using structured output with JSON schema`);
    }

    const completion = await openai.chat.completions.create(requestBody);

    const choice = completion.choices[0];
    return {
      content: choice.message.content || "",
      usage: {
        promptTokens: completion.usage?.prompt_tokens || 0,
        completionTokens: completion.usage?.completion_tokens || 0,
        totalTokens: completion.usage?.total_tokens || 0,
      },
    };
  }

  private async generateAnthropic(provider: any, request: LLMRequest): Promise<LLMResponse> {
    const config = provider.authConfig as AnthropicConfig;

    // Dynamic import of Anthropic SDK
    const Anthropic = (await import("@anthropic-ai/sdk")).default;
    const anthropic = new Anthropic({
      apiKey: config.apiKey,
      baseURL: config.baseURL || provider.apiEndpoint,
    });

    const completion = await anthropic.messages.create({
      model: request.model,
      messages: request.messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role as any, content: m.content })),
      system: request.messages.find((m) => m.role === "system")?.content,
      max_tokens: request.maxTokens ?? 2048,
    });

    return {
      content: (completion.content[0] as any).text || "",
      usage: {
        promptTokens: completion.usage.input_tokens,
        completionTokens: completion.usage.output_tokens,
        totalTokens: completion.usage.input_tokens + completion.usage.output_tokens,
      },
    };
  }

  private async generateOllama(provider: any, request: LLMRequest): Promise<LLMResponse> {
    const config = provider.authConfig as OllamaConfig;

    const response = await fetch(`${config.baseURL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: request.model,
        messages: request.messages,
        stream: false,
      }),
    });

    const data = await response.json() as any;
    return {
      content: data.message?.content || "",
      usage: {
        promptTokens: data.prompt_eval_count || 0,
        completionTokens: data.eval_count || 0,
        totalTokens: (data.prompt_eval_count || 0) + (data.eval_count || 0),
      },
    };
  }

  private async getModelById(modelOrId: string): Promise<LLMModel | null> {
    // Try by name first, then by ID
    let model = await prisma.lLMModel.findFirst({
      where: { modelName: modelOrId, isAvailable: true },
      include: { provider: true },
    });

    if (!model) {
      model = await prisma.lLMModel.findUnique({
        where: { id: modelOrId },
        include: { provider: true },
      });
    }

    if (!model) return null;

    return {
      id: model.id,
      providerId: model.providerId,
      modelName: model.modelName,
      contextWindow: model.contextWindow,
      inputCostPer1k: model.inputCostPer1k,
      outputCostPer1k: model.outputCostPer1k,
      capabilities: model.capabilities as any,
      isAvailable: model.isAvailable,
    };
  }

  async getPrompt(name: string, version?: string): Promise<any | null> {
    const where = version
      ? { name, version }
      : { name, isActive: true };

    const prompt = await prisma.promptLibrary.findFirst({
      where,
      orderBy: { createdAt: "desc" },
    });

    return prompt;
  }

  // ==================== TASK ROUTING METHODS ====================

  async getTaskRouting(): Promise<any> {
    return await prisma.lLMTaskRouting.findMany({
      orderBy: { taskType: 'asc' },
    });
  }

  async updateTaskRouting(taskType: string, data: any): Promise<any> {
    return await prisma.lLMTaskRouting.update({
      where: { taskType },
      data: {
        preferredModelId: data.preferredModelId,
        fallbackModelId: data.fallbackModelId,
        enabled: data.enabled,
      },
    });
  }

  async createTaskRouting(data: any): Promise<any> {
    return await prisma.lLMTaskRouting.create({
      data: {
        taskType: data.taskType,
        preferredModelId: data.preferredModelId,
        fallbackModelId: data.fallbackModelId,
        enabled: data.enabled ?? true,
      },
    });
  }

  async deleteTaskRouting(taskType: string): Promise<any> {
    return await prisma.lLMTaskRouting.delete({
      where: { taskType },
    });
  }

  // ==================== PROMPT TEMPLATE METHODS ====================

  async getPrompts(taskType?: string): Promise<any> {
    const where = taskType ? { taskType } : {};
    return await prisma.promptLibrary.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPrompt(data: any): Promise<any> {
    return await prisma.promptLibrary.create({
      data: {
        name: data.name,
        taskType: data.taskType,
        version: data.version,
        description: data.description,
        systemPrompt: data.systemPrompt,
        userPromptTemplate: data.userPromptTemplate,
        jsonSchema: data.jsonSchema,
        variables: data.variables,
        isActive: data.isActive ?? true,
        createdBy: data.createdBy,
      },
    });
  }

  async updatePrompt(id: string, data: any): Promise<any> {
    return await prisma.promptLibrary.update({
      where: { id },
      data: {
        name: data.name,
        description: data.description,
        systemPrompt: data.systemPrompt,
        userPromptTemplate: data.userPromptTemplate,
        jsonSchema: data.jsonSchema,
        variables: data.variables,
        isActive: data.isActive,
      },
    });
  }

  async deletePrompt(id: string): Promise<any> {
    return await prisma.promptLibrary.delete({
      where: { id },
    });
  }

  async activatePrompt(id: string): Promise<any> {
    // Deactivate all other prompts with the same name
    const prompt = await prisma.promptLibrary.findUnique({ where: { id } });
    if (!prompt) throw new Error('Prompt not found');

    await prisma.promptLibrary.updateMany({
      where: { name: prompt.name },
      data: { isActive: false },
    });

    return await prisma.promptLibrary.update({
      where: { id },
      data: { isActive: true },
    });
  }

  // ==================== PROVIDER METHODS ====================

  async getProvidersList(): Promise<any> {
    return await prisma.lLMProvider.findMany({
      include: { models: true },
      orderBy: { name: 'asc' },
    });
  }

  async createProvider(data: any): Promise<any> {
    return await prisma.lLMProvider.create({
      data: {
        name: data.name,
        type: data.type,
        apiEndpoint: data.apiEndpoint,
        authConfig: data.authConfig,
        isActive: data.isActive ?? true,
        rateLimitRpm: data.rateLimitRpm,
      },
    });
  }

  async updateProvider(id: string, data: any): Promise<any> {
    return await prisma.lLMProvider.update({
      where: { id },
      data: {
        name: data.name,
        apiEndpoint: data.apiEndpoint,
        authConfig: data.authConfig,
        isActive: data.isActive,
        rateLimitRpm: data.rateLimitRpm,
      },
    });
  }

  async deleteProvider(id: string): Promise<any> {
    return await prisma.lLMProvider.delete({
      where: { id },
    });
  }

  async testProvider(id: string, modelId?: string): Promise<any> {
    // This would test the provider connection - for now return a stub
    return { success: true, message: 'Provider test not yet implemented' };
  }

  async setDefaultRouting(taskType: string, data: { providerName: string; modelName?: string }): Promise<any> {
    // Find the provider
    const provider = await prisma.lLMProvider.findFirst({
      where: { name: data.providerName, isActive: true },
    });

    if (!provider) {
      throw new Error(`Provider not found: ${data.providerName}`);
    }

    // Find the model
    let modelId: string;
    if (data.modelName) {
      const model = await prisma.lLMModel.findFirst({
        where: { providerId: provider.id, modelName: data.modelName },
      });
      if (!model) {
        throw new Error(`Model not found: ${data.modelName}`);
      }
      modelId = model.id;
    } else {
      // Use first available model
      const model = await prisma.lLMModel.findFirst({
        where: { providerId: provider.id, isAvailable: true },
      });
      if (!model) {
        throw new Error(`No available models for provider: ${data.providerName}`);
      }
      modelId = model.id;
    }

    // Update routing
    return await prisma.lLMTaskRouting.update({
      where: { taskType },
      data: { preferredModelId: modelId },
    });
  }
}

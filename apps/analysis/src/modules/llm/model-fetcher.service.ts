import { Injectable, Logger } from "@nestjs/common";
import { prisma } from "@investment-ai/database";

export interface ModelInfo {
  id: string;
  name: string;
  modelName: string;
  contextLength?: number;
  description?: string;
  pricing?: any;
  architecture?: any;
}

/**
 * Service for fetching LLM models from various sources
 */
@Injectable()
export class ModelFetcherService {
  private readonly logger = new Logger(ModelFetcherService.name);

  /**
   * Fetch models for a provider based on its modelSource setting
   */
  async fetchModelsForProvider(providerName: string): Promise<ModelInfo[]> {
    const provider = await prisma.lLMProvider.findUnique({
      where: { name: providerName },
    });

    if (!provider) {
      throw new Error(`Provider not found: ${providerName}`);
    }

    const modelSource = provider.modelSource || "DATABASE";

    this.logger.log(`Fetching models for ${providerName} from source: ${modelSource}`);

    switch (modelSource) {
      case "CUSTOM":
        return this.getCustomModels(provider);
      case "OFFICIAL_API":
        return this.fetchFromOfficialAPI(provider);
      case "DATABASE":
      default:
        return this.getDatabaseModels(provider.id);
    }
  }

  /**
   * Get models from database
   */
  private async getDatabaseModels(providerId: string): Promise<ModelInfo[]> {
    const models = await prisma.lLMModel.findMany({
      where: { providerId, isAvailable: true },
    });

    return models.map((m) => ({
      id: m.id,
      name: m.modelName,
      modelName: m.modelName,
      contextLength: m.contextWindow,
    }));
  }

  /**
   * Get custom models from provider config
   */
  private getCustomModels(provider: any): ModelInfo[] {
    const customModels = provider.customModels as any[];

    if (!Array.isArray(customModels)) {
      this.logger.warn(`Invalid custom models for ${provider.name}`);
      return [];
    }

    return customModels.map((m) => ({
      id: m.id || m.modelName,
      name: m.name || m.modelName,
      modelName: m.modelName || m.id,
      contextLength: m.contextLength,
      description: m.description,
      pricing: m.pricing,
      architecture: m.architecture,
    }));
  }

  /**
   * Fetch models from official API
   */
  private async fetchFromOfficialAPI(provider: any): Promise<ModelInfo[]> {
    const apiUrl = provider.officialModelsApi;

    if (!apiUrl) {
      this.logger.warn(`No official API URL configured for ${provider.name}`);
      return [];
    }

    try {
      // Get API key from authConfig
      const apiKey = (provider.authConfig as any)?.apiKey;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };

      if (apiKey) {
        headers["Authorization"] = `Bearer ${apiKey}`;
      }

      const response = await fetch(apiUrl, { headers });

      if (!response.ok) {
        throw new Error(`API returned ${response.status}: ${response.statusText}`);
      }

      const data: any = await response.json();

      // Handle OpenRouter format
      if (data.data && Array.isArray(data.data)) {
        return data.data.map((model: any) => ({
          id: model.id,
          name: model.name || model.id,
          modelName: model.id,
          contextLength: model.context_length,
          description: model.description,
          pricing: model.pricing,
          architecture: model.architecture,
        }));
      }

      // Handle generic array format
      if (Array.isArray(data)) {
        return data.map((model: any) => ({
          id: model.id || model.modelName,
          name: model.name || model.modelName || model.id,
          modelName: model.modelName || model.id,
          contextLength: model.contextLength || model.context_window,
          description: model.description,
          pricing: model.pricing,
          architecture: model.architecture,
        }));
      }

      this.logger.warn(`Unexpected API response format for ${provider.name}`);
      return [];
    } catch (error: any) {
      this.logger.error(`Failed to fetch models from API for ${provider.name}:`, error.message);
      return [];
    }
  }

  /**
   * Search models by name/id with pagination
   */
  async searchModels(
    providerName: string,
    query: string,
    limit: number = 20
  ): Promise<ModelInfo[]> {
    const allModels = await this.fetchModelsForProvider(providerName);

    if (!query) {
      return allModels.slice(0, limit);
    }

    const lowerQuery = query.toLowerCase();
    const filtered = allModels.filter(
      (m) =>
        m.name.toLowerCase().includes(lowerQuery) ||
        m.modelName.toLowerCase().includes(lowerQuery) ||
        m.id.toLowerCase().includes(lowerQuery)
    );

    return filtered.slice(0, limit);
  }
}

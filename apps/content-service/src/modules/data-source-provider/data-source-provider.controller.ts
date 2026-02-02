import { Controller, Get, Post, Put, Delete, Body, Param, ParseIntPipe, HttpCode, HttpStatus } from "@nestjs/common";
import { DataSourceProviderService } from "./data-source-provider.service";

/**
 * Data Source Provider Management Controller
 *
 * Provides REST API for managing data source provider configuration
 * This allows dynamic configuration without environment variables
 */
@Controller("data-source-providers")
export class DataSourceProviderController {
  constructor(private readonly dataSourceProviderService: DataSourceProviderService) {}

  /**
   * Get all data source providers
   * GET /api/content/data-source-providers
   */
  @Get()
  async findAll() {
    const providers = await this.dataSourceProviderService.getActiveProviders();
    return {
      success: true,
      data: providers.map(p => ({
        id: p.id,
        name: p.name,
        displayName: p.displayName,
        type: p.type,
        isActive: p.isActive,
        rateLimitRpm: p.rateLimitRpm,
        hasApiKey: !!(p.authConfig as any)?.apiKey,
        metadata: p.metadata,
      })),
    };
  }

  /**
   * Get a specific provider by name
   * GET /api/content/data-source-providers/:name
   */
  @Get(":name")
  async findOne(@Param("name") name: string) {
    const provider = await this.dataSourceProviderService.getProvider(name);

    if (!provider) {
      return {
        success: false,
        error: `Provider "${name}" not found`,
      };
    }

    const authConfig = provider.authConfig as any;

    return {
      success: true,
      data: {
        id: provider.id,
        name: provider.name,
        displayName: provider.displayName,
        type: provider.type,
        isActive: provider.isActive,
        rateLimitRpm: provider.rateLimitRpm,
        hasApiKey: !!authConfig?.apiKey,
        apiKeyMasked: authConfig?.apiKey
          ? `${authConfig.apiKey.substring(0, 8)}...`
          : null,
        metadata: provider.metadata,
        createdAt: provider.createdAt,
        updatedAt: provider.updatedAt,
      },
    };
  }

  /**
   * Update or create a provider
   * POST /api/content/data-source-providers
   *
   * Body:
   * {
   *   "name": "marketaux",
   *   "displayName": "Marketaux",
   *   "type": "news",
   *   "authConfig": { "apiKey": "your_key_here" },
   *   "isActive": true,
   *   "rateLimitRpm": 100
   * }
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async upsert(@Body() body: {
    name: string;
    displayName?: string;
    type?: string;
    authConfig?: any;
    isActive?: boolean;
    rateLimitRpm?: number;
    metadata?: any;
  }) {
    try {
      const provider = await this.dataSourceProviderService.upsertProvider({
        name: body.name,
        displayName: body.displayName || body.name.charAt(0).toUpperCase() + body.name.slice(1),
        type: body.type || "custom",
        authConfig: body.authConfig || {},
        isActive: body.isActive ?? true,
        rateLimitRpm: body.rateLimitRpm,
        metadata: body.metadata,
      });

      return {
        success: true,
        data: {
          id: provider.id,
          name: provider.name,
          displayName: provider.displayName,
          type: provider.type,
          isActive: provider.isActive,
          rateLimitRpm: provider.rateLimitRpm,
          hasApiKey: !!(provider.authConfig as any)?.apiKey,
          message: `Provider "${provider.name}" updated successfully`,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Update API key for a provider
   * PUT /api/content/data-source-providers/:name/api-key
   *
   * Body:
   * {
   *   "apiKey": "your_new_key_here"
   * }
   */
  @Put(":name/api-key")
  @HttpCode(HttpStatus.OK)
  async updateApiKey(
    @Param("name") name: string,
    @Body() body: { apiKey: string }
  ) {
    try {
      const provider = await this.dataSourceProviderService.upsertProvider({
        name,
        displayName: name, // Keep existing display name
        type: "custom", // Keep existing type
        authConfig: { apiKey: body.apiKey },
        isActive: !!body.apiKey,
      });

      return {
        success: true,
        message: `API key updated for "${name}"`,
        data: {
          name: provider.name,
          hasApiKey: true,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Activate a provider
   * PUT /api/content/data-source-providers/:name/activate
   */
  @Put(":name/activate")
  @HttpCode(HttpStatus.OK)
  async activate(@Param("name") name: string) {
    try {
      const provider = await this.dataSourceProviderService.activateProvider(name);
      return {
        success: true,
        message: `Provider "${name}" activated`,
        data: {
          name: provider.name,
          isActive: provider.isActive,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Deactivate a provider
   * PUT /api/content/data-source-providers/:name/deactivate
   */
  @Put(":name/deactivate")
  @HttpCode(HttpStatus.OK)
  async deactivate(@Param("name") name: string) {
    try {
      await this.dataSourceProviderService.deactivateProvider(name);
      return {
        success: true,
        message: `Provider "${name}" deactivated`,
        data: {
          name,
          isActive: false,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Delete a provider
   * DELETE /api/content/data-source-providers/:name
   * Note: This is a soft delete (deactivates)
   */
  @Delete(":name")
  @HttpCode(HttpStatus.OK)
  async remove(@Param("name") name: string) {
    try {
      await this.dataSourceProviderService.deactivateProvider(name);
      return {
        success: true,
        message: `Provider "${name}" deactivated (soft delete)`,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Get providers by type
   * GET /api/content/data-source-providers/type/:type
   */
  @Get("type/:type")
  async findByType(@Param("type") type: string) {
    const providers = await this.dataSourceProviderService.getProvidersByType(type);
    return {
      success: true,
      data: providers.map(p => ({
        id: p.id,
        name: p.name,
        displayName: p.displayName,
        type: p.type,
        isActive: p.isActive,
        rateLimitRpm: p.rateLimitRpm,
        hasApiKey: !!(p.authConfig as any)?.apiKey,
      })),
    };
  }
}

import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { pipeline, Pipeline, FeatureExtractionPipeline } from "@xenova/transformers";

/**
 * Embedding Service using Local ONNX Models
 * Model: all-MiniLM-L6-v2 (384 dimensions)
 *
 * Cost: $0 (runs locally)
 * Size: ~80MB
 * Performance: ~50-100ms per embedding
 *
 * Usage:
 * 1. Model is downloaded on first use (~80MB from HuggingFace)
 * 2. Model is cached locally for subsequent uses
 * 3. No API calls, completely offline
 */
@Injectable()
export class EmbeddingService implements OnModuleInit {
  private readonly logger = new Logger(EmbeddingService.name);
  private embeddingPipeline: FeatureExtractionPipeline | null = null;
  private modelLoading = false;
  private modelLoaded = false;

  // Model configuration
  private readonly MODEL_NAME = "Xenova/all-MiniLM-L6-v2";
  private readonly EMBEDDING_DIMENSIONS = 384;

  async onModuleInit() {
    // Preload model in background (optional)
    this.preloadModel().catch((error) => {
      this.logger.warn(`Failed to preload embedding model: ${error.message}`);
    });
  }

  /**
   * Generate embedding for a single text
   * @param text - Input text
   * @returns Embedding vector (384 dimensions)
   */
  async generateEmbedding(text: string): Promise<number[]> {
    const pipe = await this.getPipeline();

    try {
      // Generate embedding
      const output = await pipe(text, {
        pooling: "mean",
        normalize: true,
      });

      // Convert to array
      const embedding = Array.from(output.data);

      if (embedding.length !== this.EMBEDDING_DIMENSIONS) {
        throw new Error(
          `Invalid embedding dimensions: ${embedding.length}, expected ${this.EMBEDDING_DIMENSIONS}`
        );
      }

      return embedding;
    } catch (error) {
      this.logger.error(`Failed to generate embedding: ${error}`);
      throw error;
    }
  }

  /**
   * Generate embeddings for multiple texts (batch processing)
   * More efficient than generating one at a time
   * @param texts - Array of input texts
   * @returns Array of embedding vectors
   */
  async generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const pipe = await this.getPipeline();

    try {
      // Process in batches to avoid memory issues
      const batchSize = 32;
      const results: number[][] = [];

      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize);
        const embeddings = await Promise.all(
          batch.map((text) =>
            pipe(text, {
              pooling: "mean",
              normalize: true,
            })
          )
        );

        results.push(
          ...embeddings.map((output) => Array.from(output.data))
        );
      }

      this.logger.debug(
        `Generated ${results.length} embeddings in batch`
      );

      return results;
    } catch (error) {
      this.logger.error(`Failed to generate batch embeddings: ${error}`);
      throw error;
    }
  }

  /**
   * Calculate cosine similarity between two embeddings
   * @param embedding1 - First embedding vector
   * @param embedding2 - Second embedding vector
   * @returns Similarity score (0-1, where 1 is identical)
   */
  cosineSimilarity(embedding1: number[], embedding2: number[]): number {
    if (embedding1.length !== embedding2.length) {
      throw new Error("Embedding dimensions must match");
    }

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < embedding1.length; i++) {
      dotProduct += embedding1[i] * embedding2[i];
      norm1 += embedding1[i] * embedding1[i];
      norm2 += embedding2[i] * embedding2[i];
    }

    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }

  /**
   * Get embedding dimensions
   */
  getDimensions(): number {
    return this.EMBEDDING_DIMENSIONS;
  }

  /**
   * Check if model is loaded
   */
  isModelLoaded(): boolean {
    return this.modelLoaded;
  }

  /**
   * Get or initialize the embedding pipeline
   */
  private async getPipeline(): Promise<FeatureExtractionPipeline> {
    if (this.modelLoaded && this.embeddingPipeline) {
      return this.embeddingPipeline;
    }

    if (this.modelLoading) {
      // Wait for model to finish loading
      this.logger.debug("Waiting for model to load...");
      await this.sleep(500);
      return this.getPipeline();
    }

    return this.loadModel();
  }

  /**
   * Load the embedding model (called once on startup)
   */
  private async loadModel(): Promise<FeatureExtractionPipeline> {
    if (this.embeddingPipeline) {
      return this.embeddingPipeline;
    }

    this.modelLoading = true;
    this.logger.log("Loading embedding model...");

    try {
      const startTime = Date.now();

      // Download and load model (~80MB)
      this.embeddingPipeline = await pipeline(
        "feature-extraction",
        this.MODEL_NAME,
        {
          progress_callback: (progress: any) => {
            if (progress.status === "downloading") {
              const percent = progress.progress
                ? Math.round(progress.progress * 100)
                : 0;
              this.logger.debug(
                `Downloading model: ${percent}%`
              );
            } else if (progress.status === "done") {
              this.logger.debug("Model download complete");
            }
          },
        }
      );

      const loadTime = Date.now() - startTime;
      this.logger.log(
        `✅ Embedding model loaded in ${loadTime}ms (${this.MODEL_NAME})`
      );

      this.modelLoaded = true;
      this.modelLoading = false;

      return this.embeddingPipeline;
    } catch (error) {
      this.modelLoading = false;
      this.logger.error(`Failed to load embedding model: ${error}`);
      throw error;
    }
  }

  /**
   * Preload model in background (optional optimization)
   */
  private async preloadModel(): Promise<void> {
    try {
      await this.loadModel();
    } catch (error) {
      const err = error as Error;
      this.logger.warn(`Failed to preload model: ${err.message}`);
    }
  }

  /**
   * Sleep utility
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get service stats
   */
  getStats() {
    return {
      modelLoaded: this.modelLoaded,
      modelLoading: this.modelLoading,
      dimensions: this.EMBEDDING_DIMENSIONS,
      modelName: this.MODEL_NAME,
    };
  }
}

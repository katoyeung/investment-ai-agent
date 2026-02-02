import { Injectable, Logger } from "@nestjs/common";

/**
 * Document chunk configuration
 */
export interface ChunkConfig {
  maxChunkSize?: number; // Maximum characters per chunk (default: 1000)
  chunkOverlap?: number; // Overlap between chunks (default: 200)
  minChunkSize?: number; // Minimum characters per chunk (default: 100)
  splitByParagraph?: boolean; // Split by paragraphs first (default: true)
}

/**
 * Document chunk with metadata
 */
export interface DocumentChunk {
  content: string;
  index: number;
  metadata: {
    startChar: number;
    endChar: number;
    textSize: number;
  };
}

/**
 * Document Chunker Service
 *
 * Splits documents into smaller chunks for:
 * 1. Better embedding quality (embeddings work best on 300-1000 chars)
 * 2. More precise search results
 * 3. Better handling of long documents
 *
 * Strategy:
 * - Split by paragraphs first (preserves context)
 * - Merge small paragraphs
 * - Split long paragraphs by sentences
 * - Add overlap between chunks (maintains context)
 */
@Injectable()
export class ChunkerService {
  private readonly logger = new Logger(ChunkerService.name);

  private readonly DEFAULT_CONFIG: Required<ChunkConfig> = {
    maxChunkSize: 1000,
    chunkOverlap: 200,
    minChunkSize: 100,
    splitByParagraph: true,
  };

  /**
   * Chunk a document into smaller pieces
   * @param text - Document text
   * @param config - Chunking configuration
   * @returns Array of document chunks
   */
  chunk(text: string, config: ChunkConfig = {}): DocumentChunk[] {
    const finalConfig = { ...this.DEFAULT_CONFIG, ...config };

    this.logger.debug(
      `Chunking document (${text.length} chars) with config: ${JSON.stringify(finalConfig)}`
    );

    // Clean text first
    const cleanText = this.cleanText(text);

    // Split by paragraphs first
    const paragraphs = this.splitIntoParagraphs(cleanText);

    this.logger.debug(`Split into ${paragraphs.length} paragraphs`);

    // Build chunks with overlap
    const chunks = this.buildChunks(paragraphs, finalConfig);

    this.logger.debug(`Created ${chunks.length} chunks`);

    return chunks;
  }

  /**
   * Estimate number of chunks for a document
   * Useful for planning and resource estimation
   */
  estimateChunkCount(text: string, config: ChunkConfig = {}): number {
    const finalConfig = { ...this.DEFAULT_CONFIG, ...config };
    const effectiveSize = finalConfig.maxChunkSize - finalConfig.chunkOverlap;
    return Math.ceil(text.length / effectiveSize);
  }

  /**
   * Clean text before chunking
   */
  private cleanText(text: string): string {
    return text
      .replace(/\r\n/g, "\n") // Normalize line endings
      .replace(/\n{3,}/g, "\n\n") // Max 2 consecutive newlines
      .replace(/\s+/g, " ") // Collapse multiple spaces
      .trim();
  }

  /**
   * Split text into paragraphs
   */
  private splitIntoParagraphs(text: string): string[] {
    // Split by double newlines
    const paragraphs = text
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    return paragraphs;
  }

  /**
   * Build chunks with overlap
   */
  private buildChunks(
    paragraphs: string[],
    config: Required<ChunkConfig>
  ): DocumentChunk[] {
    const chunks: DocumentChunk[] = [];
    let currentChunk = "";
    let chunkIndex = 0;
    let charOffset = 0;

    for (let i = 0; i < paragraphs.length; i++) {
      const paragraph = paragraphs[i];

      // If paragraph alone is larger than max chunk size, split it
      if (paragraph.length > config.maxChunkSize) {
        // Flush current chunk if any
        if (currentChunk.length > 0) {
          chunks.push(this.createChunk(currentChunk, chunkIndex, charOffset));
          charOffset += currentChunk.length;
          chunkIndex++;
          currentChunk = "";
        }

        // Split long paragraph by sentences
        const sentences = this.splitBySentences(paragraph);
        for (const sentence of sentences) {
          if (currentChunk.length + sentence.length > config.maxChunkSize) {
            if (currentChunk.length > config.minChunkSize) {
              chunks.push(this.createChunk(currentChunk, chunkIndex, charOffset));
              charOffset += currentChunk.length;
              chunkIndex++;
            }
            currentChunk = "";
          }
          currentChunk += (currentChunk ? " " : "") + sentence;
        }

        continue;
      }

      // Check if adding this paragraph exceeds max chunk size
      if (currentChunk.length + paragraph.length > config.maxChunkSize) {
        // Save current chunk
        if (currentChunk.length >= config.minChunkSize) {
          chunks.push(this.createChunk(currentChunk, chunkIndex, charOffset));
          charOffset += currentChunk.length;
          chunkIndex++;

          // Add overlap from previous chunk
          const overlapText = this.getOverlapText(currentChunk, config.chunkOverlap);
          currentChunk = overlapText;
        } else {
          currentChunk = "";
        }
      }

      // Add paragraph to current chunk
      currentChunk += (currentChunk ? "\n\n" : "") + paragraph;
    }

    // Add final chunk if not empty
    if (currentChunk.length >= config.minChunkSize) {
      chunks.push(this.createChunk(currentChunk, chunkIndex, charOffset));
    }

    return chunks;
  }

  /**
   * Split paragraph by sentences
   */
  private splitBySentences(text: string): string[] {
    // Simple sentence splitting (can be enhanced with NLP)
    const sentences = text
      .match(/[^.!?]+[.!?]+/g) || [text];
    return sentences.map((s) => s.trim()).filter((s) => s.length > 0);
  }

  /**
   * Get overlap text from chunk
   */
  private getOverlapText(chunk: string, overlapSize: number): string {
    if (overlapSize >= chunk.length) {
      return chunk;
    }

    // Get last N characters, but try to break at word boundary
    const overlapText = chunk.slice(-overlapSize);
    const firstSpaceIndex = overlapText.indexOf(" ");

    if (firstSpaceIndex > 0 && firstSpaceIndex < overlapSize / 2) {
      return overlapText.slice(firstSpaceIndex + 1);
    }

    return overlapText;
  }

  /**
   * Create a chunk object
   */
  private createChunk(
    content: string,
    index: number,
    startChar: number
  ): DocumentChunk {
    return {
      content: content.trim(),
      index,
      metadata: {
        startChar,
        endChar: startChar + content.length,
        textSize: content.length,
      },
    };
  }
}

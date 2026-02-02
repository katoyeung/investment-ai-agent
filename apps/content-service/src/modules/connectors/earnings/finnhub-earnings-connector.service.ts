import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios, { AxiosInstance } from "axios";
import { BaseConnectorService } from "../base/base-connector.service";
import { IContentConnector, FetchOptions, RawContentItem, ParsedContent } from "../base/content-connector.interface";
import { DocumentType } from "@investment-ai/database";
import { DataSourceProviderService } from "../../data-source-provider/data-source-provider.service";

/**
 * Finnhub earnings transcript response
 */
interface FinnhubTranscript {
  symbol: string;
  quarter: number;
  year: number;
  date: string;
  content: string;
  title?: string;
}

/**
 * Finnhub Earnings Transcript Connector
 *
 * Fetches earnings call transcripts from Finnhub API
 * API Docs: https://finnhub.io/docs/api/earnings-transcripts
 */
@Injectable()
export class FinnhubEarningsConnector extends BaseConnectorService implements IContentConnector {
  readonly name = "finnhub-earnings";
  readonly documentType = DocumentType.EARNINGS_TRANSCRIPT;

  private readonly axiosInstance: AxiosInstance;
  private readonly baseUrl = "https://finnhub.io/api/v1";
  private readonly providerName = "finnhub";

  constructor(
    private configService: ConfigService,
    private dataSourceProviderService: DataSourceProviderService,
  ) {
    super();

    this.axiosInstance = axios.create({
      baseURL: this.baseUrl,
      timeout: 30000,
    });
  }

  /**
   * Get API key from database (with fallback to .env)
   */
  private async getApiKey(): Promise<string> {
    // Try database first
    const dbKey = await this.dataSourceProviderService.getApiKey(this.providerName);
    if (dbKey) {
      return dbKey;
    }

    // Fallback to environment variable
    const envKey = this.configService.get<string>("FINNHUB_API_KEY") || "";
    if (envKey) {
      this.logger.warn("Using FINNHUB_API_KEY from environment - consider migrating to database");
    }

    return envKey;
  }

  /**
   * Fetch recent earnings transcripts
   */
  async fetchRecent(options: FetchOptions = {}): Promise<RawContentItem[]> {
    const { limit = 5, symbols = [] } = options;

    await this.respectRateLimit();

    const apiKey = await this.getApiKey();
    if (!apiKey) {
      this.logger.error("FINNHUB_API_KEY not configured in database or environment");
      return [];
    }

    if (symbols.length === 0) {
      this.logger.warn("No symbols provided for earnings transcript fetch");
      return [];
    }

    try {
      const allItems: RawContentItem[] = [];

      // Fetch transcripts for each symbol
      for (const symbol of symbols.slice(0, limit)) {
        try {
          // Finnhub doesn't have a "list recent" endpoint for transcripts
          // We need to fetch the most recent quarters
          const currentYear = new Date().getFullYear();
          const currentQuarter = Math.floor((new Date().getMonth() + 3) / 3);

          // Try last 4 quarters
          for (let q = 0; q < 4; q++) {
            const year = currentQuarter - q > 0 ? currentYear : currentYear - 1;
            const quarter = currentQuarter - q > 0 ? currentQuarter - q : currentQuarter - q + 4;

            try {
              const transcript = await this.fetchTranscript(symbol, year, quarter, apiKey);

              if (transcript && transcript.content) {
                allItems.push({
                  id: `${symbol}-Q${quarter}-${year}`,
                  title: transcript.title || `${symbol} Q${quarter} ${year} Earnings Call`,
                  content: transcript.content,
                  url: `https://finnhub.io/earnings-transcripts/?symbol=${symbol}`,
                  publishedAt: new Date(transcript.date),
                  metadata: {
                    transcript,
                    symbol,
                    year,
                    quarter,
                  },
                });
              }
            } catch (err: any) {
              // Transcript might not exist for this quarter
              if (err.response?.status !== 404) {
                this.logger.debug(`Failed to fetch ${symbol} Q${quarter} ${year}: ${err.message}`);
              }
            }
          }

          // Rate limit delay
          await this.delay(1000);
        } catch (error) {
          this.logger.error(`Failed to fetch transcripts for ${symbol}: ${error}`);
        }
      }

      this.logger.debug(`Fetched ${allItems.length} earnings transcripts from Finnhub`);
      return allItems;
    } catch (error) {
      this.logger.error(`Finnhub fetch error: ${error}`);
      throw error;
    }
  }

  /**
   * Fetch a specific transcript
   */
  async fetchById(id: string): Promise<RawContentItem | null> {
    await this.respectRateLimit();

    // Parse ID: "AAPL-Q4-2024"
    const match = id.match(/^([A-Z]+)-Q(\d+)-(\d{4})$/);
    if (!match) {
      throw new Error(`Invalid transcript ID format: ${id}`);
    }

    const [, symbol, quarter, year] = match;
    const apiKey = await this.getApiKey();

    if (!apiKey) {
      this.logger.error("FINNHUB_API_KEY not configured");
      return null;
    }

    const transcript = await this.fetchTranscript(symbol, parseInt(year), parseInt(quarter), apiKey);

    if (!transcript) {
      return null;
    }

    return {
      id,
      title: transcript.title || `${symbol} Q${quarter} ${year} Earnings Call`,
      content: transcript.content,
      url: `https://finnhub.io/earnings-transcripts/?symbol=${symbol}`,
      publishedAt: new Date(transcript.date),
      metadata: {
        transcript,
        symbol,
        year: parseInt(year),
        quarter: parseInt(quarter),
      },
    };
  }

  /**
   * Parse raw transcript data
   */
  async parse(item: RawContentItem, contextSymbols?: string[]): Promise<{ success: boolean; content?: ParsedContent; error?: string }> {
    try {
      // The content field should contain the transcript data
      const transcriptData = item.metadata?.transcript as FinnhubTranscript || JSON.parse(item.content);

      // Extract structured data from transcript content
      const parsed = this.parseTranscriptContent(transcriptData);

      // Use transcript symbol if available, otherwise use context symbols
      const mentionedSymbols = transcriptData.symbol
        ? [transcriptData.symbol.toUpperCase()]
        : (contextSymbols || []);

      return {
        success: true,
        content: {
          type: DocumentType.EARNINGS_TRANSCRIPT,
          title: transcriptData.title || `${transcriptData.symbol} Q${transcriptData.quarter} ${transcriptData.year} Earnings Call`,
          content: parsed.content,
          source: "finnhub",
          sourceUrl: `https://finnhub.io/earnings-transcripts/?symbol=${transcriptData.symbol}`,
          publishedAt: new Date(transcriptData.date),
          metadata: {
            symbol: transcriptData.symbol,
            quarter: transcriptData.quarter,
            year: transcriptData.year,
            callDate: transcriptData.date,
            sections: parsed.sections,
            participants: parsed.participants,
            extractedAt: new Date().toISOString(),
            contextSymbols,
          },
          mentionedSymbols,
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
   * Get rate limit info
   */
  getRateLimit() {
    return {
      requestsPerMinute: 60,
      requestsPerSecond: 1,
      window: "1 minute",
    };
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    const apiKey = await this.getApiKey();
    if (!apiKey) {
      return false;
    }

    try {
      // Test with a simple API call
      const response = await this.axiosInstance.get(
        `/stock/earnings-transcripts?symbol=AAPL&year=2024&quarter=1&token=${apiKey}`
      );

      return response.status === 200;
    } catch (error) {
      this.logger.error(`Finnhub health check failed: ${error}`);
      return false;
    }
  }

  /**
   * Fetch a specific transcript from Finnhub
   */
  private async fetchTranscript(
    symbol: string,
    year: number,
    quarter: number,
    apiKey: string
  ): Promise<FinnhubTranscript | null> {
    try {
      const url = `/stock/earnings-transcripts?symbol=${symbol}&year=${year}&quarter=${quarter}&token=${apiKey}`;

      const response = await this.axiosInstance.get<FinnhubTranscript>(url);

      if (response.status === 200 && response.data) {
        return response.data;
      }

      return null;
    } catch (error: any) {
      if (error.response?.status === 404) {
        // Transcript doesn't exist for this quarter
        return null;
      }
      throw error;
    }
  }

  /**
   * Parse transcript content into structured sections
   */
  private parseTranscriptContent(transcript: FinnhubTranscript): {
    content: string;
    sections: any[];
    participants: string[];
  } {
    const content = transcript.content || "";

    // Try to identify sections
    const sections: any[] = [];
    const participants: string[] = [];

    // Look for common section headers
    const preparedRemarksMatch = content.match(/prepared remarks/i);
    const qAMatch = content.match(/question and answer|q&a/i);
    const guidanceMatch = content.match(/guidance|outlook|forward/i);

    if (preparedRemarksMatch) {
      sections.push({
        type: "management_presentation",
        position: preparedRemarksMatch.index,
      });
    }

    if (qAMatch) {
      sections.push({
        type: "qa_session",
        position: qAMatch.index,
      });
    }

    if (guidanceMatch) {
      sections.push({
        type: "guidance",
        position: guidanceMatch.index,
      });
    }

    // Extract participant names (simplified)
    const participantPattern = /([A-Z][a-z]+ [A-Z][a-z]+):/g;
    const uniqueParticipants = new Set<string>();
    let match;

    while ((match = participantPattern.exec(content)) !== null) {
      uniqueParticipants.add(match[1]);
    }

    participants.push(...Array.from(uniqueParticipants));

    return {
      content,
      sections,
      participants,
    };
  }

  /**
   * Delay for rate limiting
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

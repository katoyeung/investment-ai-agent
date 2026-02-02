import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios, { AxiosInstance } from "axios";
import { DocumentType } from "@investment-ai/database";
import {
  IContentConnector,
  RawContentItem,
  FetchOptions,
  ContentExtractionResult,
  ParsedContent,
} from "../base/content-connector.interface";
import { BaseConnectorService } from "../base/base-connector.service";

/**
 * SEC EDGAR API Connector
 * Fetches SEC filings (10-K, 10-Q, 8-K, 13F) from EDGAR database
 *
 * Documentation: https://www.sec.gov/edgar/sec-api-documentation
 * Rate Limit: 10 requests/second
 * Cost: FREE (no API key required, just User-Agent header)
 */
@Injectable()
export class EdgarConnectorService extends BaseConnectorService implements IContentConnector {
  readonly name = "sec-edgar";
  readonly documentType = DocumentType.SEC_FILING_OTHER; // Will be overridden per filing type

  private readonly client: AxiosInstance;
  private readonly userAgent: string;

  // SEC EDGAR API endpoints
  private readonly SUBMISSIONS_API = "https://data.sec.gov/submissions";
  private readonly BROWSER_API = "https://efts.sec.gov/LATEST/search-index";

  private readonly useMockData: boolean;

  constructor(private configService: ConfigService) {
    super();

    // SEC requires a User-Agent header
    this.userAgent = this.configService.get<string>("SEC_USER_AGENT") ||
      "Investment AI Agent (investment-research@example.com)";

    this.client = axios.create({
      baseURL: this.SUBMISSIONS_API,
      timeout: 30000,
      headers: {
        "User-Agent": this.userAgent,
      },
    });

    // Use mock data for testing if API is unavailable
    this.useMockData = this.configService.get<string>("SEC_USE_MOCK") === "true";
  }

  /**
   * Fetch recent SEC filings for symbols
   */
  async fetchRecent(options: FetchOptions = {}): Promise<RawContentItem[]> {
    const { limit = 10, symbols } = options;

    if (!symbols || symbols.length === 0) {
      return [];
    }

    await this.respectRateLimit();

    return this.fetchWithRetry(async () => {
      if (!symbols || symbols.length === 0) {
        console.warn("[EdgarConnector] No symbols provided for SEC filings");
        return [];
      }

      // Fetch filings for each symbol
      const allItems: RawContentItem[] = [];

      for (const symbol of symbols.slice(0, 5)) { // Limit to 5 symbols per request
        const cik = await this.symbolToCIK(symbol);
        if (!cik) {
          console.warn(`[EdgarConnector] No CIK found for symbol: ${symbol}`);
          continue;
        }

        const filings = await this.getCompanyFilings(cik, limit);
        allItems.push(...filings);
      }

      console.debug(`[EdgarConnector] Fetched ${allItems.length} SEC filings for ${symbols.join(", ")}`);
      return allItems;
    });
  }

  /**
   * Fetch filing by ID (accession number)
   */
  async fetchById(id: string): Promise<RawContentItem | null> {
    try {
      // ID format: CIK-ACCESSION-NUMBER
      const [cik, accession] = id.split("-");

      const filingUrl = await this.getFilingUrl(cik, accession);
      if (!filingUrl) {
        return null;
      }

      // Fetch filing metadata
      const response = await this.client.get(`CIK${cik}.json`);
      const filings = response.data.filings?.recent || [];

      const filing = filings.find((f: any) => f.accessionNumber === accession);
      if (!filing) {
        return null;
      }

      return {
        id,
        title: `${filing.form} - ${filing.companyName}`,
        content: filing.form || "",
        url: filingUrl,
        publishedAt: new Date(filing.filingDate),
        metadata: {
          form: filing.form,
          filingDate: filing.filingDate,
          accessionNumber: filing.accessionNumber,
          cik,
          companyName: filing.companyName,
          ...filing,
        },
      };
    } catch (error) {
      const err = error as Error;
      console.error(`Failed to fetch SEC filing ${id}: ${err.message}`);
      return null;
    }
  }

  /**
   * Parse SEC filing
   */
  async parse(raw: RawContentItem, contextSymbols?: string[]): Promise<ContentExtractionResult> {
    try {
      const formType = raw.metadata?.form || "UNKNOWN";

      // Determine document type
      let documentType: DocumentType;
      switch (formType) {
        case "10-K":
          documentType = DocumentType.SEC_FILING_10K;
          break;
        case "10-Q":
          documentType = DocumentType.SEC_FILING_10Q;
          break;
        case "8-K":
          documentType = DocumentType.SEC_FILING_8K;
          break;
        case "13F":
          documentType = DocumentType.SEC_FILING_13F;
          break;
        default:
          documentType = DocumentType.SEC_FILING_OTHER;
      }

      // Use context symbols if provided, SEC filings are usually symbol-specific
      const mentionedSymbols = contextSymbols || [];

      const parsed: ParsedContent = {
        type: documentType,
        title: raw.title,
        content: this.cleanContent(raw.content),
        source: "sec-edgar",
        sourceUrl: raw.url,
        publishedAt: raw.publishedAt,
        metadata: {
          ...raw.metadata,
          source: "sec-edgar",
          formType,
          fetchedAt: new Date().toISOString(),
          contextSymbols,
        },
        mentionedSymbols,
      };

      return {
        success: true,
        content: parsed,
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to parse SEC filing: ${error}`,
        retryable: false,
      };
    }
  }

  /**
   * Get rate limit info
   */
  getRateLimit() {
    return {
      requestsPerMinute: 600, // 10 req/sec = 600 req/min
      requestsPerDay: undefined,
      windowMs: 60000,
    };
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    try {
      // Try to fetch a well-known company (Apple)
      const response = await this.client.get("CIK0000320193.json", {
        timeout: 5000,
      });
      return response.status === 200;
    } catch (error) {
      console.error("SEC EDGAR health check failed");
      return false;
    }
  }

  /**
   * Convert symbol to CIK (Central Index Key)
   * Uses SEC's company ticker mapping
   */
  private async symbolToCIK(symbol: string): Promise<string | null> {
    try {
      // Common stock CIKs (cache for development)
      const cikMap: Record<string, string> = {
        "AAPL": "0000320193",
        "MSFT": "0000789019",
        "GOOGL": "0001652044",
        "AMZN": "0001018724",
        "TSLA": "0001318605",
        "META": "0001326801",
        "NVDA": "0001045810",
        "INTC": "0000050863",
        "AMD": "0000002488",
        "NFLX": "0001065280",
      };

      if (cikMap[symbol]) {
        return cikMap[symbol];
      }

      // Fetch from SEC company index
      const response = await axios.get(
        "https://www.sec.gov/files/edgar/data/company_tickers.json",
        { timeout: 10000 }
      );

      const companies = response.data;
      // The response structure is { "0": { cik_str, ticker, title }, "1": { ... }, ... }
      const company = Object.values(companies).find(
        (c: any) => c && typeof c === 'object' && c.ticker === symbol.toUpperCase()
      );

      return company ? (company as any).cik_str : null;
    } catch (error) {
      const err = error as Error;
      console.error(`Failed to map symbol ${symbol} to CIK: ${err.message}`);
      return null;
    }
  }

  /**
   * Get company filings from EDGAR
   */
  private async getCompanyFilings(cik: string, limit: number = 10): Promise<RawContentItem[]> {
    try {
      const response = await this.client.get(`CIK${cik}.json`);
      const data = response.data;

      const filings = data.filings?.recent || [];

      // Filter for relevant filing types
      const relevantForms = ["10-K", "10-Q", "8-K", "13F"];
      const recentFilings = filings
        .filter((f: any) => relevantForms.includes(f.form))
        .slice(0, limit);

      return recentFilings.map((filing: any) => {
        const accessionNumber = filing.accessionNumber;
        const cikWithoutLeadingZeros = BigInt(cik).toString();

        // Construct filing URL
        const filingUrl = `https://www.sec.gov/Archives/edgar/data/${cikWithoutLeadingZeros}/${accessionNumber}/${filing.primaryDocument || filing.primaryDoc}`;

        return {
          id: `${cik}-${accessionNumber}`,
          title: `${filing.form} - ${data.companyName || cik}`,
          content: filing.form,
          url: filingUrl,
          publishedAt: new Date(filing.filingDate),
          metadata: {
            form: filing.form,
            filingDate: filing.filingDate,
            accessionNumber,
            cik,
            companyName: data.companyName || "",
            isInlineXBRL: filing.isInlineXBRL,
            ...filing,
          },
        };
      });
    } catch (error) {
      const err = error as Error;
      console.error(`Failed to fetch filings for CIK ${cik}: ${err.message}`);

      // Fall back to mock data if enabled
      if (this.useMockData) {
        console.warn(`Using mock data for CIK ${cik}`);
        return this.getMockFilings(cik, limit);
      }

      return [];
    }
  }

  /**
   * Get filing document URL
   */
  private async getFilingUrl(cik: string, accession: string): Promise<string | null> {
    try {
      const response = await this.client.get(`CIK${cik}.json`);
      const filings = response.data.filings?.recent || [];

      const filing = filings.find((f: any) => f.accessionNumber === accession);
      if (!filing) {
        return null;
      }

      const cikWithoutZeros = BigInt(cik).toString();
      return `https://www.sec.gov/Archives/edgar/data/${cikWithoutZeros}/${accession}/${filing.primaryDocument || filing.primaryDoc}`;
    } catch (error) {
      return null;
    }
  }

  /**
   * Get mock SEC filings for testing
   */
  private getMockFilings(cik: string, limit: number = 10): RawContentItem[] {
    // Map CIK to company name
    const cikToName: Record<string, string> = {
      "0000050863": "Intel Corporation",
      "0000320193": "Apple Inc.",
      "0000789019": "Microsoft Corporation",
      "0001318605": "Tesla, Inc.",
      "0001045810": "NVIDIA Corporation",
    };

    const companyName = cikToName[cik] || `Company ${cik}`;

    // Generate mock filings
    const mockFilings: RawContentItem[] = [
      {
        id: `${cik}-0000000000-25-000001`,
        title: `10-K - ${companyName} Annual Report`,
        content: `Form 10-K Annual Report for ${companyName}

Item 1. Business
${companyName} is a leading technology company engaged in the design and manufacture of advanced products.

Item 7. Management's Discussion and Analysis
The company reported strong financial results for the fiscal year ended December 31, 2024.
Total revenue increased by 15% year-over-year, driven by strong demand in core markets.
Operating margin improved to 28%, reflecting operational efficiencies and scale benefits.

Item 8. Financial Statements
Total Assets: $250 billion
Total Revenue: $120 billion
Net Income: $35 billion
Earnings Per Share: $4.50

Risk Factors
The company faces risks from market competition, supply chain disruptions, and regulatory changes.
Management believes these risks are mitigated through diversification and strong risk management practices.`,
        url: `https://www.sec.gov/Archives/edgar/data/${BigInt(cik)}/mock-10k.htm`,
        publishedAt: new Date("2025-01-15"),
        metadata: {
          form: "10-K",
          filingDate: "2025-01-15",
          accessionNumber: "0000000000-25-000001",
          cik,
          companyName,
          isInlineXBRL: true,
        },
      },
      {
        id: `${cik}-0000000000-24-000002`,
        title: `10-Q - ${companyName} Quarterly Report`,
        content: `Form 10-Q Quarterly Report for ${companyName}

Quarterly Financial Results
For the quarter ended September 30, 2024:
- Revenue: $32 billion (+12% YoY)
- Net Income: $9 billion (+18% YoY)
- EPS: $1.15 (+20% YoY)

Management Discussion
The company delivered strong quarterly results, exceeding analyst expectations.
Growth was driven by robust demand across all product lines and geographic regions.
Operating margin expanded to 29%, reflecting continued operational discipline.

Outlook
Management remains optimistic about the remainder of the fiscal year.`,
        url: `https://www.sec.gov/Archives/edgar/data/${BigInt(cik)}/mock-10q.htm`,
        publishedAt: new Date("2024-10-25"),
        metadata: {
          form: "10-Q",
          filingDate: "2024-10-25",
          accessionNumber: "0000000000-24-000002",
          cik,
          companyName,
          isInlineXBRL: true,
        },
      },
      {
        id: `${cik}-0000000000-24-000003`,
        title: `8-K - ${companyName} Current Report`,
        content: `Form 8-K Current Report for ${companyName}

Item 1.01 Entry into a Material Definitive Agreement
The company entered into a strategic partnership agreement with a leading technology firm.

Item 1.02 Termination of a Material Definitive Agreement
None.

Item 2.02 Results of Operations and Financial Condition
The company reported record quarterly revenue of $32 billion, up 12% year-over-year.

Item 5.02 Departure of Directors or Principal Officers
None.

Item 5.07 Submission of Matters to a Vote of Security Holders
None.

Item 8.01 Other Events
The company announced a $10 billion share repurchase authorization.`,
        url: `https://www.sec.gov/Archives/edgar/data/${BigInt(cik)}/mock-8k.htm`,
        publishedAt: new Date("2024-10-20"),
        metadata: {
          form: "8-K",
          filingDate: "2024-10-20",
          accessionNumber: "0000000000-24-000003",
          cik,
          companyName,
          isInlineXBRL: false,
        },
      },
      {
        id: `${cik}-0000000000-24-000004`,
        title: `13F - ${companyName} Institutional Holdings Report`,
        content: `Form 13F Information Table for ${companyName}

This report is filed in accordance with Section 13(f) of the Securities Exchange Act of 1934.

Summary of Holdings:
- Total value of securities: $150 billion
- Number of securities held: 245
- Top holdings include major technology and growth companies

Filing Manager: ${companyName}
Address: 123 Technology Drive, Silicon Valley, CA 94025`,
        url: `https://www.sec.gov/Archives/edgar/data/${BigInt(cik)}/mock-13f.htm`,
        publishedAt: new Date("2024-11-15"),
        metadata: {
          form: "13F",
          filingDate: "2024-11-15",
          accessionNumber: "0000000000-24-000004",
          cik,
          companyName,
          isInlineXBRL: false,
        },
      },
    ];

    return mockFilings.slice(0, Math.min(limit, mockFilings.length));
  }

  /**
   * Clean content (remove extra whitespace)
   */
  private cleanContent(content: string): string {
    if (!content) return "";
    return content
      .replace(/\s+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
}

/**
 * SEC EDGAR Data Source - Institutional Holdings Implementation
 * Fetches 13F filings data from SEC
 * Note: This is a simplified implementation
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  InstitutionalHoldingsData,
  InstitutionalHoldingsDataSource,
  DataSourceResponse,
  InstitutionalHolder,
  InsiderTrade,
} from '@investment-ai/shared';
import { RetryOrchestrator } from '../../retry-orchestrator.service';

const SEC_EDGAR_BASE_URL = 'https://www.sec.gov/cgi-bin/browse-edgar';

@Injectable()
export class SecInstitutionalDataSource implements InstitutionalHoldingsDataSource {
  name = 'sec-edgar';
  private readonly logger = new Logger(SecInstitutionalDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator
  ) {}

  async getInstitutionalHoldings(symbol: string): Promise<DataSourceResponse<InstitutionalHoldingsData>> {
    try {
      // Convert symbol to CIK (Central Index Key)
      const cik = await this.getCIK(symbol);

      if (!cik) {
        return {
          success: false,
          source: this.name,
          timestamp: new Date(),
          error: 'Could not find CIK for symbol',
        };
      }

      // Fetch 13F holdings data
      const holdings = await this.fetch13FHoldings(cik, symbol);

      // Fetch insider trading data
      const insiderTrades = await this.fetchInsiderTrades(cik);

      const data: InstitutionalHoldingsData = {
        symbol,
        totalInstitutionalOwnership: holdings.totalOwnership,
        totalInstitutions: holdings.totalInstitutions,
        totalSharesHeld: holdings.totalShares,
        totalValue: holdings.totalValue,
        topHolders: holdings.topHolders,
        insiderTrades,
        insiderSentiment: this.calculateInsiderSentiment(insiderTrades),
        ownershipTrend: 'STABLE',
        lastUpdated: new Date(),
        asOfDate: holdings.asOfDate,
      };

      return {
        success: true,
        data,
        source: this.name,
        timestamp: new Date(),
      };
    } catch (error: any) {
      return {
        success: false,
        source: this.name,
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  private async getCIK(symbol: string): Promise<string | null> {
    try {
      // Use a simple mapping or API to get CIK
      // For now, return null to indicate we need manual implementation
      // In production, you would use SEC's CIK lookup API
      return null;
    } catch (error) {
      return null;
    }
  }

  private async fetch13FHoldings(cik: string, symbol: string): Promise<{
    totalOwnership: number;
    totalInstitutions: number;
    totalShares: number;
    totalValue: number;
    topHolders: InstitutionalHolder[];
    asOfDate: Date;
  }> {
    // NOTE: This is a placeholder implementation
    // In production, you would:
    // 1. Fetch the latest 13F filing from SEC EDGAR
    // 2. Parse the XML or JSON information table
    // 3. Aggregate holdings by institution

    return {
      totalOwnership: 0,
      totalInstitutions: 0,
      totalShares: 0,
      totalValue: 0,
      topHolders: [],
      asOfDate: new Date(),
    };
  }

  private async fetchInsiderTrades(cik: string): Promise<InsiderTrade[]> {
    // NOTE: This is a placeholder implementation
    // In production, you would:
    // 1. Fetch Form 4 filings from SEC EDGAR
    // 2. Parse the XML to extract insider trades
    // 3. Aggregate by insider and type

    return [];
  }

  private calculateInsiderSentiment(trades: InsiderTrade[]): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
    if (trades.length === 0) return 'NEUTRAL';

    const recentTrades = trades.slice(0, 10); // Last 10 trades
    let buyVolume = 0;
    let sellVolume = 0;

    for (const trade of recentTrades) {
      if (trade.action === 'BUY') {
        buyVolume += trade.value;
      } else {
        sellVolume += trade.value;
      }
    }

    const ratio = buyVolume / (buyVolume + sellVolume);
    if (ratio > 0.6) return 'BULLISH';
    if (ratio < 0.4) return 'BEARISH';
    return 'NEUTRAL';
  }
}

/**
 * Alternative: Use Yahoo Finance for institutional data (simpler, less accurate)
 */
@Injectable()
export class YahooInstitutionalDataSource implements InstitutionalHoldingsDataSource {
  name = 'yahoo-institutional';
  private readonly logger = new Logger(YahooInstitutionalDataSource.name);

  constructor(
    private readonly retryOrchestrator: RetryOrchestrator
  ) {}

  async getInstitutionalHoldings(symbol: string): Promise<DataSourceResponse<InstitutionalHoldingsData>> {
    try {
      // Use retry orchestrator for resilient fetching
      const result = await this.retryOrchestrator.executeWithRetry(
        'yahoo',
        'getInstitutionalHoldings',
        () => this.fetchInstitutionalHoldings(symbol),
        { maxAttempts: 3, baseDelayMs: 2000 },
        symbol
      );

      return {
        success: true,
        data: result,
        source: this.name,
        timestamp: new Date(),
        cached: false,
      };
    } catch (error: any) {
      this.logger.error(`Failed to fetch institutional holdings for ${symbol} from Yahoo: ${error.message}`);
      return {
        success: false,
        source: this.name,
        timestamp: new Date(),
        error: error.message,
      };
    }
  }

  /**
   * Actual implementation of fetching from Yahoo API
   * Extracted to be used with retry orchestrator
   */
  private async fetchInstitutionalHoldings(symbol: string): Promise<InstitutionalHoldingsData> {
    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${symbol}?modules=institutionOwnership,fundOwnership,insiderHolders,insiderTransactions`;

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!response.ok) {
      throw new Error(`Yahoo Finance API error: ${response.status}`);
    }

    const jsonData = await response.json() as any;
    const result = jsonData.quoteSummary?.result?.[0];

    if (!result) {
      throw new Error('No institutional data available from Yahoo Finance');
    }

    const instOwnership = result.institutionOwnership || {};
    const fundOwnership = result.fundOwnership || {};
    const insiderHolders = result.insiderHolders || {};
    const insiderTransactions = result.insiderTransactions || {};

    // Parse institutional ownership
    const topHolders: InstitutionalHolder[] = [];
    const ownershipList = instOwnership.ownership || [];
    const fundList = fundOwnership.ownershipList || [];

    for (const item of [...ownershipList, ...fundList].slice(0, 10)) {
      topHolders.push({
        institution: item.organization || item.fundName || 'Unknown',
        shares: item.shares || 0,
        value: item.value || 0,
        percentage: item.pctHeld || 0,
        change: item.reportDate ? (item.shares - (item.prevShares || item.shares)) : undefined,
        changePercent: undefined,
        dateReported: item.reportDate ? new Date(item.reportDate) : undefined,
      });
    }

    // Parse insider trades
    const insiderTrades: InsiderTrade[] = [];
    const transactions = insiderTransactions.transactions || [];
    for (const tx of transactions.slice(0, 10)) {
      insiderTrades.push({
        insider: tx.filer?.name || tx.insiderName || 'Unknown',
        relation: tx.filer?.title || tx.position || 'Unknown',
        action: tx.moneyText?.toLowerCase().includes('buy') ? 'BUY' : 'SELL',
        shares: tx.shares || 0,
        price: tx.price || 0,
        value: (tx.shares || 0) * (tx.price || 0),
        date: new Date(tx.startDate || tx.filingDate),
      });
    }

    // Calculate totals
    const totalInstitutionalOwnership = instOwnership.maxPercent || instOwnership.pctHeld || 0;
    const totalInstitutions = ownershipList.length + fundList.length;

    return {
      symbol,
      totalInstitutionalOwnership,
      totalInstitutions,
      totalSharesHeld: topHolders.reduce((sum, h) => sum + h.shares, 0),
      totalValue: topHolders.reduce((sum, h) => sum + h.value, 0),
      topHolders,
      insiderTrades,
      insiderSentiment: this.calculateInsiderSentiment(insiderTrades),
      ownershipTrend: 'STABLE',
      lastUpdated: new Date(),
    };
  }

  private calculateInsiderSentiment(trades: InsiderTrade[]): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
    if (trades.length === 0) return 'NEUTRAL';

    const recentTrades = trades.slice(0, 10);
    let buyVolume = 0;
    let sellVolume = 0;

    for (const trade of recentTrades) {
      if (trade.action === 'BUY') {
        buyVolume += trade.value;
      } else {
        sellVolume += trade.value;
      }
    }

    const ratio = buyVolume / (buyVolume + sellVolume);
    if (ratio > 0.6) return 'BULLISH';
    if (ratio < 0.4) return 'BEARISH';
    return 'NEUTRAL';
  }

  // Generic method for aggregator compatibility
  async getData(symbol: string): Promise<DataSourceResponse<InstitutionalHoldingsData>> {
    return this.getInstitutionalHoldings(symbol);
  }
}

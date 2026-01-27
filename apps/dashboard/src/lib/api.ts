const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3007";

// Portfolio API
export async function getPositions() {
  const res = await fetch(`${API_BASE_URL}/api/positions`);
  if (!res.ok) throw new Error("Failed to fetch positions");
  return res.json();
}

export async function getPortfolioSummary() {
  const res = await fetch(`${API_BASE_URL}/api/portfolio/summary`);
  if (!res.ok) throw new Error("Failed to fetch portfolio summary");
  return res.json();
}

export async function createPosition(data: any) {
  const res = await fetch(`${API_BASE_URL}/api/positions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to create position");
  return res.json();
}

export async function updatePosition(id: string, data: any) {
  const res = await fetch(`${API_BASE_URL}/api/positions/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to update position");
  return res.json();
}

export async function deletePosition(id: string) {
  const res = await fetch(`${API_BASE_URL}/api/positions/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete position");
  return res.json();
}

// Market Data API
const MARKET_API_URL = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:3002";

// Instrument Service API (fallback for stocks)
const INSTRUMENT_API_URL = process.env.NEXT_PUBLIC_INSTRUMENT_URL || "http://localhost:3010";

// Helper to detect stock/ETF symbols (non-crypto)
function isStockSymbol(symbol: string): boolean {
  return !symbol.endsWith("USDT") && !symbol.endsWith("USD") && !symbol.includes("/");
}

export async function getQuote(symbol: string) {
  // Try market data service first (live prices)
  try {
    const res = await fetch(`${MARKET_API_URL}/api/market-data/quote/${symbol}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.price) return data;
    }
  } catch (error) {
    console.debug(`Market data unavailable for ${symbol}, trying instrument service`);
  }

  // Fallback to instrument service for stocks/ETFs
  if (isStockSymbol(symbol)) {
    const res = await fetch(`${INSTRUMENT_API_URL}/api/v1/instruments?symbol=${symbol}&limit=1`);
    if (res.ok) {
      const data = await res.json();
      if (data.data && data.data.length > 0) {
        const instrument = data.data[0];
        return {
          symbol: instrument.symbol,
          price: instrument.currentPrice,
          change24h: instrument.priceChange,
          changePercent24h: instrument.priceChangePercent,
          timestamp: instrument.updatedAt,
        };
      }
    }
  }

  return null;
}

export async function getQuotes(symbols: string[]): Promise<any[]> {
  // Try market data service first (live prices)
  let quotes: any[] = [];
  const missingSymbols: string[] = [];

  try {
    const res = await fetch(`${MARKET_API_URL}/api/market-data/quotes?symbols=${symbols.join(",")}`);
    if (res.ok) {
      const data = await res.json();
      quotes = Array.isArray(data) ? data : [];
    }
  } catch (error) {
    console.debug(`Market data unavailable, trying instrument service`);
  }

  // Find missing symbols
  const fetchedSymbols = new Set(quotes.map((q: any) => q.symbol));
  symbols.forEach((symbol) => {
    if (!fetchedSymbols.has(symbol) && isStockSymbol(symbol)) {
      missingSymbols.push(symbol);
    }
  });

  // Fallback to instrument service for missing stocks/ETFs
  if (missingSymbols.length > 0) {
    try {
      const res = await fetch(`${INSTRUMENT_API_URL}/api/v1/instruments?limit=1000`);
      if (res.ok) {
        const data = await res.json();
        const instrumentMap = new Map(
          data.data
            .filter((inst: any) => missingSymbols.includes(inst.symbol))
            .map((inst: any) => [
              inst.symbol,
              {
                symbol: inst.symbol,
                price: inst.currentPrice,
                change24h: inst.priceChange,
                changePercent24h: inst.priceChangePercent,
                timestamp: inst.updatedAt,
              },
            ])
        );

        missingSymbols.forEach((symbol) => {
          const quote = instrumentMap.get(symbol);
          if (quote) quotes.push(quote);
        });
      }
    } catch (error) {
      console.error(`Failed to fetch instruments: ${error}`);
    }
  }

  return quotes;
}

export async function getHistoricalData(symbol: string, timeframe: string, start: string, end: string) {
  const params = new URLSearchParams({ timeframe, start, end });
  const res = await fetch(`${MARKET_API_URL}/api/market-data/historical/${symbol}?${params}`);
  if (!res.ok) throw new Error("Failed to fetch historical data");
  return res.json();
}

// Analysis API
const ANALYSIS_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3003";

export async function getTechnicalAnalysis(symbol: string) {
  const res = await fetch(`${ANALYSIS_API_URL}/api/analysis/technical/${symbol}`);
  if (!res.ok) throw new Error("Failed to fetch technical analysis");
  return res.json();
}

export async function getSentiment(symbol: string) {
  const res = await fetch(`${ANALYSIS_API_URL}/api/analysis/sentiment/${symbol}`);
  if (!res.ok) throw new Error("Failed to fetch sentiment");
  return res.json();
}

export async function getCombinedAnalysis(symbol: string) {
  const res = await fetch(`${ANALYSIS_API_URL}/api/analysis/combined/${symbol}`);
  if (!res.ok) throw new Error("Failed to fetch combined analysis");
  return res.json();
}

// Ideas API
export async function getPendingIdeas() {
  const res = await fetch(`${ANALYSIS_API_URL}/api/ideas/pending`);
  if (!res.ok) throw new Error("Failed to fetch ideas");
  return res.json();
}

export async function updateIdea(id: string, action: string, reason?: string) {
  const res = await fetch(`${ANALYSIS_API_URL}/api/ideas/${id}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, reason }),
  });
  if (!res.ok) throw new Error("Failed to update idea");
  return res.json();
}

export async function scanForIdeas() {
  const res = await fetch(`${ANALYSIS_API_URL}/api/ideas/scan`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to scan for ideas");
  return res.json();
}

// Risk API
const RISK_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3004";

export async function getRiskSummary(userId: string) {
  const res = await fetch(`${RISK_API_URL}/api/risk/summary/${userId}`);
  if (!res.ok) throw new Error("Failed to fetch risk summary");
  return res.json();
}

export async function getRiskMetrics(userId: string) {
  const res = await fetch(`${RISK_API_URL}/api/risk/metrics/${userId}`);
  if (!res.ok) throw new Error("Failed to fetch risk metrics");
  return res.json();
}

export async function checkRiskLimits(userId: string, order: any) {
  const res = await fetch(`${RISK_API_URL}/api/risk/check/${userId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(order),
  });
  if (!res.ok) throw new Error("Failed to check risk limits");
  return res.json();
}

// Backtesting API
const BACKTEST_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3005";

export async function getBacktestStrategies() {
  const res = await fetch(`${BACKTEST_API_URL}/api/backtesting/strategies`);
  if (!res.ok) throw new Error("Failed to fetch strategies");
  return res.json();
}

export async function getBacktestResults(strategyId?: string) {
  const url = strategyId
    ? `${BACKTEST_API_URL}/api/backtesting/results?strategyId=${strategyId}`
    : `${BACKTEST_API_URL}/api/backtesting/results`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch backtest results");
  return res.json();
}

export async function createBacktestStrategy(data: any) {
  const res = await fetch(`${BACKTEST_API_URL}/api/backtesting/strategies`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to create strategy");
  return res.json();
}

export async function runBacktest(config: any) {
  const res = await fetch(`${BACKTEST_API_URL}/api/backtesting/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  if (!res.ok) throw new Error("Failed to run backtest");
  return res.json();
}

// Notifications API
const NOTIF_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3006";

export async function getNotifications(userId: string, unreadOnly = false) {
  const res = await fetch(`${NOTIF_API_URL}/api/notifications/${userId}?unreadOnly=${unreadOnly}`);
  if (!res.ok) throw new Error("Failed to fetch notifications");
  return res.json();
}

export async function getUnreadCount(userId: string) {
  const res = await fetch(`${NOTIF_API_URL}/api/notifications/${userId}/unread-count`);
  if (!res.ok) throw new Error("Failed to fetch unread count");
  return res.json();
}

export async function markAsRead(notificationId: string) {
  const res = await fetch(`${NOTIF_API_URL}/api/notifications/${notificationId}/read`, {
    method: "PUT",
  });
  if (!res.ok) throw new Error("Failed to mark as read");
  return res.json();
}

export async function markAllAsRead(userId: string) {
  const res = await fetch(`${NOTIF_API_URL}/api/notifications/${userId}/read-all`, {
    method: "PUT",
  });
  if (!res.ok) throw new Error("Failed to mark all as read");
  return res.json();
}

export async function sendNotification(data: any) {
  const res = await fetch(`${NOTIF_API_URL}/api/notifications/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to send notification");
  return res.json();
}

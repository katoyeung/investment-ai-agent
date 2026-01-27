"use client";

import { useState, useEffect } from "react";
import { useAuthStore } from "@/lib/store/auth";
import { Header } from "@/components/Header";
import { LivePrices } from "@/components/LivePrices";
import Link from "next/link";

const API_URL = process.env.NEXT_PUBLIC_INSTRUMENT_API_URL || "http://localhost:3010/api/v1";

interface PortfolioSummary {
  totalValue: number;
  change24h: number;
  changePercent24h: number;
  positions: number;
}

interface Idea {
  id: string;
  symbol: string;
  action: "buy" | "sell" | "hold";
  confidence: number;
  reason: string;
  priority: "high" | "medium" | "low";
}

interface RiskMetrics {
  var: number;
  concentration: number;
  exposure: number;
  score: number;
}

export default function DashboardPage() {
  const { user } = useAuthStore();
  const [portfolio, setPortfolio] = useState<PortfolioSummary>({
    totalValue: 0,
    change24h: 0,
    changePercent24h: 0,
    positions: 0
  });
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [risk, setRisk] = useState<RiskMetrics>({
    var: 0,
    concentration: 0,
    exposure: 0,
    score: 0
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        // Fetch user's watchlists first
        let watchlists: any[] = [];
        try {
          const watchlistsRes = await fetch(`${API_URL}/watchlists`, {
            credentials: 'include',
          });
          if (watchlistsRes.ok) {
            const watchlistsData = await watchlistsRes.json();
            watchlists = watchlistsData.data || [];
          }
        } catch (e) {
          console.log('Could not fetch watchlists, using all instruments');
        }

        // Fetch instruments to calculate portfolio summary
        const instrumentsRes = await fetch(`${API_URL}/instruments?limit=50`, {
          credentials: 'include',
        });
        const instrumentsData = await instrumentsRes.json();
        let instruments = instrumentsData.data || [];

        // If user has watchlists, filter instruments to those in watchlists
        if (watchlists.length > 0) {
          const watchlistInstrumentIds = new Set<string>();
          for (const wl of watchlists) {
            for (const item of (wl.instruments || [])) {
              watchlistInstrumentIds.add(item.instrumentId);
            }
          }
          instruments = instruments.filter((i: any) => watchlistInstrumentIds.has(i.id));
        }

        // Calculate portfolio summary from instruments
        const totalValue = instruments.reduce((sum: number, i: any) => {
          return sum + (i.currentPrice || 0) * 100; // Assume 100 shares per instrument for demo
        }, 0);

        const totalChange = instruments.reduce((sum: number, i: any) => {
          return sum + (i.priceChange || 0) * 100;
        }, 0);

        const changePercent = totalValue > 0 ? (totalChange / (totalValue - totalChange)) * 100 : 0;

        setPortfolio({
          totalValue: Math.round(totalValue),
          change24h: Math.round(totalChange),
          changePercent24h: Math.round(changePercent * 100) / 100,
          positions: instruments.length,
        });

        // Generate investment ideas based on instrument data
        const topGainers = instruments
          .filter((i: any) => i.priceChangePercent > 0)
          .sort((a: any, b: any) => b.priceChangePercent - a.priceChangePercent)
          .slice(0, 3);

        const topLosers = instruments
          .filter((i: any) => i.priceChangePercent < 0)
          .sort((a: any, b: any) => a.priceChangePercent - b.priceChangePercent)
          .slice(0, 2);

        const generatedIdeas: Idea[] = [
          ...topGainers.map((i: any, idx: number) => ({
            id: `idea-${i.id}`,
            symbol: i.symbol,
            action: "buy" as const,
            confidence: Math.min(95, 70 + Math.round(i.priceChangePercent * 2)),
            reason: `${i.name} showing strong momentum with ${i.priceChangePercent.toFixed(2)}% gain`,
            priority: idx === 0 ? "high" as const : "medium" as const,
          })),
          ...topLosers.map((i: any) => ({
            id: `idea-${i.id}`,
            symbol: i.symbol,
            action: "sell" as const,
            confidence: Math.min(85, 60 + Math.round(Math.abs(i.priceChangePercent) * 2)),
            reason: `${i.name} declining with ${i.priceChangePercent.toFixed(2)}% drop`,
            priority: "medium" as const,
          })),
        ].slice(0, 5);

        setIdeas(generatedIdeas);

        // Calculate risk metrics from instruments
        const avgChange = instruments.reduce((sum: number, i: any) => sum + (i.priceChangePercent || 0), 0) / instruments.length;
        const variance = instruments.reduce((sum: number, i: any) => {
          const diff = (i.priceChangePercent || 0) - avgChange;
          return sum + diff * diff;
        }, 0) / instruments.length;
        const stdDev = Math.sqrt(variance);

        // Find top holdings for concentration
        const topHolding = instruments.sort((a: any, b: any) => (b.marketCap || 0) - (a.marketCap || 0))[0];
        const concentration = topHolding ? (topHolding.marketCap || 0) / totalValue * 100 : 0;

        setRisk({
          var: Math.round(stdDev * 100),
          concentration: Math.min(100, Math.round(concentration)),
          exposure: Math.min(100, Math.round(instruments.length * 3)),
          score: Math.max(0, Math.min(100, Math.round(100 - stdDev * 2))),
        });

      } catch (error) {
        console.error("Failed to fetch dashboard data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <Header />

      <div className="container mx-auto px-4 py-8">
        {/* Welcome Section */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Welcome back{user ? `, ${user.email.split("@")[0]}` : ''}
          </h1>
          <p className="mt-2 text-slate-600 dark:text-slate-400">
            Here's your investment overview for today
          </p>
        </div>

        {/* Portfolio Summary */}
        <section className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Portfolio Summary</h2>
            <Link href="/portfolio" className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
              View details →
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-sm text-slate-500 dark:text-slate-400">Total Value</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">
                ${loading ? "..." : portfolio.totalValue.toLocaleString()}
              </p>
              <p className={`text-sm font-medium ${portfolio.changePercent24h >= 0 ? "text-green-600" : "text-red-600"}`}>
                {portfolio.changePercent24h >= 0 ? "+" : ""}{portfolio.changePercent24h.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-sm text-slate-500 dark:text-slate-400">24h Change</p>
              <p className={`text-2xl font-bold ${portfolio.change24h >= 0 ? "text-green-600" : "text-red-600"}`}>
                {loading ? "..." : (portfolio.change24h >= 0 ? "+" : "") + "$" + portfolio.change24h.toLocaleString()}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">Today</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-sm text-slate-500 dark:text-slate-400">Positions</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">{loading ? "..." : portfolio.positions}</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">Active holdings</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-sm text-slate-500 dark:text-slate-400">Risk Score</p>
              <p className={`text-2xl font-bold ${risk.score >= 70 ? "text-green-600" : risk.score >= 40 ? "text-amber-600" : "text-red-600"}`}>
                {loading ? "..." : risk.score}/100
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {risk.score >= 70 ? "Low Risk" : risk.score >= 40 ? "Moderate" : "High Risk"}
              </p>
            </div>
          </div>
        </section>

        {/* Main Content Grid */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left Column: Ideas & Risk */}
          <div className="lg:col-span-2 space-y-6">
            {/* AI Ideas */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">Market Insights</h2>
                <Link href="/ideas" className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
                  View all →
                </Link>
              </div>
              <div className="space-y-3">
                {loading ? (
                  <div className="text-center py-8 text-slate-500">Loading market data...</div>
                ) : ideas.length === 0 ? (
                  <div className="text-center py-8 text-slate-500">No insights available</div>
                ) : (
                  ideas.map((idea) => (
                    <div
                      key={idea.id}
                      className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:shadow-md hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <span className="text-lg font-bold text-slate-900 dark:text-white">
                              {idea.symbol}
                            </span>
                            <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                              idea.action === "buy" ? "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300" :
                              idea.action === "sell" ? "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300" :
                              "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}>
                              {idea.action.toUpperCase()}
                            </span>
                            <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                              idea.priority === "high" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300" :
                              idea.priority === "medium" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" :
                              "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}>
                              {idea.priority} priority
                            </span>
                          </div>
                          <p className="text-sm text-slate-600 dark:text-slate-400">{idea.reason}</p>
                        </div>
                        <div className="ml-4 text-right">
                          <p className="text-sm text-slate-500 dark:text-slate-400">Confidence</p>
                          <p className={`text-lg font-bold ${
                            idea.confidence >= 80 ? "text-green-600" :
                            idea.confidence >= 60 ? "text-amber-600" :
                            "text-red-600"
                          }`}>
                            {idea.confidence}%
                          </p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Risk Metrics */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">Risk Analysis</h2>
                <Link href="/risk" className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
                  View details →
                </Link>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
                <div className="grid gap-6 md:grid-cols-3">
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">Value at Risk (24h)</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">
                      ${loading ? "..." : risk.var.toLocaleString()}
                    </p>
                    <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-2 rounded-full bg-gradient-to-r from-green-500 to-amber-500"
                        style={{ width: loading ? "0%" : `${Math.min(100, risk.var / 50)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">Concentration Risk</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">
                      {loading ? "..." : risk.concentration}%
                    </p>
                    <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-2 rounded-full bg-gradient-to-r from-green-500 to-amber-500"
                        style={{ width: loading ? "0%" : `${Math.min(100, risk.concentration)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">Market Exposure</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white">
                      {loading ? "..." : risk.exposure}%
                    </p>
                    <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-2 rounded-full bg-gradient-to-r from-blue-500 to-purple-500"
                        style={{ width: loading ? "0%" : `${Math.min(100, risk.exposure)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Market & News */}
          <div className="space-y-6">
            {/* Live Prices */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Market Overview</h2>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
                <LivePrices symbols={["BTCUSDT", "ETHUSDT", "AAPL", "TSLA", "NVDA"]} />
              </div>
            </section>

            {/* Related News */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">News for You</h2>
                <Link href="/news" className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
                  More →
                </Link>
              </div>
              <div className="space-y-3">
                {[
                  { title: "Market shows mixed signals as tech stocks rally", source: "Market Watch", time: "1h ago", sentiment: "neutral" },
                  { title: "Cryptocurrency markets see increased trading volume", source: "Crypto Daily", time: "2h ago", sentiment: "positive" },
                  { title: "Federal Reserve signals patience on rate cuts", source: "Financial Times", time: "4h ago", sentiment: "positive" },
                  { title: "AI sector continues strong performance this quarter", source: "Bloomberg", time: "5h ago", sentiment: "positive" },
                ].map((article, i) => (
                  <article
                    key={i}
                    className="group rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition-all hover:shadow-md hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700"
                  >
                    <h4 className="text-sm font-medium text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-2">
                      {article.title}
                    </h4>
                    <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{article.source}</span>
                      <span>•</span>
                      <span>{article.time}</span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

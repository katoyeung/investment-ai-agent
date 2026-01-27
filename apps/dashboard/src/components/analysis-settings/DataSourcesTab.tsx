"use client";

import { useState } from "react";
import { Database, TrendingUp, TrendingDown, Newspaper, BarChart3, LucideIcon } from "lucide-react";

interface DataSource {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  enabled: boolean;
  config?: any;
}

const DATA_SOURCES: DataSource[] = [
  {
    id: "price_data",
    name: "Price Data",
    description: "Real-time and historical price data from exchanges",
    icon: TrendingUp,
    enabled: true,
  },
  {
    id: "technical_indicators",
    name: "Technical Indicators",
    description: "RSI, MACD, Moving Averages, Bollinger Bands, etc.",
    icon: BarChart3,
    enabled: true,
  },
  {
    id: "sentiment_analysis",
    name: "Sentiment Analysis",
    description: "Social media and news sentiment analysis",
    icon: Newspaper,
    enabled: false,
  },
  {
    id: "volume_analysis",
    name: "Volume Analysis",
    description: "Trading volume and order flow analysis",
    icon: TrendingDown,
    enabled: false,
  },
  {
    id: "on_chain_metrics",
    name: "On-Chain Metrics",
    description: "Blockchain metrics for crypto assets",
    icon: Database,
    enabled: false,
  },
];

export function DataSourcesTab() {
  const [sources, setSources] = useState<DataSource[]>(DATA_SOURCES);

  const toggleSource = (id: string) => {
    setSources(sources.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)));
  };

  return (
    <div className="p-6">
      <div className="mb-6">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
          Data Source Configuration
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Select which data sources to include in LLM analysis. More data sources provide richer context but may increase API costs.
        </p>
      </div>

      <div className="space-y-3">
        {sources.map((source) => {
          const Icon = source.icon;
          return (
            <div
              key={source.id}
              className={`p-4 rounded-lg border transition-colors ${
                source.enabled
                  ? "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800"
                  : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 opacity-60"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`p-2 rounded-lg ${
                      source.enabled
                        ? "bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400"
                        : "bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-medium text-slate-900 dark:text-white">{source.name}</h4>
                    <p className="text-sm text-slate-600 dark:text-slate-400">{source.description}</p>
                  </div>
                </div>

                <button
                  onClick={() => toggleSource(source.id)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    source.enabled ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      source.enabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 p-4 bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 rounded-lg">
        <h4 className="text-sm font-semibold text-yellow-900 dark:text-yellow-300 mb-1">
          Coming Soon
        </h4>
        <p className="text-xs text-yellow-800 dark:text-yellow-400">
          Advanced data source configuration will be available soon, including custom weights, API settings, and data refresh intervals.
        </p>
      </div>
    </div>
  );
}

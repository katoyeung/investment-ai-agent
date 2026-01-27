"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/Header";

interface BacktestStrategy {
  id: string;
  name: string;
  description: string;
  runs: Array<{
    id: string;
    finalCapital: number;
    totalReturnPercent: number;
    sharpeRatio: number;
    maxDrawdown: number;
    createdAt: string;
  }>;
}

export default function BacktestingPage() {
  const [strategies, setStrategies] = useState<BacktestStrategy[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTimeout(() => {
      setStrategies([
        {
          id: "1",
          name: "RSI Mean Reversion",
          description: "Buy when RSI < 30, sell when RSI > 70",
          runs: [
            {
              id: "r1",
              finalCapital: 115000,
              totalReturnPercent: 15,
              sharpeRatio: 1.2,
              maxDrawdown: 8.5,
              createdAt: new Date(Date.now() - 86400000).toISOString(),
            },
          ],
        },
        {
          id: "2",
          name: "MACD Crossover",
          description: "Buy when MACD crosses above signal",
          runs: [
            {
              id: "r2",
              finalCapital: 108000,
              totalReturnPercent: 8,
              sharpeRatio: 0.9,
              maxDrawdown: 12.3,
              createdAt: new Date(Date.now() - 172800000).toISOString(),
            },
          ],
        },
      ]);
      setLoading(false);
    }, 500);
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-lg">Loading backtests...</div>
      </div>
    );
  }

  return (
    <>
      <Header />
      <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-6">
        <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Backtesting</h1>
          <p className="text-slate-600 dark:text-slate-400">Test strategies on historical data</p>
        </div>
        <button className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">
          New Strategy
        </button>
      </header>

      <div className="space-y-4">
        {strategies.map((strategy) => (
          <div key={strategy.id} className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{strategy.name}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">{strategy.description}</p>
            </div>

            {strategy.runs.length > 0 && (
              <div>
                <p className="mb-3 text-sm font-medium text-gray-700">Latest Run</p>
                <div className="grid gap-4 md:grid-cols-4">
                  <div>
                    <p className="text-xs text-gray-500">Return</p>
                    <p
                      className={`text-lg font-bold ${
                        strategy.runs[0].totalReturnPercent >= 0 ? "text-green-600" : "text-red-600"
                      }`}
                    >
                      {strategy.runs[0].totalReturnPercent >= 0 ? "+" : ""}
                      {strategy.runs[0].totalReturnPercent}%
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Sharpe Ratio</p>
                    <p className="text-lg font-bold">{strategy.runs[0].sharpeRatio.toFixed(2)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Max Drawdown</p>
                    <p className="text-lg font-bold text-red-600">
                      {strategy.runs[0].maxDrawdown.toFixed(1)}%
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Final Capital</p>
                    <p className="text-lg font-bold">
                      ${strategy.runs[0].finalCapital.toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex gap-2">
              <button className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">
                View Details
              </button>
              <button className="rounded-lg border border-blue-600 px-4 py-2 text-sm text-blue-600 hover:bg-blue-50">
                Run Again
              </button>
            </div>
          </div>
        ))}
      </div>
    </main>
    </>
  );
}

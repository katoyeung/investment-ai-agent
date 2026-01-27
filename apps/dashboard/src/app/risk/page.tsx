"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/Header";

interface RiskMetrics {
  var95: number;
  var99: number;
  cvar95: number;
  maxDrawdown: number;
  maxDrawdownPercent: number;
  volatility: number;
}

interface RiskAlert {
  id: string;
  type: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  message: string;
  acknowledged: boolean;
  createdAt: string;
}

interface RiskSummary {
  metrics: RiskMetrics;
  limits: {
    maxPositionPct: number;
    maxSectorExposure: number;
    maxDrawdownThreshold: number;
  };
  alerts: RiskAlert[];
}

export default function RiskPage() {
  const [summary, setSummary] = useState<RiskSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTimeout(() => {
      setSummary({
        metrics: {
          var95: 2500,
          var99: 4200,
          cvar95: 3100,
          maxDrawdown: 8500,
          maxDrawdownPercent: 6.8,
          volatility: 0.15,
        },
        limits: {
          maxPositionPct: 10,
          maxSectorExposure: 30,
          maxDrawdownThreshold: 20,
        },
        alerts: [
          {
            id: "1",
            type: "HIGH_CORRELATION",
            severity: "MEDIUM",
            message: "High correlation (0.87) detected between BTC and ETH",
            acknowledged: false,
            createdAt: new Date().toISOString(),
          },
        ],
      });
      setLoading(false);
    }, 500);
  }, []);

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "CRITICAL":
        return "bg-red-100 text-red-800 border-red-300";
      case "HIGH":
        return "bg-orange-100 text-orange-800 border-orange-300";
      case "MEDIUM":
        return "bg-yellow-100 text-yellow-800 border-yellow-300";
      default:
        return "bg-gray-100 text-gray-800 border-gray-300";
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-lg">Loading risk metrics...</div>
      </div>
    );
  }

  return (
    <>
      <Header />
      <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-6">
        <header className="mb-6">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Risk Dashboard</h1>
        <p className="text-slate-600 dark:text-slate-400">Institutional-grade portfolio risk analysis</p>
      </header>

      {/* VaR Metrics */}
      <div className="mb-8 grid gap-4 md:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-600 dark:text-slate-400">VaR (95%)</p>
          <p className="text-2xl font-bold text-red-600">
            ${summary?.metrics.var95.toLocaleString()}
          </p>
          <p className="text-xs text-gray-500">Max daily loss at 95% confidence</p>
        </div>
        <div className="rounded-lg border bg-white p-6 shadow-sm">
          <p className="text-sm text-gray-600">VaR (99%)</p>
          <p className="text-2xl font-bold text-red-600">
            ${summary?.metrics.var99.toLocaleString()}
          </p>
          <p className="text-xs text-gray-500">Max daily loss at 99% confidence</p>
        </div>
        <div className="rounded-lg border bg-white p-6 shadow-sm">
          <p className="text-sm text-gray-600">CVaR (95%)</p>
          <p className="text-2xl font-bold text-red-600">
            ${summary?.metrics.cvar95.toLocaleString()}
          </p>
          <p className="text-xs text-gray-500">Expected shortfall</p>
        </div>
        <div className="rounded-lg border bg-white p-6 shadow-sm">
          <p className="text-sm text-gray-600">Volatility</p>
          <p className="text-2xl font-bold">{((summary?.metrics.volatility ?? 0) * 100).toFixed(1)}%</p>
          <p className="text-xs text-gray-500">Annualized</p>
        </div>
      </div>

      {/* Drawdown */}
      <div className="mb-8 rounded-lg border bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold">Drawdown Analysis</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="text-sm text-gray-600">Max Drawdown</p>
            <p className="text-2xl font-bold text-red-600">
              ${summary?.metrics.maxDrawdown.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Max Drawdown %</p>
            <p className="text-2xl font-bold text-red-600">
              {summary?.metrics.maxDrawdownPercent.toFixed(1)}%
            </p>
          </div>
        </div>
        <div className="mt-4">
          <div className="h-2 rounded-full bg-gray-200">
            <div
              className="h-2 rounded-full bg-red-500"
              style={{
                width: `${((summary?.metrics.maxDrawdownPercent ?? 0) / (summary?.limits.maxDrawdownThreshold ?? 1)) * 100}%`,
              }}
            />
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {(summary?.metrics.maxDrawdownPercent ?? 0).toFixed(1)}% of {summary?.limits.maxDrawdownThreshold ?? 0}% limit
          </p>
        </div>
      </div>

      {/* Risk Limits */}
      <div className="mb-8 rounded-lg border bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold">Risk Limits</h2>
        <div className="space-y-4">
          <div>
            <div className="mb-1 flex justify-between">
              <span className="text-sm text-gray-600">Max Position Size</span>
              <span className="text-sm font-medium">{summary?.limits.maxPositionPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-gray-200">
              <div className="h-2 rounded-full bg-blue-500" style={{ width: "35%" }} />
            </div>
          </div>
          <div>
            <div className="mb-1 flex justify-between">
              <span className="text-sm text-gray-600">Max Sector Exposure</span>
              <span className="text-sm font-medium">{summary?.limits.maxSectorExposure}%</span>
            </div>
            <div className="h-2 rounded-full bg-gray-200">
              <div className="h-2 rounded-full bg-blue-500" style={{ width: "22%" }} />
            </div>
          </div>
        </div>
      </div>

      {/* Alerts */}
      <div className="rounded-lg border bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold">Risk Alerts</h2>
        {summary?.alerts.length === 0 ? (
          <p className="text-gray-500">No active alerts</p>
        ) : (
          <div className="space-y-3">
            {summary?.alerts.map((alert) => (
              <div
                key={alert.id}
                className={`rounded-lg border p-4 ${getSeverityColor(alert.severity)}`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-medium">{alert.type.replace(/_/g, " ")}</p>
                    <p className="text-sm">{alert.message}</p>
                  </div>
                  <button className="rounded bg-white px-3 py-1 text-sm opacity-80 hover:opacity-100">
                    Acknowledge
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
    </>
  );
}

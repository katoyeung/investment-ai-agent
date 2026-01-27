"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import {
  FileText,
  Calendar,
  Clock,
  Zap,
  CheckCircle,
  XCircle,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Filter,
  TrendingUp,
} from "lucide-react";
import { getAccessToken } from "@/lib/auth/tokens";
import { Header } from "@/components/Header";

interface TokenUsage {
  prompt: number;
  completion: number;
  total: number;
}

interface Timing {
  start: string;
  end: string | null;
  durationMs: number | null;
}

interface LogEntry {
  id: string;
  requestId: string;
  taskType: string | null;
  provider: string;
  model: string;
  status: string;
  temperature: number | null;
  maxTokens: number | null;
  tokenUsage: TokenUsage;
  timing: Timing;
  inputMessages: Array<{ role: string; content: string }>;
  outputContent: string | null;
  errorMessage: string | null;
  metadata: Record<string, any> | null;
}

interface Statistics {
  overview: {
    totalCalls: number;
    successfulCalls: number;
    failedCalls: number;
    inProgressCalls: number;
    successRate: number;
  };
  tokens: {
    total: number;
    prompt: number;
    completion: number;
  };
  performance: {
    avgDurationMs: number;
  };
  byProvider: Record<string, { calls: number; tokens: number; avgDuration: number }>;
  byModel: Record<string, { calls: number; tokens: number }>;
  byTaskType: Record<string, { calls: number; tokens: number }>;
}

const ANALYSIS_API_URL = process.env.NEXT_PUBLIC_ANALYSIS_API_URL || "http://localhost:3003/api";

export default function LLMLogsPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [statistics, setStatistics] = useState<Statistics | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "SUCCESS" | "ERROR">("all");
  const [taskFilter, setTaskFilter] = useState<string>("all");

  useEffect(() => {
    fetchLogs();
    fetchStatistics();
  }, []);

  const fetchLogs = async () => {
    try {
      const token = getAccessToken();
      const response = await axios.get(`${ANALYSIS_API_URL}/llm/logs?limit=50`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setLogs(response.data);
    } catch (error: any) {
      console.error("Failed to fetch logs:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchStatistics = async () => {
    try {
      const token = getAccessToken();
      const response = await axios.get(`${ANALYSIS_API_URL}/llm/logs/statistics`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setStatistics(response.data);
    } catch (error: any) {
      console.error("Failed to fetch statistics:", error);
    }
  };

  const formatDuration = (ms: number | null) => {
    if (!ms) return "-";
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleString();
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case "ERROR":
        return <XCircle className="h-4 w-4 text-red-500" />;
      case "IN_PROGRESS":
        return <AlertCircle className="h-4 w-4 text-yellow-500" />;
      default:
        return null;
    }
  };

  const filteredLogs = logs.filter((log) => {
    if (filter !== "all" && log.status !== filter) return false;
    if (taskFilter !== "all" && log.taskType !== taskFilter) return false;
    return true;
  });

  const taskTypes = Array.from(new Set(logs.map((l) => l.taskType).filter((t): t is string => Boolean(t))));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <Header />
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-blue-600 text-white">
              <FileText className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
                LLM Call Logs
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Monitor all LLM API calls, token usage, and responses
              </p>
            </div>
          </div>
        </div>

        {/* Statistics Cards */}
        {statistics && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  Total Calls
                </span>
                <FileText className="h-5 w-5 text-blue-500" />
              </div>
              <div className="text-3xl font-bold text-slate-900 dark:text-white">
                {statistics.overview.totalCalls}
              </div>
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {statistics.overview.successfulCalls} successful, {statistics.overview.failedCalls} failed
              </div>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  Total Tokens
                </span>
                <Zap className="h-5 w-5 text-yellow-500" />
              </div>
              <div className="text-3xl font-bold text-slate-900 dark:text-white">
                {statistics.tokens.total.toLocaleString()}
              </div>
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {statistics.tokens.prompt.toLocaleString()} prompt + {statistics.tokens.completion.toLocaleString()} completion
              </div>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  Avg Duration
                </span>
                <Clock className="h-5 w-5 text-purple-500" />
              </div>
              <div className="text-3xl font-bold text-slate-900 dark:text-white">
                {formatDuration(statistics.performance.avgDurationMs)}
              </div>
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Per API call
              </div>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  Success Rate
                </span>
                <TrendingUp className="h-5 w-5 text-green-500" />
              </div>
              <div className="text-3xl font-bold text-slate-900 dark:text-white">
                {statistics.overview.successRate.toFixed(1)}%
              </div>
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Reliability rate
              </div>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm border border-slate-200 dark:border-slate-700 mb-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-slate-500" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Filters:
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setFilter("all")}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  filter === "all"
                    ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600"
                }`}
              >
                All
              </button>
              <button
                onClick={() => setFilter("SUCCESS")}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  filter === "SUCCESS"
                    ? "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600"
                }`}
              >
                Success
              </button>
              <button
                onClick={() => setFilter("ERROR")}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  filter === "ERROR"
                    ? "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600"
                }`}
              >
                Errors
              </button>
            </div>

            {taskTypes.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={taskFilter}
                  onChange={(e) => setTaskFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg text-sm font-medium bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600 border-0"
                >
                  <option value="all">All Tasks</option>
                  {taskTypes.map((task) => (
                    <option key={task} value={task}>
                      {task}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              onClick={() => {
                fetchLogs();
                fetchStatistics();
              }}
              className="ml-auto px-4 py-1.5 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              Refresh
            </button>
          </div>
        </div>

        {/* Logs List */}
        <div className="space-y-4">
          {loading ? (
            <div className="text-center py-12 text-slate-600 dark:text-slate-400">
              Loading logs...
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="text-center py-12 text-slate-600 dark:text-slate-400">
              No logs found. Start scanning for ideas to see LLM activity.
            </div>
          ) : (
            filteredLogs.map((log) => (
              <div
                key={log.id}
                className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden"
              >
                {/* Log Header */}
                <div
                  className="p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors"
                  onClick={() =>
                    setExpandedLog(expandedLog === log.id ? null : log.id)
                  }
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 flex-1">
                      {getStatusIcon(log.status)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {log.model}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            via {log.provider}
                          </span>
                          {log.taskType && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                              {log.taskType}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                          {formatDate(log.timing.start)}
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-sm">
                          <div className="flex items-center gap-1">
                            <Zap className="h-3 w-3 text-yellow-500" />
                            <span className="text-slate-600 dark:text-slate-400">
                              {log.tokenUsage.total.toLocaleString()} tokens
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3 text-purple-500" />
                            <span className="text-slate-600 dark:text-slate-400">
                              {formatDuration(log.timing.durationMs)}
                            </span>
                          </div>
                          {log.metadata?.symbol && (
                            <div className="flex items-center gap-1">
                              <span className="text-slate-600 dark:text-slate-400">
                                Symbol: {log.metadata.symbol}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    {expandedLog === log.id ? (
                      <ChevronUp className="h-5 w-5 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-slate-400" />
                    )}
                  </div>
                </div>

                {/* Expanded Details */}
                {expandedLog === log.id && (
                  <div className="border-t border-slate-200 dark:border-slate-700 p-4 space-y-4">
                    {/* Input Messages */}
                    <div>
                      <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
                        Input Messages:
                      </h4>
                      <div className="space-y-2">
                        {log.inputMessages.map((msg, idx) => (
                          <div
                            key={idx}
                            className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3"
                          >
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                              {msg.role}
                            </div>
                            <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
                              {msg.content}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Output Content */}
                    {log.outputContent && (
                      <div>
                        <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
                          Output:
                        </h4>
                        <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-3">
                          <pre className="text-sm text-green-900 dark:text-green-300 whitespace-pre-wrap break-words">
                            {log.outputContent}
                          </pre>
                        </div>
                      </div>
                    )}

                    {/* Error Message */}
                    {log.errorMessage && (
                      <div>
                        <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
                          Error:
                        </h4>
                        <div className="bg-red-50 dark:bg-red-900/20 rounded-lg p-3">
                          <div className="text-sm text-red-900 dark:text-red-300 whitespace-pre-wrap">
                            {log.errorMessage}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Token Usage Details */}
                    <div className="grid grid-cols-3 gap-4 text-sm">
                      <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3">
                        <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Prompt Tokens
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {log.tokenUsage.prompt.toLocaleString()}
                        </div>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3">
                        <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Completion Tokens
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {log.tokenUsage.completion.toLocaleString()}
                        </div>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-3">
                        <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Total Tokens
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {log.tokenUsage.total.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {/* Request ID */}
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Request ID: {log.requestId}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

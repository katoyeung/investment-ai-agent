"use client";

import { useState, useEffect } from "react";
import { Plus, Trash2, Check, X, Loader2 } from "lucide-react";
import { ModelAutocomplete } from "@/components/ModelAutocomplete";

const ANALYSIS_API_URL = process.env.NEXT_PUBLIC_ANALYSIS_API_URL || "http://localhost:3003/api";

interface TaskRouting {
  taskType: string;
  preferredModelId: string;
  fallbackModelId?: string;
  priority: number;
  enabled: boolean;
  providerName?: string;
}

interface Provider {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
}

const TASK_TYPES = [
  { value: "idea_generation", label: "Idea Generation", description: "Generate new investment ideas" },
  { value: "technical_analysis", label: "Technical Analysis", description: "Analyze technical indicators" },
  { value: "sentiment_analysis", label: "Sentiment Analysis", description: "Analyze market sentiment" },
  { value: "risk_assessment", label: "Risk Assessment", description: "Assess portfolio risk" },
];

export function TaskRoutingTab() {
  const [routings, setRoutings] = useState<TaskRouting[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>("");
  const [editing, setEditing] = useState<string | null>(null);
  const [newRouting, setNewRouting] = useState<Partial<TaskRouting>>({
    taskType: "",
    providerName: "",
    priority: 1,
    enabled: true,
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");

      const [routingRes, providersRes] = await Promise.all([
        fetch(`${ANALYSIS_API_URL}/llm/config/task-routing`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
        fetch(`${ANALYSIS_API_URL}/llm/config/providers`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
      ]);

      if (routingRes.ok && providersRes.ok) {
        const [routingData, providersData] = await Promise.all([
          routingRes.json(),
          providersRes.json(),
        ]);

        setRoutings(routingData);
        setProviders(providersData);
      }
    } catch (err) {
      console.error("Failed to load task routing:", err);
      setError("Failed to load task routing configuration");
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    try {
      setSaving(true);
      setError("");

      const token = localStorage.getItem("token");
      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/task-routing`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(newRouting),
      });

      if (response.ok) {
        await loadData();
        setNewRouting({ taskType: "", providerName: "", priority: 1, enabled: true });
      } else {
        const err = await response.json();
        setError(err.message || "Failed to create task routing");
      }
    } catch (err) {
      console.error("Failed to create task routing:", err);
      setError("Failed to create task routing");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (taskType: string, data: Partial<TaskRouting>) => {
    try {
      setSaving(true);
      setError("");

      const token = localStorage.getItem("token");
      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/task-routing/${taskType}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(data),
      });

      if (response.ok) {
        await loadData();
        setEditing(null);
      } else {
        const err = await response.json();
        setError(err.message || "Failed to update task routing");
      }
    } catch (err) {
      console.error("Failed to update task routing:", err);
      setError("Failed to update task routing");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (taskType: string) => {
    if (!confirm("Are you sure you want to delete this task routing?")) return;

    try {
      setSaving(true);
      setError("");

      const token = localStorage.getItem("token");
      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/task-routing/${taskType}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (response.ok) {
        await loadData();
      } else {
        const err = await response.json();
        setError(err.message || "Failed to delete task routing");
      }
    } catch (err) {
      console.error("Failed to delete task routing:", err);
      setError("Failed to delete task routing");
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (taskType: string, providerName: string, modelName: string) => {
    try {
      setSaving(true);
      setError("");

      const token = localStorage.getItem("token");
      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/task-routing/${taskType}/set-default`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ providerName, modelName }),
      });

      if (response.ok) {
        await loadData();
      } else {
        const err = await response.json();
        setError(err.message || "Failed to set default routing");
      }
    } catch (err) {
      console.error("Failed to set default routing:", err);
      setError("Failed to set default routing");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Error Message */}
      {error && (
        <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg text-red-800 dark:text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Existing Routings */}
      <div className="space-y-4 mb-8">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Current Task Routing</h3>

        {routings.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400 text-sm py-4">
            No task routing configured. Add your first routing below.
          </p>
        ) : (
          <div className="space-y-3">
            {routings.map((routing) => {
              const taskInfo = TASK_TYPES.find((t) => t.value === routing.taskType);
              const isEditing = editing === routing.taskType;

              return (
                <div
                  key={routing.taskType}
                  className="p-4 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-900 dark:text-white">
                          {taskInfo?.label || routing.taskType}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setEditing(null)}
                            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            disabled={saving}
                          >
                            <X className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleUpdate(routing.taskType, { enabled: !routing.enabled })}
                            className="p-1 text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300"
                            disabled={saving}
                          >
                            <Check className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Provider
                          </label>
                          <select
                            value={providers.find((p) => routing.preferredModelId.includes(p.name))?.name || ""}
                            onChange={(e) =>
                              handleUpdate(routing.taskType, {
                                providerName: e.target.value,
                              } as any)
                            }
                            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            disabled={saving}
                          >
                            <option value="">Select provider...</option>
                            {providers.map((provider) => (
                              <option key={provider.id} value={provider.name}>
                                {provider.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Priority
                          </label>
                          <input
                            type="number"
                            value={routing.priority}
                            onChange={(e) =>
                              handleUpdate(routing.taskType, { priority: parseInt(e.target.value) })
                            }
                            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            disabled={saving}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {taskInfo?.label || routing.taskType}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                              routing.enabled
                                ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
                                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                            }`}
                          >
                            {routing.enabled ? "Enabled" : "Disabled"}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Priority: {routing.priority}
                          </span>
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                          Model: {routing.preferredModelId}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setEditing(routing.taskType)}
                          className="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                          disabled={saving}
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(routing.taskType)}
                          className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                          disabled={saving}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add New Routing */}
      <div className="border-t border-slate-200 dark:border-slate-700 pt-6">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Add Task Routing</h3>

        <div className="grid grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Task Type
            </label>
            <select
              value={newRouting.taskType}
              onChange={(e) => setNewRouting({ ...newRouting, taskType: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            >
              <option value="">Select task...</option>
              {TASK_TYPES.map((task) => (
                <option key={task.value} value={task.value}>
                  {task.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Provider
            </label>
            <select
              value={newRouting.providerName || ""}
              onChange={(e) => setNewRouting({ ...newRouting, providerName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            >
              <option value="">Select provider...</option>
              {providers.map((provider) => (
                <option key={provider.id} value={provider.name}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Model
            </label>
            {newRouting.providerName ? (
              <ModelAutocomplete
                providerName={newRouting.providerName}
                value={newRouting.preferredModelId}
                onChange={(modelName) => setNewRouting({ ...newRouting, preferredModelId: modelName })}
                placeholder="Select a model..."
                className="w-full"
              />
            ) : (
              <input
                type="text"
                disabled
                placeholder="Select provider first"
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed"
              />
            )}
          </div>

          <div className="flex items-end">
            <button
              onClick={handleCreate}
              disabled={saving || !newRouting.taskType || !newRouting.providerName || !newRouting.preferredModelId}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Add Routing
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

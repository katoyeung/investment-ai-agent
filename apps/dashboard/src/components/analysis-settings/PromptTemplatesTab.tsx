"use client";

import { useState, useEffect } from "react";
import { Plus, Edit, Trash2, Save, X, Loader2, Eye, EyeOff, Check } from "lucide-react";

const ANALYSIS_API_URL = process.env.NEXT_PUBLIC_ANALYSIS_API_URL || "http://localhost:3003/api";

interface PromptTemplate {
  id: string;
  name: string;
  taskType: string | null;
  version: string;
  description: string | null;
  systemPrompt: string;
  userPromptTemplate: string;
  jsonSchema: any;
  variables: any;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_PROMPTS = {
  idea_generation: {
    name: "Investment Idea Generation",
    description: "Generate new investment ideas based on market analysis",
    systemPrompt: `You are an expert investment analyst and trading strategist. Your role is to analyze market data and generate actionable investment ideas.

Consider:
- Market trends and momentum
- Technical indicators and patterns
- Risk/reward ratios
- Entry and exit points
- Position sizing recommendations

Always provide clear reasoning behind your recommendations and quantify potential risks.`,
    userPromptTemplate: `Based on the following market data for {symbol}:

{market_data}

Technical Indicators:
{technical_indicators}

Please analyze this asset and provide:
1. A clear investment recommendation (BUY/SELL/HOLD)
2. Entry price targets
3. Stop-loss levels
4. Profit targets
5. Risk/reward ratio
6. Reasoning behind your decision

Format your response as structured JSON.`,
    variables: ["symbol", "market_data", "technical_indicators"],
  },
};

export function PromptTemplatesTab() {
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>("");
  const [editing, setEditing] = useState<string | null>(null);
  const [showSystem, setShowSystem] = useState<Record<string, boolean>>({});
  const [showUser, setShowUser] = useState<Record<string, boolean>>({});
  const [showJsonSchema, setShowJsonSchema] = useState<Record<string, boolean>>({});
  const [editData, setEditData] = useState<Partial<PromptTemplate>>({});

  useEffect(() => {
    loadPrompts();
  }, []);

  const loadPrompts = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");

      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/prompts`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (response.ok) {
        const data = await response.json();
        setPrompts(data);
      }
    } catch (err) {
      console.error("Failed to load prompts:", err);
      setError("Failed to load prompt templates");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDefault = async (taskType: string) => {
    try {
      setSaving(true);
      setError("");

      const prompt = DEFAULT_PROMPTS[taskType as keyof typeof DEFAULT_PROMPTS];
      if (!prompt) return;

      const token = localStorage.getItem("token");
      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/prompts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: prompt.name,
          taskType,
          version: "1.0",
          description: prompt.description,
          systemPrompt: prompt.systemPrompt,
          userPromptTemplate: prompt.userPromptTemplate,
          variables: prompt.variables,
          isActive: true,
        }),
      });

      if (response.ok) {
        await loadPrompts();
      } else {
        const err = await response.json();
        setError(err.message || "Failed to create prompt");
      }
    } catch (err) {
      console.error("Failed to create prompt:", err);
      setError("Failed to create prompt template");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (id: string) => {
    try {
      setSaving(true);
      setError("");

      const token = localStorage.getItem("token");
      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/prompts/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(editData),
      });

      if (response.ok) {
        await loadPrompts();
        setEditing(null);
        setEditData({});
      } else {
        const err = await response.json();
        setError(err.message || "Failed to update prompt");
      }
    } catch (err) {
      console.error("Failed to update prompt:", err);
      setError("Failed to update prompt template");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this prompt template?")) return;

    try {
      setSaving(true);
      setError("");

      const token = localStorage.getItem("token");
      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/prompts/${id}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (response.ok) {
        await loadPrompts();
      } else {
        const err = await response.json();
        setError(err.message || "Failed to delete prompt");
      }
    } catch (err) {
      console.error("Failed to delete prompt:", err);
      setError("Failed to delete prompt template");
    } finally {
      setSaving(false);
    }
  };

  const handleActivate = async (id: string) => {
    try {
      setSaving(true);
      setError("");

      const token = localStorage.getItem("token");
      const response = await fetch(`${ANALYSIS_API_URL}/llm/config/prompts/${id}/activate`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (response.ok) {
        await loadPrompts();
      } else {
        const err = await response.json();
        setError(err.message || "Failed to activate prompt");
      }
    } catch (err) {
      console.error("Failed to activate prompt:", err);
      setError("Failed to activate prompt template");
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

      {/* Add Default Prompts */}
      <div className="mb-8 p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg">
        <h3 className="text-sm font-semibold text-blue-900 dark:text-blue-300 mb-2">Quick Start</h3>
        <p className="text-xs text-blue-700 dark:text-blue-400 mb-3">
          Create default prompt templates for common tasks
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => handleCreateDefault("idea_generation")}
            disabled={saving}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
          >
            Add Idea Generation Prompt
          </button>
        </div>
      </div>

      {/* Prompt List */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
          Prompt Templates ({prompts.length})
        </h3>

        {prompts.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-slate-500 dark:text-slate-400 mb-4">
              No prompt templates yet. Create a default template to get started.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {prompts.map((prompt) => {
              const isEditing = editing === prompt.id;

              return (
                <div
                  key={prompt.id}
                  className="p-4 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  {isEditing ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <input
                          type="text"
                          value={editData.name || prompt.name}
                          onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                          className="text-lg font-semibold bg-transparent border-b border-slate-300 dark:border-slate-600 focus:border-blue-500 outline-none text-slate-900 dark:text-white flex-1"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleUpdate(prompt.id)}
                            disabled={saving}
                            className="p-2 text-green-600 hover:text-green-700 dark:text-green-400"
                          >
                            <Save className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => {
                              setEditing(null);
                              setEditData({});
                            }}
                            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Description
                        </label>
                        <input
                          type="text"
                          value={editData.description || prompt.description || ""}
                          onChange={(e) => setEditData({ ...editData, description: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            System Prompt
                          </label>
                          <button
                            onClick={() => setShowSystem({ ...showSystem, [prompt.id]: !showSystem[prompt.id] })}
                            className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400"
                          >
                            {showSystem[prompt.id] ? <EyeOff className="h-3 w-3 inline" /> : <Eye className="h-3 w-3 inline" />}{" "}
                            {showSystem[prompt.id] ? "Hide" : "Show"}
                          </button>
                        </div>
                        {showSystem[prompt.id] && (
                          <textarea
                            value={editData.systemPrompt || prompt.systemPrompt}
                            onChange={(e) => setEditData({ ...editData, systemPrompt: e.target.value })}
                            rows={6}
                            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                          />
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            User Prompt Template
                          </label>
                          <button
                            onClick={() => setShowUser({ ...showUser, [prompt.id]: !showUser[prompt.id] })}
                            className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400"
                          >
                            {showUser[prompt.id] ? <EyeOff className="h-3 w-3 inline" /> : <Eye className="h-3 w-3 inline" />}{" "}
                            {showUser[prompt.id] ? "Hide" : "Show"}
                          </button>
                        </div>
                        {showUser[prompt.id] && (
                          <textarea
                            value={editData.userPromptTemplate || prompt.userPromptTemplate}
                            onChange={(e) => setEditData({ ...editData, userPromptTemplate: e.target.value })}
                            rows={6}
                            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                          />
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            JSON Schema (for structured output)
                          </label>
                          <button
                            onClick={() => setShowJsonSchema({ ...showJsonSchema, [prompt.id]: !showJsonSchema[prompt.id] })}
                            className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400"
                          >
                            {showJsonSchema[prompt.id] ? <EyeOff className="h-3 w-3 inline" /> : <Eye className="h-3 w-3 inline" />}{" "}
                            {showJsonSchema[prompt.id] ? "Hide" : "Show"}
                          </button>
                        </div>
                        {showJsonSchema[prompt.id] && (
                          <div>
                            <textarea
                              value={editData.jsonSchema ? JSON.stringify(editData.jsonSchema, null, 2) : (prompt.jsonSchema ? JSON.stringify(prompt.jsonSchema, null, 2) : "")}
                              onChange={(e) => {
                                try {
                                  const parsed = JSON.parse(e.target.value);
                                  setEditData({ ...editData, jsonSchema: parsed });
                                } catch {
                                  // Invalid JSON, just store the string
                                  setEditData({ ...editData, jsonSchema: e.target.value });
                                }
                              }}
                              rows={10}
                              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                              placeholder='{"type": "object", "properties": {...}}'
                            />
                            <p className="text-xs text-slate-500 mt-1">
                              JSON Schema for structured LLM output (optional)
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-slate-900 dark:text-white">{prompt.name}</h4>
                            {prompt.isActive && (
                              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">
                                Active
                              </span>
                            )}
                            {prompt.taskType && (
                              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400">
                                {prompt.taskType}
                              </span>
                            )}
                          </div>
                          {prompt.description && (
                            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{prompt.description}</p>
                          )}
                          <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
                            Version {prompt.version} • Variables: {Array.isArray(prompt.variables) ? prompt.variables.join(", ") : "None"}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          {!prompt.isActive && (
                            <button
                              onClick={() => handleActivate(prompt.id)}
                              disabled={saving}
                              className="p-2 text-green-600 hover:text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-950/30 rounded-lg transition-colors"
                              title="Activate"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setEditing(prompt.id);
                              setEditData({});
                            }}
                            disabled={saving}
                            className="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                            title="Edit"
                          >
                            <Edit className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(prompt.id)}
                            disabled={saving}
                            className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 space-y-2">
                        <div>
                          <button
                            onClick={() => setShowSystem({ ...showSystem, [prompt.id]: !showSystem[prompt.id] })}
                            className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                          >
                            System Prompt {showSystem[prompt.id] ? "▼" : "▶"}
                          </button>
                          {showSystem[prompt.id] && (
                            <pre className="mt-1 p-3 bg-slate-900 dark:bg-slate-950 text-slate-100 text-xs rounded-lg overflow-x-auto">
                              {prompt.systemPrompt.substring(0, 200)}
                              {prompt.systemPrompt.length > 200 && "..."}
                            </pre>
                          )}
                        </div>
                        {prompt.jsonSchema && (
                          <div>
                            <button
                              onClick={() => setShowJsonSchema({ ...showJsonSchema, [prompt.id]: !showJsonSchema[prompt.id] })}
                              className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                            >
                              JSON Schema {showJsonSchema[prompt.id] ? "▼" : "▶"}
                            </button>
                            {showJsonSchema[prompt.id] && (
                              <pre className="mt-1 p-3 bg-slate-900 dark:bg-slate-950 text-slate-100 text-xs rounded-lg overflow-x-auto">
                                {JSON.stringify(prompt.jsonSchema, null, 2).substring(0, 500)}
                                {JSON.stringify(prompt.jsonSchema, null, 2).length > 500 && "..."}
                              </pre>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

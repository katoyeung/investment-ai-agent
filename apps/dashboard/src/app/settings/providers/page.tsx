"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Header } from "@/components/Header";
import { ModelAutocomplete } from "@/components/ModelAutocomplete";
import axios from "axios";
import { getAccessToken } from "@/lib/auth/tokens";

interface LLMProvider {
  id: string;
  name: string;
  type: string;
  apiEndpoint: string;
  authConfig: {
    apiKey?: string;
    baseURL?: string;
  };
  isActive: boolean;
  rateLimitRpm: number;
  modelSource: string;
  customModels?: any[];
  officialModelsApi?: string;
}

interface LLMModel {
  id: string;
  providerId: string;
  modelName: string;
  contextWindow: number;
  inputCostPer1k: number;
  outputCostPer1k: number;
  capabilities: {
    streaming: boolean;
    functionCalling: boolean;
    vision: boolean;
  };
  isAvailable: boolean;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3007";
const ANALYSIS_API_URL = process.env.NEXT_PUBLIC_ANALYSIS_API_URL || "http://localhost:3003/api";

export default function ProvidersPage() {
  const [providers, setProviders] = useState<LLMProvider[]>([]);
  const [models, setModels] = useState<LLMModel[]>([]);
  const [openRouterModels, setOpenRouterModels] = useState<any[]>([]);
  const [loadingOpenRouter, setLoadingOpenRouter] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedProvider, setSelectedProvider] = useState<LLMProvider | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [selectedTestModel, setSelectedTestModel] = useState<string>('');

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    type: "openai",
    apiEndpoint: "",
    apiKey: "",
    isActive: true,
    rateLimitRpm: 500,
    modelSource: "DATABASE",
    customModels: "",
    officialModelsApi: "",
  });

  useEffect(() => {
    fetchProviders();
    fetchModels();
  }, []);

  const fetchOpenRouterModels = async () => {
    setLoadingOpenRouter(true);
    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await axios.get(`${ANALYSIS_API_URL}/llm/models/openrouter`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setOpenRouterModels(response.data);
    } catch (error: any) {
      console.error("Failed to fetch OpenRouter models:", error);
    } finally {
      setLoadingOpenRouter(false);
    }
  };

  const fetchProviders = async () => {
    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await axios.get(`${ANALYSIS_API_URL}/llm/config/providers`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setProviders(response.data);

      // Check if OpenRouter provider exists and fetch its models
      const hasOpenRouter = response.data.some((p: LLMProvider) => p.name === 'openrouter');
      if (hasOpenRouter) {
        fetchOpenRouterModels();
      }
    } catch (error: any) {
      console.error("Failed to fetch providers:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchModels = async () => {
    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await axios.get(`${ANALYSIS_API_URL}/llm/models`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setModels(response.data);
    } catch (error: any) {
      console.error("Failed to fetch models:", error);
    }
  };

  const handleTestProvider = async (provider: LLMProvider, modelId?: string) => {
    setTestingProvider(provider.id);
    setTestResult(null);

    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }

      const url = modelId
        ? `${ANALYSIS_API_URL}/llm/config/providers/${provider.id}/test?modelId=${encodeURIComponent(modelId)}`
        : `${ANALYSIS_API_URL}/llm/config/providers/${provider.id}/test`;

      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.data.success) {
        setTestResult({
          success: true,
          message: `✅ ${response.data.message}${response.data.testModel ? ` (tested with ${response.data.testModel})` : ''}`
        });
      } else {
        setTestResult({ success: false, message: `❌ ${response.data.message}` });
      }
    } catch (error: any) {
      const errorMsg = error.response?.data?.message || error.message || "Connection failed";
      setTestResult({ success: false, message: `❌ Error: ${errorMsg}` });
    } finally {
      setTestingProvider(null);
    }
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }

      // Parse custom models JSON if provided
      let customModelsParsed = null;
      if (formData.customModels.trim()) {
        try {
          customModelsParsed = JSON.parse(formData.customModels);
          if (!Array.isArray(customModelsParsed)) {
            throw new Error("Custom models must be an array");
          }
        } catch (error: any) {
          alert(`Invalid custom models JSON: ${error.message}`);
          return;
        }
      }

      const providerData = {
        name: formData.name,
        type: formData.type,
        apiEndpoint: formData.apiEndpoint,
        apiKey: formData.apiKey,
        isActive: formData.isActive,
        rateLimitRpm: formData.rateLimitRpm,
        modelSource: formData.modelSource,
        customModels: customModelsParsed,
        officialModelsApi: formData.officialModelsApi || undefined,
      };

      if (selectedProvider) {
        // Update existing provider
        await axios.put(
          `${ANALYSIS_API_URL}/llm/config/providers/${selectedProvider.id}`,
          providerData,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        alert("Provider updated successfully!");
      } else {
        // Create new provider
        await axios.post(
          `${ANALYSIS_API_URL}/llm/config/providers`,
          providerData,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        alert("Provider created successfully!");
      }

      setShowAddModal(false);
      setShowEditModal(false);
      setSelectedProvider(null);
      fetchProviders();
    } catch (error: any) {
      console.error("Failed to save provider:", error);
      alert(error.response?.data?.message || "Failed to save provider");
    }
  };

  const openEditModal = (provider: LLMProvider) => {
    setSelectedProvider(provider);
    setFormData({
      name: provider.name,
      type: provider.type,
      apiEndpoint: provider.apiEndpoint,
      apiKey: provider.authConfig.apiKey || "",
      isActive: provider.isActive,
      rateLimitRpm: provider.rateLimitRpm,
      modelSource: provider.modelSource || "DATABASE",
      customModels: provider.customModels ? JSON.stringify(provider.customModels, null, 2) : "",
      officialModelsApi: provider.officialModelsApi || "",
    });
    setShowEditModal(true);
  };

  const handleDeleteProvider = async (provider: LLMProvider) => {
    if (!confirm(`Are you sure you want to delete the provider "${provider.name}"?`)) {
      return;
    }

    try {
      const token = getAccessToken();
      if (!token) {
        alert("Please log in first");
        return;
      }

      await axios.delete(
        `${ANALYSIS_API_URL}/llm/config/providers/${provider.id}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      alert("Provider deleted successfully!");
      fetchProviders();
    } catch (error: any) {
      console.error("Failed to delete provider:", error);
      alert(error.response?.data?.message || "Failed to delete provider");
    }
  };

  const getModelsForProvider = (provider: LLMProvider) => {
    if (provider.name === 'openrouter') {
      return openRouterModels.slice(0, 20); // Show first 20 models
    }
    return models.filter(m => m.providerId === provider.id);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
        <Header />
        <main className="max-w-7xl mx-auto px-4 py-8">
          <div className="text-center">Loading...</div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <Header />
      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* Settings Navigation */}
        <div className="mb-6 flex items-center gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <Link
            href="/settings/brokers"
            className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            ← Settings
          </Link>
          <div className="flex gap-4">
            <Link
              href="/settings/brokers"
              className={`text-sm font-medium ${
                false
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              Brokers
            </Link>
            <span className="text-slate-400">/</span>
            <Link
              href="/settings/providers"
              className={`text-sm font-medium ${
                true
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              AI Providers
            </Link>
          </div>
        </div>

        <div className="mb-6">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
            AI Providers
          </h1>
          <p className="text-slate-600 dark:text-slate-400">
            Manage your LLM provider credentials and settings
          </p>
        </div>

        {/* Add Provider Button */}
        <div className="mb-6">
          <button
            onClick={() => setShowAddModal(true)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
          >
            + Add Provider
          </button>
        </div>

        {/* Providers List */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {providers.map((provider) => {
            const providerModels = getModelsForProvider(provider);
            const isTesting = testingProvider === provider.id;

            return (
              <div
                key={provider.id}
                className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {provider.name.toUpperCase()}
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Type: {provider.type}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-1 text-xs font-medium ${
                      provider.isActive
                        ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                        : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300"
                    }`}
                  >
                    {provider.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="mb-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Endpoint:</span>
                    <span className="text-slate-900 dark:text-white font-mono text-xs">
                      {provider.apiEndpoint.replace("https://", "")}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Models:</span>
                    <span className="text-slate-900 dark:text-white">
                      {providerModels.length} available
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">API Key:</span>
                    <span className="text-slate-900 dark:text-white font-mono">
                      {(provider.authConfig as any)?.hasKey
                        ? "Set (hidden)"
                        : provider.authConfig.apiKey
                        ? `${provider.authConfig.apiKey.slice(0, 8)}...`
                        : "Not set"}
                    </span>
                  </div>
                </div>

                {/* Models List */}
                {provider.name === 'openrouter' && (
                  <div className="mb-4 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        Available Models ({openRouterModels.length} total):
                      </p>
                      <button
                        onClick={fetchOpenRouterModels}
                        disabled={loadingOpenRouter}
                        className="text-xs rounded border border-slate-300 bg-white px-2 py-1 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50"
                        title="Refresh models from OpenRouter API"
                      >
                        {loadingOpenRouter ? "..." : "↻"}
                      </button>
                    </div>
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {providerModels.slice(0, 5).map((model) => (
                        <div key={model.id} className="text-xs text-slate-700 dark:text-slate-300">
                          • {model.name || model.modelName}
                        </div>
                      ))}
                      {openRouterModels.length > 5 && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          +{openRouterModels.length - 5} more
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {provider.name !== 'openrouter' && providerModels.length > 0 && (
                  <div className="mb-4 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                    <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Available Models:
                    </p>
                    <div className="space-y-1">
                      {providerModels.slice(0, 3).map((model) => (
                        <div key={model.id} className="text-xs text-slate-700 dark:text-slate-300">
                          • {model.modelName}
                        </div>
                      ))}
                      {providerModels.length > 3 && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          +{providerModels.length - 3} more
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Test Result */}
                {testResult && selectedProvider?.id === provider.id && (
                  <div
                    className={`mb-4 rounded-lg p-3 text-sm ${
                      testResult.success
                        ? "bg-green-50 text-green-800 dark:bg-green-900 dark:text-green-200"
                        : "bg-red-50 text-red-800 dark:bg-red-900 dark:text-red-200"
                    }`}
                  >
                    {testResult.message}
                  </div>
                )}

                {/* Actions */}
                <div className="space-y-2">
                  {/* Model Selector for Testing */}
                  <ModelAutocomplete
                    providerName={provider.name}
                    value={selectedTestModel}
                    onChange={(modelId) => setSelectedTestModel(modelId)}
                    placeholder="Select model to test (optional)"
                    className="w-full"
                  />

                  {/* Action Buttons */}
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setSelectedProvider(provider);
                        handleTestProvider(provider, selectedTestModel || undefined);
                      }}
                      disabled={isTesting}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 disabled:opacity-50"
                    >
                      {isTesting ? "Testing..." : "Test"}
                    </button>
                    <button
                      onClick={() => openEditModal(provider)}
                      className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDeleteProvider(provider)}
                      className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-900 dark:text-red-200 dark:hover:bg-red-800"
                      title="Delete provider"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Next Steps */}
        <div className="mt-8 rounded-lg bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200 dark:border-blue-800 p-6">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
            Next Steps: Configure AI Analysis
          </h3>
          <p className="text-sm text-slate-700 dark:text-slate-300 mb-4">
            Now that you've configured your LLM providers, set up how they're used for analysis and idea generation.
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href="/settings/analysis"
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Configure Task Routing →
            </a>
            <a
              href="/settings/analysis"
              className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium rounded-lg transition-colors"
            >
              Edit Prompts →
            </a>
            <a
              href="/ideas"
              className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium rounded-lg transition-colors"
            >
              Generate Ideas →
            </a>
          </div>
        </div>

        {/* Add/Edit Modal */}
        {(showAddModal || showEditModal) && (
          <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50">
            <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-slate-900">
              <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-white">
                {showEditModal ? "Edit Provider" : "Add Provider"}
              </h2>

              <form onSubmit={handleSaveProvider} className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Provider Name
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Provider Type
                  </label>
                  <select
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="openai">OpenAI-compatible (GLM, etc.)</option>
                    <option value="anthropic">Anthropic (Claude)</option>
                    <option value="ollama">Ollama (Local)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    API Endpoint
                  </label>
                  <input
                    type="text"
                    value={formData.apiEndpoint}
                    onChange={(e) => setFormData({ ...formData, apiEndpoint: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    API Key
                  </label>
                  <input
                    type="password"
                    value={formData.apiKey}
                    onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
                    placeholder="Enter your API key"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Rate Limit (requests/minute)
                  </label>
                  <input
                    type="number"
                    value={formData.rateLimitRpm}
                    onChange={(e) => setFormData({ ...formData, rateLimitRpm: parseInt(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Model Source
                  </label>
                  <select
                    value={formData.modelSource}
                    onChange={(e) => setFormData({ ...formData, modelSource: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="DATABASE">Database (Stored Models)</option>
                    <option value="CUSTOM">Custom (Manual List)</option>
                    <option value="OFFICIAL_API">Official API (Auto-fetch)</option>
                  </select>
                </div>

                {formData.modelSource === "OFFICIAL_API" && (
                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                      Official Models API URL
                    </label>
                    <input
                      type="text"
                      value={formData.officialModelsApi}
                      onChange={(e) => setFormData({ ...formData, officialModelsApi: e.target.value })}
                      placeholder="https://openrouter.ai/api/v1/models"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                )}

                {formData.modelSource === "CUSTOM" && (
                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                      Custom Models (JSON)
                    </label>
                    <textarea
                      value={formData.customModels}
                      onChange={(e) => setFormData({ ...formData, customModels: e.target.value })}
                      placeholder='[{"id":"gpt-4","name":"GPT-4","contextLength":8192}]'
                      rows={4}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white font-mono text-sm"
                    />
                  </div>
                )}

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="isActive" className="ml-2 text-sm text-slate-700 dark:text-slate-300">
                    Active
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddModal(false);
                      setShowEditModal(false);
                      setSelectedProvider(null);
                    }}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
                  >
                    Save
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

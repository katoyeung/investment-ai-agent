"use client";

import { useState, useEffect } from "react";
import { Header } from "@/components/Header";
import { Settings, Brain, Zap, Database, Sliders, Save } from "lucide-react";
import { TaskRoutingTab } from "@/components/analysis-settings/TaskRoutingTab";
import { PromptTemplatesTab } from "@/components/analysis-settings/PromptTemplatesTab";
import { DataSourcesTab } from "@/components/analysis-settings/DataSourcesTab";
import { ModelParametersTab } from "@/components/analysis-settings/ModelParametersTab";

type TabType = "routing" | "prompts" | "datasources" | "parameters";

export default function AnalysisSettingsPage() {
  const [activeTab, setActiveTab] = useState<TabType>("routing");
  const [loading, setLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string>("");

  const tabs = [
    { id: "routing" as TabType, label: "Task Routing", icon: Brain, description: "Configure which models to use for different tasks" },
    { id: "prompts" as TabType, label: "Prompt Templates", icon: Zap, description: "Manage system and user prompt templates" },
    { id: "datasources" as TabType, label: "Data Sources", icon: Database, description: "Configure market data sources for analysis" },
    { id: "parameters" as TabType, label: "Model Parameters", icon: Sliders, description: "Set default LLM parameters" },
  ];

  const handleSave = async () => {
    setLoading(true);
    setSaveStatus("Saving...");

    // Simulate save (in real implementation, collect data from all tabs and save)
    await new Promise((resolve) => setTimeout(resolve, 1000));

    setSaveStatus("Settings saved successfully!");
    setLoading(false);

    setTimeout(() => setSaveStatus(""), 3000);
  };

  return (
    <>
      <Header />
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <Settings className="h-8 w-8 text-blue-600 dark:text-blue-400" />
            <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
              LLM Analysis Settings
            </h1>
          </div>
          <p className="text-slate-600 dark:text-slate-400">
            Configure AI/LLM providers, prompts, and analysis parameters for investment idea generation
          </p>
        </div>

        {/* Tabs */}
        <div className="mb-6 border-b border-slate-200 dark:border-slate-800">
          <nav className="flex gap-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`
                    flex items-center gap-2 px-4 py-3 border-b-2 transition-colors
                    ${
                      activeTab === tab.id
                        ? "border-blue-600 dark:border-blue-400 text-blue-600 dark:text-blue-400"
                        : "border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700"
                    }
                  `}
                >
                  <Icon className="h-4 w-4" />
                  <span className="font-medium">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Tab Description */}
        <div className="mb-6 p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg">
          <p className="text-sm text-blue-800 dark:text-blue-300">
            {tabs.find((t) => t.id === activeTab)?.description}
          </p>
        </div>

        {/* Tab Content */}
        <div className="bg-white dark:bg-slate-900 rounded-lg shadow-sm border border-slate-200 dark:border-slate-800">
          {activeTab === "routing" && <TaskRoutingTab />}
          {activeTab === "prompts" && <PromptTemplatesTab />}
          {activeTab === "datasources" && <DataSourcesTab />}
          {activeTab === "parameters" && <ModelParametersTab />}
        </div>

        {/* Save Button */}
        <div className="mt-6 flex justify-between items-center">
          {saveStatus && (
            <span className="text-sm text-green-600 dark:text-green-400">{saveStatus}</span>
          )}
          <button
            onClick={handleSave}
            disabled={loading}
            className="ml-auto flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="h-4 w-4" />
            {loading ? "Saving..." : "Save All Settings"}
          </button>
        </div>
      </div>
    </div>
    </>
  );
}

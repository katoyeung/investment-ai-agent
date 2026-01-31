"use client";

import Link from "next/link";
import { Header } from "@/components/Header";
import { Settings, Users, Brain, Database, Key, ChevronRight } from "lucide-react";

const settingsSections = [
  {
    title: "LLM Analysis",
    description: "Configure AI providers, task routing, prompts, and model parameters for investment analysis",
    href: "/settings/analysis",
    icon: Brain,
    color: "blue",
  },
  {
    title: "Providers",
    description: "Manage LLM providers (OpenAI, Anthropic, Ollama, OpenRouter) and configure API keys",
    href: "/settings/providers",
    icon: Settings,
    color: "purple",
  },
  {
    title: "Brokers",
    description: "Connect and manage broker accounts for portfolio syncing and trading",
    href: "/settings/brokers",
    icon: Users,
    color: "green",
  },
  {
    title: "Data Sources",
    description: "Manage data provider API keys (Polygon, Binance) and sync instrument data",
    href: "/settings/data-sources",
    icon: Key,
    color: "cyan",
  },
  {
    title: "Database",
    description: "Manage database connections and data ingestion settings",
    href: "/settings/database",
    icon: Database,
    color: "orange",
    comingSoon: true,
  },
];

const colorStyles = {
  blue: {
    bg: "bg-blue-50 dark:bg-blue-950/30",
    iconBg: "bg-blue-100 dark:bg-blue-900/50",
    iconText: "text-blue-600 dark:text-blue-400",
    border: "border-blue-200 dark:border-blue-800",
    hoverBorder: "hover:border-blue-300 dark:hover:border-blue-700",
  },
  purple: {
    bg: "bg-purple-50 dark:bg-purple-950/30",
    iconBg: "bg-purple-100 dark:bg-purple-900/50",
    iconText: "text-purple-600 dark:text-purple-400",
    border: "border-purple-200 dark:border-purple-800",
    hoverBorder: "hover:border-purple-300 dark:hover:border-purple-700",
  },
  green: {
    bg: "bg-green-50 dark:bg-green-950/30",
    iconBg: "bg-green-100 dark:bg-green-900/50",
    iconText: "text-green-600 dark:text-green-400",
    border: "border-green-200 dark:border-green-800",
    hoverBorder: "hover:border-green-300 dark:hover:border-green-700",
  },
  cyan: {
    bg: "bg-cyan-50 dark:bg-cyan-950/30",
    iconBg: "bg-cyan-100 dark:bg-cyan-900/50",
    iconText: "text-cyan-600 dark:text-cyan-400",
    border: "border-cyan-200 dark:border-cyan-800",
    hoverBorder: "hover:border-cyan-300 dark:hover:border-cyan-700",
  },
  orange: {
    bg: "bg-orange-50 dark:bg-orange-950/30",
    iconBg: "bg-orange-100 dark:bg-orange-900/50",
    iconText: "text-orange-600 dark:text-orange-400",
    border: "border-orange-200 dark:border-orange-800",
    hoverBorder: "hover:border-orange-300 dark:hover:border-orange-700",
  },
};

export default function SettingsPage() {
  return (
    <>
      <Header />
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <Settings className="h-8 w-8 text-blue-600 dark:text-blue-400" />
            <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Settings</h1>
          </div>
          <p className="text-slate-600 dark:text-slate-400">
            Configure your Investment AI Agent platform settings
          </p>
        </div>

        {/* Quick Setup Guide */}
        <div className="mb-8 p-6 bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-950/30 dark:to-purple-950/30 border border-blue-200 dark:border-blue-800 rounded-xl">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-3">Quick Setup Guide</h2>
          <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <li className="flex items-start gap-2">
              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-600 text-white text-xs flex items-center justify-center font-medium">1</span>
              <span><strong className="text-slate-900 dark:text-white">LLM Providers</strong> - Add OpenRouter or other AI providers</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-600 text-white text-xs flex items-center justify-center font-medium">2</span>
              <span><strong className="text-slate-900 dark:text-white">Analysis Settings</strong> - Configure models for idea generation and analysis</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-600 text-white text-xs flex items-center justify-center font-medium">3</span>
              <span><strong className="text-slate-900 dark:text-white">Brokers</strong> - Connect exchanges to track your portfolio</span>
            </li>
          </ol>
        </div>

        {/* Settings Sections */}
        <div className="grid md:grid-cols-2 gap-4">
          {settingsSections.map((section) => {
            const Icon = section.icon;
            const styles = colorStyles[section.color as keyof typeof colorStyles];

            return (
              <Link
                key={section.href}
                href={section.href}
                className={`
                  group relative p-6 rounded-xl border-2 transition-all
                  ${styles.bg} ${styles.border} ${styles.hoverBorder}
                  ${section.comingSoon ? 'opacity-60 cursor-not-allowed' : 'hover:shadow-lg'}
                `}
              >
                <div className="flex items-start gap-4">
                  <div className={`p-3 rounded-lg ${styles.iconBg} ${styles.iconText}`}>
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                        {section.title}
                      </h3>
                      {!section.comingSoon && (
                        <ChevronRight className="h-5 w-5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors" />
                      )}
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {section.description}
                    </p>
                    {section.comingSoon && (
                      <span className="inline-block mt-2 px-2 py-1 text-xs font-medium rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400">
                        Coming Soon
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Getting Started Card */}
        <div className="mt-8 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-3">
            Need Help Getting Started?
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
            Follow our setup guide to configure your AI-powered investment platform.
          </p>
          <div className="flex gap-3">
            <a
              href="https://github.com/your-repo/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium rounded-lg hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
            >
              View Documentation
            </a>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}

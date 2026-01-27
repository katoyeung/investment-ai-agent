"use client";

import { useState } from "react";
import { Sliders, Info } from "lucide-react";

interface ModelParameters {
  temperature: number;
  maxTokens: number;
  topP: number;
  frequencyPenalty: number;
  presencePenalty: number;
}

const DEFAULT_PARAMS: ModelParameters = {
  temperature: 0.7,
  maxTokens: 2000,
  topP: 1.0,
  frequencyPenalty: 0,
  presencePenalty: 0,
};

export function ModelParametersTab() {
  const [params, setParams] = useState<ModelParameters>(DEFAULT_PARAMS);

  const updateParam = <K extends keyof ModelParameters>(key: K, value: ModelParameters[K]) => {
    setParams({ ...params, [key]: value });
  };

  return (
    <div className="p-6">
      <div className="mb-6">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
          Default LLM Parameters
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Configure default parameters for LLM calls. These can be overridden per task.
        </p>
      </div>

      <div className="space-y-6">
        {/* Temperature */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Temperature
            </label>
            <span className="text-sm text-slate-900 dark:text-white font-medium">
              {params.temperature}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={params.temperature}
            onChange={(e) => updateParam("temperature", parseFloat(e.target.value))}
            className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between mt-1">
            <span className="text-xs text-slate-500">0 (Focused)</span>
            <span className="text-xs text-slate-500">2 (Creative)</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Controls randomness. Lower = more focused, Higher = more creative.
          </p>
        </div>

        {/* Max Tokens */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Max Tokens
            </label>
            <span className="text-sm text-slate-900 dark:text-white font-medium">
              {params.maxTokens}
            </span>
          </div>
          <input
            type="range"
            min={256}
            max={8000}
            step={256}
            value={params.maxTokens}
            onChange={(e) => updateParam("maxTokens", parseInt(e.target.value))}
            className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between mt-1">
            <span className="text-xs text-slate-500">256</span>
            <span className="text-xs text-slate-500">8000</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Maximum length of the generated response.
          </p>
        </div>

        {/* Top P */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Top P (Nucleus Sampling)
            </label>
            <span className="text-sm text-slate-900 dark:text-white font-medium">
              {params.topP}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={params.topP}
            onChange={(e) => updateParam("topP", parseFloat(e.target.value))}
            className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between mt-1">
            <span className="text-xs text-slate-500">0</span>
            <span className="text-xs text-slate-500">1</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Controls diversity via nucleus sampling. Lower = less diverse.
          </p>
        </div>

        {/* Frequency Penalty */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Frequency Penalty
            </label>
            <span className="text-sm text-slate-900 dark:text-white font-medium">
              {params.frequencyPenalty}
            </span>
          </div>
          <input
            type="range"
            min={-2}
            max={2}
            step={0.1}
            value={params.frequencyPenalty}
            onChange={(e) => updateParam("frequencyPenalty", parseFloat(e.target.value))}
            className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between mt-1">
            <span className="text-xs text-slate-500">-2</span>
            <span className="text-xs text-slate-500">2</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Reduces repetition of frequent tokens. Positive values decrease repetition.
          </p>
        </div>

        {/* Presence Penalty */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Presence Penalty
            </label>
            <span className="text-sm text-slate-900 dark:text-white font-medium">
              {params.presencePenalty}
            </span>
          </div>
          <input
            type="range"
            min={-2}
            max={2}
            step={0.1}
            value={params.presencePenalty}
            onChange={(e) => updateParam("presencePenalty", parseFloat(e.target.value))}
            className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between mt-1">
            <span className="text-xs text-slate-500">-2</span>
            <span className="text-xs text-slate-500">2</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Encourages talking about new topics. Positive values increase diversity.
          </p>
        </div>
      </div>

      {/* Info Box */}
      <div className="mt-6 p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg flex gap-3">
        <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-blue-900 dark:text-blue-300 mb-1">
            Parameter Tips
          </h4>
          <ul className="text-xs text-blue-800 dark:text-blue-400 space-y-1">
            <li>• For idea generation: Use temperature 0.7-0.9 for creative ideas</li>
            <li>• For analysis: Use temperature 0.3-0.5 for focused insights</li>
            <li>• For risk assessment: Use temperature 0.1-0.3 for conservative outputs</li>
            <li>• Adjust max tokens based on desired response length</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState, useEffect, useRef } from "react";
import { Search, ChevronDown } from "lucide-react";

interface ModelOption {
  id: string;
  name: string;
  modelName: string;
  contextLength?: number;
  description?: string;
}

interface ModelAutocompleteProps {
  providerName: string;
  value?: string;
  onChange: (modelId: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function ModelAutocomplete({
  providerName,
  value,
  onChange,
  placeholder = "Select a model...",
  disabled = false,
  className = "",
}: ModelAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedModel, setSelectedModel] = useState<ModelOption | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const ANALYSIS_API_URL = process.env.NEXT_PUBLIC_ANALYSIS_API_URL || "http://localhost:3003/api";

  // Fetch models when search changes
  useEffect(() => {
    const fetchModels = async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem("token");
        const response = await fetch(
          `${ANALYSIS_API_URL}/llm/config/provider-models/${providerName}?search=${encodeURIComponent(search)}&limit=20`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }
        );

        if (response.ok) {
          const data = await response.json();
          setModels(data);
        }
      } catch (error) {
        console.error("Failed to fetch models:", error);
      } finally {
        setLoading(false);
      }
    };

    const debounceTimer = setTimeout(fetchModels, 300);
    return () => clearTimeout(debounceTimer);
  }, [search, providerName]);

  // Load initial model selection
  useEffect(() => {
    if (value && !selectedModel) {
      const findModel = async () => {
        const token = localStorage.getItem("token");
        try {
          const response = await fetch(
            `${ANALYSIS_API_URL}/llm/config/provider-models/${providerName}?search=${encodeURIComponent(value)}&limit=50`,
            {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            }
          );

          if (response.ok) {
            const data = await response.json();
            const found = data.find((m: ModelOption) => m.modelName === value || m.id === value);
            if (found) {
              setSelectedModel(found);
            }
          }
        } catch (error) {
          console.error("Failed to load selected model:", error);
        }
      };
      findModel();
    }
  }, [value]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (model: ModelOption) => {
    setSelectedModel(model);
    onChange(model.modelName);
    setOpen(false);
    setSearch("");
  };

  const handleClear = () => {
    setSelectedModel(null);
    onChange("");
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Selected Value / Search Input */}
      <div className="relative">
        {open ? (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search models...`}
              className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-10 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              autoFocus
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={disabled}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-left text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-between"
          >
            <span className={selectedModel ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}>
              {selectedModel?.name || placeholder}
            </span>
            <div className="flex items-center gap-2">
              {selectedModel && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleClear();
                  }}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                >
                  ✕
                </button>
              )}
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </div>
          </button>
        )}
      </div>

      {/* Dropdown */}
      {open && (
        <div className="absolute z-50 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {loading ? (
            <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
              Loading models...
            </div>
          ) : models.length === 0 ? (
            <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
              {search ? "No models found" : "Type to search models"}
            </div>
          ) : (
            <ul className="py-1">
              {models.map((model) => (
                <li
                  key={model.id}
                  onClick={() => handleSelect(model)}
                  className="cursor-pointer px-4 py-2.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <div className="flex flex-col">
                    <span className="font-medium text-slate-900 dark:text-white">
                      {model.name}
                    </span>
                    {model.description && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                        {model.description}
                      </span>
                    )}
                    {model.contextLength && (
                      <span className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                        Context: {model.contextLength.toLocaleString()} tokens
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

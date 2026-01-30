'use client';

import { useState, useRef, useEffect } from 'react';

interface Portfolio {
  id: string;
  name: string;
  description?: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

interface MultiPortfolioSelectProps {
  portfolios: Portfolio[];
  selectedIds: string[];
  onSelectionChange: (selectedIds: string[]) => void;
  disabled?: boolean;
}

export function MultiPortfolioSelect({
  portfolios,
  selectedIds,
  onSelectionChange,
  disabled = false,
}: MultiPortfolioSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [tempSelectedIds, setTempSelectedIds] = useState<string[]>(selectedIds);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Sync temp selection with prop when it changes from parent
  useEffect(() => {
    setTempSelectedIds(selectedIds);
  }, [selectedIds]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleTogglePortfolio = (portfolioId: string) => {
    const newSelectedIds = tempSelectedIds.includes(portfolioId)
      ? tempSelectedIds.filter((id) => id !== portfolioId)
      : [...tempSelectedIds, portfolioId];

    setTempSelectedIds(newSelectedIds);
  };

  const handleSelectAll = () => {
    const allIds = portfolios.map((p) => p.id);
    setTempSelectedIds(allIds);
  };

  const handleDeselectAll = () => {
    setTempSelectedIds([]);
  };

  const handleApply = () => {
    console.log('📌 Applying portfolio selection:', tempSelectedIds.length, 'portfolios');
    onSelectionChange(tempSelectedIds);
    setIsOpen(false);
  };

  const selectedCount = tempSelectedIds.length;
  const allSelected = selectedCount === portfolios.length && portfolios.length > 0;
  const someSelected = selectedCount > 0 && !allSelected;

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        disabled={disabled}
        className={`
          inline-flex items-center justify-between w-full md:w-80 px-4 py-2
          bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600
          rounded-lg shadow-sm hover:bg-gray-50 dark:hover:bg-gray-700
          focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
          transition-colors duration-200
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
        `}
      >
        <div className="flex items-center space-x-2">
          <svg
            className="w-5 h-5 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
            />
          </svg>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
            {selectedCount === 0
              ? 'Select Portfolios'
              : selectedCount === 1
              ? portfolios.find((p) => p.id === tempSelectedIds[0])?.name || '1 Portfolio'
              : `${selectedCount} Portfolios`}
          </span>
        </div>

        {/* Chevron Icon */}
        <svg
          className={`w-5 h-5 text-gray-400 transition-transform duration-200 ${
            isOpen ? 'transform rotate-180' : ''
          }`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M19 9l-7 7-7-7"
          />
        </svg>

        {/* Selected Count Badge */}
        {selectedCount > 0 && (
          <span className="absolute -top-2 -right-2 inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-white transform translate-x-1/4 -translate-y-1/4 bg-blue-600 rounded-full">
            {selectedCount}
          </span>
        )}
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-50 w-full mt-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-96 overflow-hidden flex flex-col">
          {/* Header with Select All / Deselect All */}
          <div className="flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-700 border-b border-gray-200 dark:border-gray-600">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
              {portfolios.length} Portfolios
            </span>
            <div className="flex space-x-2">
              {selectedCount < portfolios.length && (
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                >
                  Select All
                </button>
              )}
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={handleDeselectAll}
                  className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                >
                  Deselect All
                </button>
              )}
            </div>
          </div>

          {/* Portfolio List */}
          <div className="overflow-y-auto flex-1">
            {portfolios.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                No portfolios available
              </div>
            ) : (
              portfolios.map((portfolio) => {
                const isSelected = tempSelectedIds.includes(portfolio.id);
                return (
                  <label
                    key={portfolio.id}
                    className={`
                      flex items-center px-4 py-3 cursor-pointer
                      border-b border-gray-100 dark:border-gray-700 last:border-b-0
                      hover:bg-gray-50 dark:hover:bg-gray-700
                      transition-colors duration-150
                      ${isSelected ? 'bg-blue-50 dark:bg-blue-900/20' : ''}
                    `}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleTogglePortfolio(portfolio.id)}
                      className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 dark:bg-gray-700 dark:border-gray-600"
                    />
                    <div className="ml-3 flex-1">
                      <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {portfolio.name}
                      </div>
                      {portfolio.description && (
                        <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          {portfolio.description}
                        </div>
                      )}
                    </div>
                    {portfolio.isDefault && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300">
                        Default
                      </span>
                    )}
                  </label>
                );
              })
            )}
          </div>

          {/* Footer */}
          {selectedCount > 0 && (
            <div className="px-4 py-3 bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600">
              <button
                type="button"
                onClick={handleApply}
                className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 dark:focus:ring-offset-gray-800"
              >
                Apply Selection ({selectedCount})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

'use client';

import { Table, Grid3x3, Flame } from 'lucide-react';

export type ViewMode = 'table' | 'cards' | 'heatmap';

interface ViewSwitcherProps {
  current: ViewMode;
  onChange: (mode: ViewMode) => void;
}

export function ViewSwitcher({ current, onChange }: ViewSwitcherProps) {
  const views: Array<{ mode: ViewMode; label: string; icon: React.ElementType }> = [
    { mode: 'table', label: 'Table', icon: Table },
    { mode: 'cards', label: 'Cards', icon: Grid3x3 },
    { mode: 'heatmap', label: 'Heatmap', icon: Flame },
  ];

  return (
    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
      {views.map(({ mode, label, icon: Icon }) => (
        <button
          key={mode}
          onClick={() => onChange(mode)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            current === mode
              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <Icon className="h-4 w-4" />
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}

import React, { useState } from 'react';
import { Search, Filter, X } from 'lucide-react';

interface UnifiedFilterBarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  activeFiltersCount?: number;
  onClearFilters?: () => void;
  totalCount?: number;
  filteredCount?: number;
  countLabel?: string;
  leftSlot?: React.ReactNode;
  inlineControls?: React.ReactNode;
  rightSlot?: React.ReactNode;
  defaultExpanded?: boolean;
  children?: React.ReactNode;
}

export const filterLabelClass =
  'block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1';

export const filterInputClass =
  'w-full h-8 px-2.5 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all';

const UnifiedFilterBar: React.FC<UnifiedFilterBarProps> = ({
  searchTerm,
  onSearchChange,
  searchPlaceholder,
  activeFiltersCount = 0,
  onClearFilters,
  totalCount,
  filteredCount,
  countLabel = 'registros',
  leftSlot,
  inlineControls,
  rightSlot,
  defaultExpanded = false,
  children,
}) => {
  const [showFilters, setShowFilters] = useState(defaultExpanded);
  const hasAnyActive = activeFiltersCount > 0 || searchTerm.trim().length > 0;

  return (
    <div className="relative z-[35] bg-white/95 dark:bg-slate-800/90 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700/60 mb-5">
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          {leftSlot}

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full h-8 pl-8 pr-7 text-xs rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                title="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {inlineControls}

          {children && (
            <button
              type="button"
              onClick={() => setShowFilters((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold border transition-all shrink-0 ${
                showFilters || activeFiltersCount > 0
                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/40'
                  : 'bg-slate-50 text-slate-700 dark:bg-slate-900/60 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}</span>
            </button>
          )}

          {hasAnyActive && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/20 transition-colors shrink-0"
              title="Limpar todos os filtros"
            >
              <X className="w-3.5 h-3.5" />
              <span>Limpar</span>
            </button>
          )}
        </div>

        {(typeof totalCount === 'number' || rightSlot) && (
          <div className="flex items-center gap-2 shrink-0">
            {typeof totalCount === 'number' && (
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/60">
                {typeof filteredCount === 'number' && filteredCount !== totalCount
                  ? `${filteredCount} de ${totalCount}`
                  : totalCount}{' '}
                {countLabel}
              </span>
            )}
            {rightSlot}
          </div>
        )}
      </div>

      {showFilters && children && (
        <div className="border-t border-slate-100 dark:border-slate-700/70 bg-slate-50/50 dark:bg-slate-900/30 px-3.5 py-3 rounded-b-2xl">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 items-end">
            {children}
          </div>
        </div>
      )}
    </div>
  );
};

export default UnifiedFilterBar;

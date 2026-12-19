'use client';

import React from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';

export interface GroupedMenuItem<T extends string = string> {
  key: T;
  label: string;
  description?: string;
  badge?: string | number;
  icon: React.ComponentType<{ className?: string }>;
}

interface GroupedMenuListProps<T extends string = string> {
  items: GroupedMenuItem<T>[];
  activeKey: T | null;
  onSelect: (key: T) => void;
  ariaLabel?: string;
  className?: string;
  highlightActive?: boolean;
}

export function GroupedMenuList<T extends string = string>({
  items,
  activeKey,
  onSelect,
  ariaLabel = 'Menu navigasi',
  className = '',
  highlightActive = true,
}: GroupedMenuListProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-xs ${className}`}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeKey === item.key;
        const showActiveStyle = highlightActive && isActive;

        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(item.key)}
            className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
              showActiveStyle
                ? 'bg-white dark:bg-slate-900 md:bg-slate-50 dark:md:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                showActiveStyle
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-transparent md:bg-[var(--siap-primary-soft)] md:text-[var(--siap-primary-text)] md:border-[var(--siap-primary-border)]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-transparent'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
            </span>

            <span className="min-w-0 flex-1">
              <span
                className={`block text-[13px] font-semibold truncate ${
                  showActiveStyle
                    ? 'text-slate-900 dark:text-slate-100 md:text-[var(--siap-primary-text)]'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {item.label}
              </span>
              {item.description && (
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {item.description}
                </span>
              )}
            </span>

            <span className="flex items-center gap-1.5 shrink-0">
              {item.badge !== undefined && item.badge !== null && String(item.badge).length > 0 && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                  {item.badge}
                </span>
              )}
              <ChevronRight
                className={`w-4 h-4 shrink-0 transition-transform ${
                  showActiveStyle
                    ? 'text-slate-400 dark:text-slate-500 md:text-[var(--siap-primary-text)] md:translate-x-0.5'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface GroupedMenuBackButtonProps {
  label?: string;
  onClick: () => void;
  className?: string;
}

export function GroupedMenuBackButton({
  label = 'Kembali',
  onClick,
  className = '',
}: GroupedMenuBackButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[40px] px-3 py-2 -ml-1 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold siap-text-accent hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer ${className}`}
    >
      <ArrowLeft className="w-4 h-4 shrink-0" />
      <span>{label}</span>
    </button>
  );
}

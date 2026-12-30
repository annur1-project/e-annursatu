'use client';

import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  id?: string;
  className?: string;
}

export default function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  size = 'md',
  id,
  className = '',
}: ToggleSwitchProps) {
  const trackClasses = size === 'sm' ? 'w-9 h-5' : 'w-11 h-6';
  const thumbClasses =
    size === 'sm'
      ? `w-3.5 h-3.5 ${checked ? 'translate-x-4.5' : 'translate-x-1'}`
      : `w-4.5 h-4.5 ${checked ? 'translate-x-5.5' : 'translate-x-1'}`;

  const toggleButton = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 disabled:opacity-50 disabled:cursor-not-allowed ${trackClasses} ${
        checked ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block rounded-full bg-white shadow-xs transition-transform duration-200 ${thumbClasses}`}
      />
    </button>
  );

  if (!label && !description) {
    return toggleButton;
  }

  return (
    <div className={`flex items-center justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        {label && (
          <label
            htmlFor={id}
            className="block text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            {label}
          </label>
        )}
        {description && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {toggleButton}
    </div>
  );
}

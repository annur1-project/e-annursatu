'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';

const BULAN_INDO = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const HARI_SINGKAT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function getTodayIsoWib(): string {
  const shifted = new Date(Date.now() + 7 * 3600 * 1000);
  return shifted.toISOString().slice(0, 10);
}

function parseIsoDate(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatDisplayDate(iso?: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${parsed.day} ${BULAN_INDO[parsed.month - 1]} ${parsed.year}`;
}

function toIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

interface CustomDatePickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  min?: string;
  max?: string;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
  className?: string;
  id?: string;
}

export default function CustomDatePicker({
  value,
  onChange,
  label,
  placeholder = 'Pilih tanggal',
  disabled = false,
  clearable = false,
  min,
  max,
  size = 'md',
  align = 'left',
  className = '',
  id,
}: CustomDatePickerProps) {
  const [open, setOpen] = useState(false);
  const initialParsed = parseIsoDate(value) || parseIsoDate(getTodayIsoWib())!;
  const [viewYear, setViewYear] = useState(initialParsed.year);
  const [viewMonth, setViewMonth] = useState(initialParsed.month); // 1..12
  const containerRef = useRef<HTMLDivElement>(null);

  const todayIso = useMemo(() => getTodayIsoWib(), []);

  useEffect(() => {
    if (!open) return;
    const p = parseIsoDate(value);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (evt: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstDow; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ iso: toIso(viewYear, viewMonth, d), day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const isDisabledDay = (iso: string) => {
    if (min && iso < min) return true;
    if (max && iso > max) return true;
    return false;
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
        >
          {label}
        </label>
      )}
      <div className="relative">
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-expanded={open}
          onClick={() => {
            if (!disabled) setOpen((prev) => !prev);
          }}
          className={`w-full rounded-xl border bg-white dark:bg-slate-900 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            size === 'sm' ? 'min-h-[36px] px-2.5 py-1.5' : 'min-h-[42px] px-3.5 py-2'
          } ${
            open
              ? 'border-emerald-500 ring-2 ring-emerald-500/20'
              : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <CalendarIcon className={`${size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-slate-400 shrink-0`} />
            <span
              className={`tabular-nums truncate ${size === 'sm' ? 'text-xs' : 'text-sm'} ${
                value
                  ? 'text-slate-900 dark:text-slate-100 font-medium'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {value ? formatDisplayDate(value) : placeholder}
            </span>
          </span>
          {clearable && value && !disabled ? (
            <span
              role="button"
              tabIndex={0}
              aria-label="Hapus tanggal"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          ) : null}
        </button>
      </div>

      {open && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="sm:hidden fixed inset-0 z-[90] bg-slate-950/40 backdrop-blur-[1px]"
          />
          <div
            role="dialog"
            aria-label={label || placeholder}
            className={`fixed sm:absolute z-[100] sm:z-50 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 sm:top-auto sm:translate-x-0 sm:translate-y-0 ${
              align === 'right' ? 'sm:left-auto sm:right-0' : 'sm:left-0'
            } sm:mt-1.5 w-[min(320px,calc(100vw-2rem))] sm:w-[280px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl sm:shadow-lg p-3.5 sm:p-3`}
          >
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="Bulan sebelumnya"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {BULAN_INDO[viewMonth - 1]} {viewYear}
              </p>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label="Bulan berikutnya"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {HARI_SINGKAT.map((h) => (
              <div
                key={h}
                className="text-center text-[11px] font-medium text-slate-400 py-1"
              >
                {h}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="h-8" />;
              const isSelected = cell.iso === value;
              const isToday = cell.iso === todayIso;
              const cellDisabled = isDisabledDay(cell.iso);
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={cellDisabled}
                  onClick={() => {
                    onChange(cell.iso);
                    setOpen(false);
                  }}
                  className={`h-8 w-full rounded-lg text-xs tabular-nums flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-emerald-600 text-white font-semibold'
                      : isToday
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isDisabledDay(todayIso)) {
                  onChange(todayIso);
                  setOpen(false);
                }
              }}
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 cursor-pointer"
            >
              Hari Ini
            </button>
            {clearable && value && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
              >
                Bersihkan
              </button>
            )}
          </div>
          </div>
        </>
      )}
    </div>
  );
}

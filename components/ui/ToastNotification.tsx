'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastNotificationProps {
  open: boolean;
  message: string;
  title?: string;
  variant?: ToastVariant;
  duration?: number;
  onClose: () => void;
}

const TOAST_STYLES: Record<
  ToastVariant,
  { wrap: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  success: {
    wrap: 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-500/40 text-slate-900 dark:text-slate-100',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  error: {
    wrap: 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-500/40 text-slate-900 dark:text-slate-100',
    iconColor: 'text-rose-600 dark:text-rose-400',
    Icon: XCircle,
  },
  warning: {
    wrap: 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-500/40 text-slate-900 dark:text-slate-100',
    iconColor: 'text-amber-600 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  info: {
    wrap: 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100',
    iconColor: 'text-sky-600 dark:text-sky-400',
    Icon: Info,
  },
};

export default function ToastNotification({
  open,
  message,
  title,
  variant = 'success',
  duration = 3200,
  onClose,
}: ToastNotificationProps) {
  useEffect(() => {
    if (!open || duration <= 0) return;
    const t = window.setTimeout(onClose, duration);
    return () => window.clearTimeout(t);
  }, [open, duration, onClose, message]);

  if (!open || !message) return null;

  const style = TOAST_STYLES[variant];
  const Icon = style.Icon;

  return (
    <div
      role="status"
      aria-live="polite"
      className="print:hidden fixed bottom-20 md:bottom-auto md:top-5 left-4 right-4 md:left-auto md:right-6 z-[110] flex justify-center md:justify-end pointer-events-none"
    >
      <div
        className={`pointer-events-auto max-w-sm w-full md:w-auto rounded-xl border shadow-lg px-3.5 py-2.5 flex items-center gap-2.5 transition-all duration-200 ${style.wrap}`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${style.iconColor}`} />
        <p className="text-xs font-semibold leading-tight truncate flex-1">
          {title ? (message ? `${title} · ${message}` : title) : message}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className="p-0.5 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

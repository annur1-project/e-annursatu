'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  CalendarDays,
  Check,
  CheckSquare,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  Home,
  LayoutGrid,
  Menu,
  Package,
  RotateCcw,
  Settings,
  ShieldAlert,
  Shirt,
  Smartphone,
  Sparkles,
  Store,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import {
  DEFAULT_MENU_CEPAT_IDS,
  DEFAULT_MOBILE_NAV_HREFS,
  QUICK_MENU_CATALOG,
  type QuickMenuCatalogItem,
} from '@/lib/pengaturan';
import { CustomDropdown } from '@/components/ui';

export function renderQuickMenuIcon(
  iconKey: QuickMenuCatalogItem['iconKey'],
  className = 'w-5 h-5'
): React.ReactNode {
  switch (iconKey) {
    case 'home':
      return <Home className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'user-plus':
      return <UserPlus className={className} />;
    case 'user-check':
      return <UserCheck className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'check-square':
      return <CheckSquare className={className} />;
    case 'file-text':
      return <FileText className={className} />;
    case 'shield-alert':
      return <ShieldAlert className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'utensils':
      return <Utensils className={className} />;
    case 'package':
      return <Package className={className} />;
    case 'calendar-days':
      return <CalendarDays className={className} />;
    case 'calendar':
      return <Calendar className={className} />;
    case 'shirt':
      return <Shirt className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'store':
      return <Store className={className} />;
    case 'file-spreadsheet':
      return <FileSpreadsheet className={className} />;
    case 'settings':
      return <Settings className={className} />;
    default:
      return <LayoutGrid className={className} />;
  }
}

interface QuickMenuConfigModalProps {
  open: boolean;
  initialMenuIds: string[];
  initialMobileHrefs: string[];
  initialTab?: 'beranda' | 'mobile';
  saving?: boolean;
  onClose: () => void;
  onSave: (menuIds: string[], mobileHrefs: string[]) => Promise<void> | void;
}

export default function QuickMenuConfigModal({
  open,
  initialMenuIds,
  initialMobileHrefs,
  initialTab = 'beranda',
  saving = false,
  onClose,
  onSave,
}: QuickMenuConfigModalProps) {
  const [activeTab, setActiveTab] = useState<'beranda' | 'mobile'>(initialTab);
  const [selectedMenuIds, setSelectedMenuIds] = useState<string[]>(
    initialMenuIds.length > 0 ? initialMenuIds : DEFAULT_MENU_CEPAT_IDS
  );
  const [mobileSlots, setMobileSlots] = useState<string[]>(
    initialMobileHrefs.length === 4 ? initialMobileHrefs : DEFAULT_MOBILE_NAV_HREFS
  );

  if (!open) return null;

  const toggleMenuId = (id: string) => {
    setSelectedMenuIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 2) return prev;
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 8) return prev;
      return [...prev, id];
    });
  };

  const moveMenuId = (idx: number, dir: 'up' | 'down') => {
    const target = dir === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= selectedMenuIds.length) return;
    setSelectedMenuIds((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const updateMobileSlot = (slotIdx: number, nextHref: string) => {
    setMobileSlots((prev) => {
      const next = [...prev];
      const existingIdx = next.indexOf(nextHref);
      if (existingIdx >= 0 && existingIdx !== slotIdx) {
        // Tukar posisi agar semua 4 slot tetap unik
        next[existingIdx] = next[slotIdx];
      }
      next[slotIdx] = nextHref;
      return next;
    });
  };

  const handleReset = () => {
    setSelectedMenuIds([...DEFAULT_MENU_CEPAT_IDS]);
    setMobileSlots([...DEFAULT_MOBILE_NAV_HREFS]);
  };

  const handleSave = async () => {
    await onSave(selectedMenuIds, mobileSlots);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Atur Menu Cepat & Navigasi HP
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sesuaikan pintasan Beranda dan 4 tombol Bottom Bar di HP Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan menu"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 pt-3 border-b border-slate-200 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('beranda')}
            className={`px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'beranda'
                ? 'siap-border-accent siap-text-accent'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            Menu Cepat Beranda ({Math.min(selectedMenuIds.length, 8)}/8)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mobile')}
            className={`px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'mobile'
                ? 'siap-border-accent siap-text-accent'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            Bottom Nav HP (4 Slot)
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto no-scrollbar flex-1 space-y-3.5">
          {activeTab === 'beranda' ? (
            <>
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 rounded-2xl p-3">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Urutan Pintasan Terpilih:
                </p>
                <div className="flex flex-wrap gap-2">
                  {selectedMenuIds.map((id, idx) => {
                    const item = QUICK_MENU_CATALOG.find((c) => c.id === id);
                    if (!item) return null;
                    return (
                      <div
                        key={id}
                        className="inline-flex items-center gap-2 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="text-slate-400 tabular-nums">{idx + 1}.</span>
                          <span className="whitespace-nowrap">{item.shortLabel}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 pl-1.5 border-l border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => moveMenuId(idx, 'up')}
                            disabled={idx === 0}
                            className="p-1 rounded-md text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 disabled:opacity-30 cursor-pointer"
                            title="Geser kiri"
                            aria-label={`Geser ${item.shortLabel} ke kiri`}
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveMenuId(idx, 'down')}
                            disabled={idx === selectedMenuIds.length - 1}
                            className="p-1 rounded-md text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 disabled:opacity-30 cursor-pointer"
                            title="Geser kanan"
                            aria-label={`Geser ${item.shortLabel} ke kanan`}
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {QUICK_MENU_CATALOG.filter((item) => item.id !== 'beranda').map((item) => {
                  const checked = selectedMenuIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleMenuId(item.id)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                        checked
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-white dark:bg-slate-900 border-[#E2E8F0] dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={checked ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
                          {renderQuickMenuIcon(item.iconKey, 'w-3.5 h-3.5 shrink-0')}
                        </span>
                        <span className="text-xs font-medium truncate">{item.label}</span>
                      </div>
                      {checked && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 leading-snug">
                Disimpan khusus di perangkat ini. Slot ke-5 selalu tombol <strong>Menu</strong> lengkap.
              </div>

              {/* Preview Bottom Nav HP */}
              <div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                  Pratinjau Bottom Bar HP
                </p>
                <div className="grid grid-cols-5 border border-[#E2E8F0] dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 py-1.5 px-1">
                  {mobileSlots.map((href, idx) => {
                    const found =
                      QUICK_MENU_CATALOG.find((c) => c.href === href) || QUICK_MENU_CATALOG[0];
                    return (
                      <div
                        key={`${href}-${idx}`}
                        className={`flex flex-col items-center justify-center py-0.5 ${
                          idx === 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400 font-medium'
                        }`}
                      >
                        {renderQuickMenuIcon(found.iconKey, 'w-4 h-4')}
                        <span className="text-[10px] mt-0.5 truncate max-w-[60px]">
                          {found.shortLabel}
                        </span>
                      </div>
                    );
                  })}
                  <div className="flex flex-col items-center justify-center py-0.5 text-slate-400 font-medium border-l border-slate-100 dark:border-slate-800">
                    <Menu className="w-4 h-4" />
                    <span className="text-[10px] mt-0.5">Menu</span>
                  </div>
                </div>
              </div>

              {/* 4 Slot Dropdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[0, 1, 2, 3].map((slotIdx) => (
                  <div
                    key={slotIdx}
                    className="bg-slate-50 dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 rounded-xl p-2.5"
                  >
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Slot {slotIdx + 1} {slotIdx === 0 ? '(Utama)' : ''}
                    </label>
                    <CustomDropdown
                      size="sm"
                      value={mobileSlots[slotIdx]}
                      onChange={(nextHref) => updateMobileSlot(slotIdx, nextHref)}
                      options={QUICK_MENU_CATALOG.map((opt) => ({
                        value: opt.href,
                        label: opt.label,
                        description: opt.shortLabel,
                      }))}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-600 border border-slate-300 bg-white hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm font-bold siap-btn-primary disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

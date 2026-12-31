'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Users,
  UserCheck,
  Wallet,
  Calendar,
  CalendarDays,
  CheckSquare,
  ShieldAlert,
  FileText,
  HeartPulse,
  Utensils,
  Package,
  FileSpreadsheet,
  Settings,
  Menu,
  Shirt,
  UserPlus,
  Sparkles,
  Store,
  UserCog,
  LogOut,
  Eye,
  Image as ImageIcon,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Building2,
} from 'lucide-react';
import {
  applyThemeToDocument,
  DEFAULT_MOBILE_NAV_HREFS,
  DEFAULT_TEMA_APLIKASI,
  MOBILE_NAV_UPDATED_EVENT,
  QUICK_MENU_CATALOG,
  readMobileNavPrefs,
  readTemaLocal,
  resolveEffectiveThemeMode,
  runThemeTransitionWithAnimation,
  THEME_UPDATED_EVENT,
  writeTemaLocal,
  writeTemaModeOverride,
  type TemaAplikasiConfig,
} from '@/lib/pengaturan';
import { renderQuickMenuIcon } from '@/components/QuickMenuConfigModal';
import InstallPWAButton from '@/components/InstallPWAButton';
import { ConfirmModal, CustomDropdown } from '@/components/ui';
import { isPublicAppPath, useAuth, type AppModuleKey } from '@/lib/auth';
import { useUnitConfig } from '@/components/UnitConfigProvider';

type NavGroupKey = 'UTAMA' | 'KESANTRIAN' | 'PENUNJANG' | 'SISTEM';
type PastelTone = 'emerald' | 'blue' | 'amber' | 'rose' | 'indigo' | 'teal' | 'violet' | 'slate';

interface NavMenuItem {
  name: string;
  shortName: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  moduleKey: AppModuleKey;
  group: NavGroupKey;
  tone: PastelTone;
  adminOnly?: boolean;
}

const SIDEBAR_COLLAPSED_KEY = 'siap_sidebar_collapsed_v1';

const NAV_GROUPS: NavGroupKey[] = ['UTAMA', 'KESANTRIAN', 'PENUNJANG', 'SISTEM'];

const PASTEL_ICON_STYLES: Record<PastelTone, string> = {
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  blue: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
  indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  teal: 'bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-300',
  violet: 'bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300',
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

const menuItems: NavMenuItem[] = [
  { name: 'Beranda', shortName: 'Beranda', href: '/', icon: Home, moduleKey: 'beranda', group: 'UTAMA', tone: 'emerald' },
  { name: 'Pendaftaran PSB', shortName: 'PSB', href: '/pendaftaran', icon: UserPlus, moduleKey: 'pendaftaran', group: 'UTAMA', tone: 'emerald' },
  { name: 'Data Santri', shortName: 'Santri', href: '/santri', icon: Users, moduleKey: 'santri', group: 'UTAMA', tone: 'indigo' },
  { name: 'Data Pengurus', shortName: 'Pengurus', href: '/pengurus', icon: UserCheck, moduleKey: 'pengurus', group: 'UTAMA', tone: 'teal' },

  { name: 'Absen Jamaah', shortName: 'Jamaah', href: '/absen-jamaah', icon: CheckSquare, moduleKey: 'absen-jamaah', group: 'KESANTRIAN', tone: 'blue' },
  { name: 'Perizinan', shortName: 'Perizinan', href: '/perizinan', icon: FileText, moduleKey: 'perizinan', group: 'KESANTRIAN', tone: 'amber' },
  { name: 'Keamanan & Poin', shortName: 'Keamanan', href: '/keamanan', icon: ShieldAlert, moduleKey: 'keamanan', group: 'KESANTRIAN', tone: 'rose' },
  { name: 'Poskestren', shortName: 'Poskestren', href: '/kesehatan', icon: HeartPulse, moduleKey: 'kesehatan', group: 'KESANTRIAN', tone: 'rose' },
  { name: 'Kebersihan & Piket', shortName: 'Kebersihan', href: '/kebersihan', icon: Sparkles, moduleKey: 'kebersihan', group: 'KESANTRIAN', tone: 'emerald' },
  { name: 'Sie Laundry', shortName: 'Laundry', href: '/laundry', icon: Shirt, moduleKey: 'laundry', group: 'KESANTRIAN', tone: 'blue' },

  { name: 'Keuangan', shortName: 'Keuangan', href: '/keuangan', icon: Wallet, moduleKey: 'keuangan', group: 'PENUNJANG', tone: 'emerald' },
  { name: 'Koperasi Pondok', shortName: 'Koperasi', href: '/koperasi', icon: Store, moduleKey: 'koperasi', group: 'PENUNJANG', tone: 'teal' },
  { name: 'Dapur & Masak', shortName: 'Dapur', href: '/dapur', icon: Utensils, moduleKey: 'dapur', group: 'PENUNJANG', tone: 'amber' },
  { name: 'Sarpras', shortName: 'Sarpras', href: '/sarpras', icon: Package, moduleKey: 'sarpras', group: 'PENUNJANG', tone: 'slate' },
  { name: 'Kegiatan', shortName: 'Kegiatan', href: '/kegiatan', icon: Calendar, moduleKey: 'kegiatan', group: 'PENUNJANG', tone: 'violet' },
  { name: 'Kalender', shortName: 'Kalender', href: '/kalender', icon: CalendarDays, moduleKey: 'kalender', group: 'PENUNJANG', tone: 'teal' },

  { name: 'Pusat Laporan', shortName: 'Laporan', href: '/laporan', icon: FileSpreadsheet, moduleKey: 'laporan', group: 'SISTEM', tone: 'indigo' },
  { name: 'Pengaturan', shortName: 'Pengaturan', href: '/pengaturan', icon: Settings, moduleKey: 'pengaturan', group: 'SISTEM', tone: 'slate' },
];

export default function Navbar({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { loading: authLoading, pengurus, jabatanLabels, canEditModule, isSuperAdmin, signOut } = useAuth();
  const { isModuleEnabled, kodeUnit, namaUnit, availableUnits, canSwitchUnit, switchUnit } = useUnitConfig();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sheetDragY, setSheetDragY] = useState(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);
  const sheetDragStartYRef = React.useRef<number | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [tema, setTema] = useState<TemaAplikasiConfig>(DEFAULT_TEMA_APLIKASI);
  const [resolvedDark, setResolvedDark] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string>('');
  const [mobileNavHrefs, setMobileNavHrefs] = useState<string[]>(DEFAULT_MOBILE_NAV_HREFS);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (saved === '1') setSidebarCollapsed(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = mobileMenuOpen ? 'hidden' : '';
    if (!mobileMenuOpen) {
      setSheetDragY(0);
      setIsDraggingSheet(false);
      sheetDragStartYRef.current = null;
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    sheetDragStartYRef.current = e.clientY;
    setIsDraggingSheet(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sheetDragStartYRef.current === null) return;
    const delta = e.clientY - sheetDragStartYRef.current;
    setSheetDragY(delta > 0 ? delta : 0);
  };

  const handleSheetPointerUp = () => {
    if (sheetDragStartYRef.current === null) return;
    const shouldClose = sheetDragY > 85;
    sheetDragStartYRef.current = null;
    setIsDraggingSheet(false);
    if (shouldClose) {
      setMobileMenuOpen(false);
    }
    setSheetDragY(0);
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [mobileMenuOpen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const localTema = readTemaLocal();
      if (localTema) {
        setTema(localTema);
        setResolvedDark(resolveEffectiveThemeMode(localTema.mode) === 'dark');
      }
      setMobileNavHrefs(readMobileNavPrefs());
    }, 0);

    const handleThemeEvent = (evt: Event) => {
      const custom = evt as CustomEvent<{ tema?: TemaAplikasiConfig; logoUrl?: string }>;
      if (custom.detail?.tema) {
        setTema(custom.detail.tema);
        setResolvedDark(resolveEffectiveThemeMode(custom.detail.tema.mode) === 'dark');
      }
      if (typeof custom.detail?.logoUrl === 'string') setLogoUrl(custom.detail.logoUrl);
    };

    const handleMobileNavEvent = (evt: Event) => {
      const custom = evt as CustomEvent<{ hrefs?: string[] }>;
      if (Array.isArray(custom.detail?.hrefs)) {
        setMobileNavHrefs(custom.detail.hrefs);
      } else {
        setMobileNavHrefs(readMobileNavPrefs());
      }
    };

    window.addEventListener(THEME_UPDATED_EVENT, handleThemeEvent);
    window.addEventListener(MOBILE_NAV_UPDATED_EVENT, handleMobileNavEvent);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(THEME_UPDATED_EVENT, handleThemeEvent);
      window.removeEventListener(MOBILE_NAV_UPDATED_EVENT, handleMobileNavEvent);
    };
  }, []);

  const handleToggleDarkLight = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const origin =
      e.clientX || e.clientY
        ? { x: e.clientX, y: e.clientY }
        : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };

    const nextMode = resolvedDark ? 'light' : 'dark';
    const nextTema: TemaAplikasiConfig = { ...tema, mode: nextMode };

    runThemeTransitionWithAnimation({
      origin,
      applyFn: () => {
        writeTemaModeOverride(nextMode);
        writeTemaLocal(nextTema);
        applyThemeToDocument(nextTema);
      },
    });
  };

  const renderThemeToggleIcon = () => (
    <span className="relative w-4 h-4 inline-flex items-center justify-center">
      <Sun
        className={`w-4 h-4 absolute transition-all duration-300 ease-out ${
          resolvedDark ? 'opacity-0 rotate-90 scale-50' : 'opacity-100 rotate-0 scale-100'
        }`}
      />
      <Moon
        className={`w-4 h-4 absolute transition-all duration-300 ease-out ${
          resolvedDark ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 -rotate-90 scale-50'
        }`}
      />
    </span>
  );

  const visibleMenuItems = useMemo(
    () =>
      menuItems.filter(
        (item) => (!item.adminOnly || isSuperAdmin) && isModuleEnabled(item.moduleKey)
      ),
    [isSuperAdmin, isModuleEnabled]
  );

  // Mobile bottom sheet hanya menampilkan menu yang BELUM ada di Bottom Navigation
  const bottomSheetItems = useMemo(() => {
    const bottomSet = new Set(mobileNavHrefs);
    return visibleMenuItems.filter((item) => !bottomSet.has(item.href));
  }, [visibleMenuItems, mobileNavHrefs]);

  const useCustomAccent = tema.preset !== 'emerald';
  const isPublicRoute = isPublicAppPath(pathname);
  const showAuthGate = authLoading || !pengurus;

  if (isPublicRoute) {
    return (
      <div data-siap-public-shell className="min-h-screen bg-slate-50 text-slate-900">
        {children}
      </div>
    );
  }

  const effectiveLogo = logoUrl || '/icons/logo-e1.png';
  const initials = (pengurus?.nama_lengkap || 'SI')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      data-siap-shell
      data-theme-custom-accent={useCustomAccent ? 'true' : 'false'}
      className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col md:flex-row print:block print:min-h-0 print:bg-white transition-colors font-sans"
    >
      {showAuthGate && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-100 bg-[#F8FAFC] dark:bg-[#0B1120] flex flex-col items-center justify-center p-6 text-slate-700 dark:text-slate-200"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/logo-e1.png"
            alt="Logo SIAP Kesantrian"
            className="w-14 h-14 rounded-2xl shadow-sm mb-4"
          />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Memverifikasi sesi SIAP Kesantrian...
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Menyiapkan ruang kerja pesantren
          </p>
        </div>
      )}

      {!showAuthGate && pengurus && (
        <>
          {/* 1. DESKTOP SIDEBAR (Ramping, tanpa scrollbar, bisa ciut w-64 <-> w-16) */}
          <aside
            data-siap-sidebar
            className={`print:hidden hidden md:flex flex-col fixed left-0 top-0 bottom-0 z-30 bg-white dark:bg-slate-900 border-r border-slate-200/90 dark:border-slate-800 transition-all duration-200 ${
              sidebarCollapsed ? 'w-16' : 'w-64'
            }`}
          >
            {/* Header Brand */}
            <div
              className={`h-16 border-b border-slate-100 dark:border-slate-800 flex items-center shrink-0 ${
                sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4 gap-2'
              }`}
            >
              {!sidebarCollapsed && (
                <Link href="/" className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={effectiveLogo}
                      alt="Logo SIAP Kesantrian"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight truncate">
                      SIAP Kesantrian
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      An-Nur 1 Bululawang
                    </p>
                  </div>
                </Link>
              )}

              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                title={sidebarCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
                aria-label={sidebarCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Pemilih Unit Asrama (Super Admin) / Lencana Unit Terkunci */}
            {!sidebarCollapsed && kodeUnit && (
              <div className="px-2.5 pt-2.5 pb-1 shrink-0">
                {canSwitchUnit ? (
                  <div className="space-y-1">
                    <span className="px-1 text-[10px] font-semibold tracking-wider text-slate-400 dark:text-slate-500">
                      UNIT ASRAMA
                    </span>
                    <CustomDropdown
                      value={kodeUnit}
                      onChange={(val) => switchUnit(val)}
                      options={availableUnits.map((u) => ({
                        value: u.kode_unit,
                        label: u.nama_unit,
                      }))}
                      placeholder="Pilih Unit Asrama"
                    />
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 px-2.5 py-2">
                    <Building2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80 leading-none">
                        Unit Terkunci
                      </p>
                      <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate mt-0.5">
                        {namaUnit || kodeUnit}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Daftar Menu Tergrup */}
            <nav className="flex-1 overflow-y-auto no-scrollbar py-3 px-2.5 space-y-4">
              {NAV_GROUPS.map((groupKey, gIdx) => {
                const items = visibleMenuItems.filter((m) => m.group === groupKey);
                if (items.length === 0) return null;
                return (
                  <div key={groupKey}>
                    {sidebarCollapsed ? (
                      gIdx > 0 && (
                        <div className="border-t border-slate-100 dark:border-slate-800 my-2 mx-2" />
                      )
                    ) : (
                      <p className="px-2.5 mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 dark:text-slate-500">
                        {groupKey}
                      </p>
                    )}
                    <div className="space-y-0.5">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const isActive =
                          item.href === '/' ? pathname === '/' : pathname?.startsWith(item.href);
                        const editable = canEditModule(item.moduleKey);

                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            title={sidebarCollapsed ? item.name : undefined}
                            data-siap-nav-active={isActive ? 'true' : 'false'}
                            className={`group flex items-center rounded-xl text-[13px] transition-colors ${
                              sidebarCollapsed
                                ? 'justify-center w-10 h-10 mx-auto'
                                : 'justify-between px-2.5 py-2 gap-2'
                            } ${
                              isActive
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white font-medium'
                            }`}
                          >
                            <span className={`flex items-center min-w-0 ${sidebarCollapsed ? '' : 'gap-2.5'}`}>
                              <Icon
                                className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                                  isActive
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                                }`}
                              />
                              {!sidebarCollapsed && <span className="truncate">{item.name}</span>}
                            </span>
                            {!sidebarCollapsed && !editable && item.moduleKey !== 'beranda' && (
                              <span title="Lihat saja" className="text-slate-300 dark:text-slate-600 shrink-0">
                                <Eye className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </nav>

            {/* Footer Sidebar */}
            <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2 shrink-0">
              <InstallPWAButton variant={sidebarCollapsed ? 'sidebar-mini' : 'sidebar'} />

              {sidebarCollapsed ? (
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleDarkLight}
                    title={resolvedDark ? 'Mode Terang' : 'Mode Gelap'}
                    aria-label={resolvedDark ? 'Mode Terang' : 'Mode Gelap'}
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {renderThemeToggleIcon()}
                  </button>
                  <Link
                    href="/profil"
                    title={pengurus.nama_lengkap}
                    aria-label="Profil Saya"
                    className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center"
                  >
                    {initials}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setLogoutConfirmOpen(true)}
                    title="Keluar"
                    aria-label="Keluar dari akun"
                    className="w-10 h-9 rounded-xl flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link href="/profil" className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {pengurus.nama_lengkap}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {jabatanLabels[0] || `@${pengurus.username}`}
                        </p>
                      </div>
                    </Link>
                    <button
                      type="button"
                      onClick={handleToggleDarkLight}
                      title={resolvedDark ? 'Mode Terang' : 'Mode Gelap'}
                      aria-label={resolvedDark ? 'Mode Terang' : 'Mode Gelap'}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
                    >
                      {renderThemeToggleIcon()}
                    </button>
                  </div>
                  <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center gap-1.5">
                    <Link
                      href="/profil"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 transition-colors"
                    >
                      <UserCog className="w-3.5 h-3.5" />
                      Profil
                    </Link>
                    <button
                      type="button"
                      onClick={() => setLogoutConfirmOpen(true)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Keluar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* 2. MOBILE HEADER (Putih bersih / Emerald lembut, tanpa hamburger duplikat) */}
          <header
            data-siap-mobile-header
            className="print:hidden md:hidden h-14 px-4 sticky top-0 z-40 flex justify-between items-center bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shrink-0 gap-2"
          >
            <Link href="/" className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={effectiveLogo}
                  alt="Logo SIAP Kesantrian"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="font-bold text-[15px] tracking-tight text-slate-900 dark:text-slate-100 truncate whitespace-nowrap">
                SIAP Kesantrian
              </span>
            </Link>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleDarkLight}
                title={resolvedDark ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
                aria-label={resolvedDark ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
                className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
              >
                {renderThemeToggleIcon()}
              </button>
              <Link
                href="/profil"
                aria-label="Profil Saya"
                className="w-9 h-9 flex items-center justify-center rounded-xl border border-emerald-200/70 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold shrink-0"
              >
                {initials}
              </Link>
            </div>
          </header>

          {/* 3. MOBILE MENU BOTTOM SHEET (Putih bersih, Grid 3 Kolom pastel, hanya menu di luar Bottom Nav) */}
          {mobileMenuOpen && (
            <div
              className="print:hidden md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/40 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Semua Menu SIAP Kesantrian"
                onClick={(e) => e.stopPropagation()}
                style={{
                  transform: `translateY(${sheetDragY}px)`,
                  transition: isDraggingSheet ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="w-full max-h-[82vh] bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
              >
                {/* Area Drag Handle + Header yang bisa digeser ke bawah */}
                <div
                  onPointerDown={handleSheetPointerDown}
                  onPointerMove={handleSheetPointerMove}
                  onPointerUp={handleSheetPointerUp}
                  onPointerCancel={handleSheetPointerUp}
                  className="touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
                >
                  <div className="pt-3 pb-1.5 flex justify-center">
                    <div className="w-11 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                  </div>

                  <div className="px-5 py-2 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Menu Lainnya
                    </p>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 px-2 py-1 cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                </div>

                {/* Pemilih / Lencana Unit di Mobile Bottom Sheet */}
                {kodeUnit && (
                  <div className="px-4 pt-3 pb-1 shrink-0">
                    {canSwitchUnit ? (
                      <div className="space-y-1">
                        <span className="px-0.5 text-[10px] font-semibold tracking-wider text-slate-400 dark:text-slate-500">
                          PANTAU UNIT ASRAMA
                        </span>
                        <CustomDropdown
                          value={kodeUnit}
                          onChange={(val) => {
                            switchUnit(val);
                            setMobileMenuOpen(false);
                          }}
                          options={availableUnits.map((u) => ({
                            value: u.kode_unit,
                            label: u.nama_unit,
                          }))}
                          placeholder="Pilih Unit Asrama"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 px-3 py-2">
                        <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                          Unit: {namaUnit || kodeUnit}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Grid 3 Kolom Ikon Bulat Pastel */}
                <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-4 space-y-4">
                  <div className="grid grid-cols-3 gap-x-2 gap-y-4">
                    {bottomSheetItems.map((item) => {
                      const Icon = item.icon;
                      const isActive =
                        item.href === '/' ? pathname === '/' : pathname?.startsWith(item.href);
                      const editable = canEditModule(item.moduleKey);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className="relative flex flex-col items-center gap-1.5 px-1 py-1.5 rounded-2xl active:bg-slate-50 dark:active:bg-slate-800 transition-colors"
                        >
                          <div
                            className={`w-12 h-12 rounded-full flex items-center justify-center transition-transform ${
                              isActive
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : PASTEL_ICON_STYLES[item.tone]
                            }`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          {!editable && item.moduleKey !== 'beranda' && (
                            <span
                              title="Lihat saja"
                              className="w-4 h-4 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center absolute top-1 right-4 text-slate-400"
                            >
                              <Eye className="w-2.5 h-2.5" />
                            </span>
                          )}
                          <span
                            className={`text-[11px] text-center leading-tight line-clamp-1 ${
                              isActive
                                ? 'font-semibold text-emerald-700 dark:text-emerald-300'
                                : 'font-medium text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {item.shortName}
                          </span>
                        </Link>
                      );
                    })}
                  </div>

                  <InstallPWAButton variant="login" className="text-xs min-h-[40px] py-2" />
                </div>

                {/* Footer 1 Baris Nama Akun & Tombol Keluar */}
                <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
                  <Link
                    href="/profil"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2.5 min-w-0 flex-1"
                  >
                    <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {pengurus.nama_lengkap}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {jabatanLabels[0] || `@${pengurus.username}`}
                      </p>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setLogoutConfirmOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 px-3 py-2 text-xs font-semibold shrink-0 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 4. FIXED BOTTOM NAVIGATION HP (4 Slot Kustom + Menu) */}
          <nav
            data-siap-mobile-bottom-nav
            className="print:hidden md:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 z-30 grid grid-cols-5 h-15 px-1 pb-[env(safe-area-inset-bottom)]"
          >
            {mobileNavHrefs.map((href) => {
              const catalogItem =
                QUICK_MENU_CATALOG.find((c) => c.href === href) || QUICK_MENU_CATALOG[0];
              const matchedNav = menuItems.find((m) => m.href === catalogItem.href);
              if (matchedNav && !isModuleEnabled(matchedNav.moduleKey)) {
                return null;
              }
              const isActive =
                !mobileMenuOpen &&
                (catalogItem.href === '/' ? pathname === '/' : pathname?.startsWith(catalogItem.href));
              return (
                <Link
                  key={catalogItem.href}
                  href={catalogItem.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-colors ${
                    isActive
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-slate-400 dark:text-slate-500 font-medium'
                  }`}
                >
                  {renderQuickMenuIcon(catalogItem.iconKey, 'w-5 h-5')}
                  <span className="text-[10px] leading-none whitespace-nowrap">
                    {catalogItem.shortLabel}
                  </span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-colors cursor-pointer ${
                mobileMenuOpen
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-slate-400 dark:text-slate-500 font-medium'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span className="text-[10px] leading-none whitespace-nowrap">Menu</span>
            </button>
          </nav>
        </>
      )}

      {/* Area Konten Utama Halaman */}
      <main
        className={
          showAuthGate
            ? 'hidden'
            : `flex-1 min-w-0 w-full transition-all duration-200 print:block print:w-full print:ml-0 px-4 py-4 sm:px-5 sm:py-5 md:px-8 md:py-7 print:p-0 pb-22 md:pb-8 print:pb-0 ${
                sidebarCollapsed ? 'md:ml-16' : 'md:ml-64'
              }`
        }
      >
        {children}
      </main>

      <ConfirmModal
        open={logoutConfirmOpen}
        title="Keluar dari akun?"
        description="Sesi Anda di perangkat ini akan diakhiri dan Anda perlu masuk kembali melalui halaman login."
        confirmLabel="Ya, Keluar"
        cancelLabel="Batal"
        variant="danger"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={async () => {
          setLogoutConfirmOpen(false);
          await signOut();
        }}
      />
    </div>
  );
}
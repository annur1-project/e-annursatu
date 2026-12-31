'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import * as XLSX from 'xlsx';
import {
  Utensils,
  Clock,
  Play,
  Square,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  RefreshCw,
  Plus,
  Copy,
  Printer,
  FileSpreadsheet,
  Wallet,
  TrendingDown,
  Users,
  UserCheck,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Edit3,
  Lock,
  X,
  Info,
  Search,
  Sun,
  Sunset,
  Award,
  ShieldAlert,
  ArrowRightLeft,
  Moon,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { CustomDatePicker, CustomDropdown } from '@/components/ui';
import { useAuth, TransparencyBanner } from '@/lib/auth';
import {
  DEFAULT_ATURAN_OPERASIONAL,
  subscribePengaturanUpdated,
} from '@/lib/pengaturan';
import { fetchLiveAturanOperasional } from '@/lib/pengaturan-sync';
import {
  type DapurShift,
  type DapurSesiMasak,
  type DapurMenuJadwal,
  type DapurPetugas,
  type DapurAbsenPetugas,
  type DapurKasItem,
  type DapurBukuMasakItem,
  type DapurJualanMalamItem,
  type StatusAbsenPetugas,
  type JenisKasDapur,
  SHIFT_TARGET_TIME,
  DEFAULT_JATAH_MASAK_HARIAN,
  LS_DAPUR_SESI_KEY,
  LS_DAPUR_MENU_KEY,
  LS_DAPUR_ABSEN_KEY,
  LS_DAPUR_KAS_KEY,
  LS_DAPUR_JUALAN_MALAM_KEY,
  KATEGORI_KAS_MASUK,
  KATEGORI_KAS_KELUAR,
  createDapurId,
  isMissingRelationError,
  extractSupabaseError,
  getLocalTodayStr,
  addDaysIso,
  getWeekRangeMondayToSunday,
  formatHariTanggalIndo,
  formatTanggalPendek,
  formatTimeClock,
  formatElapsedHms,
  formatRupiah,
  getShiftDeadlineDate,
  evaluateCookingCompletion,
  computeCookingTimelinessStats,
  computePetugasAnalytics,
  computeBukuMasakSummary,
  computeJualanMalamSummary,
  writeLocalArray,
  fetchTableWithFallback,
  buildAnalitikPetugasWaText,
} from '@/lib/dapur';

type ActiveTab = 'timer' | 'menu' | 'absen' | 'kas';

interface PengurusSourceRow {
  id: string;
  nama_lengkap: string;
  no_wa?: string | null;
  status?: string | null;
  divisi?: string | null;
  jabatan?: string | null;
  jabatan_list?: Array<{
    divisi?: string;
    nama_jabatan?: string;
    is_utama?: boolean;
  }>;
}

interface ToastState {
  id: number;
  type: 'success' | 'error' | 'info';
  title: string;
  message: string;
}

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const NAMA_BULAN_SINGKAT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

function formatMonthLabel(ym: string): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return 'Semua Periode';
  const [y, m] = ym.split('-');
  const idx = parseInt(m, 10) - 1;
  return `${NAMA_BULAN[idx] || m} ${y}`;
}

function formatMonthShortLabel(ym: string): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return 'Semua';
  const [y, m] = ym.split('-');
  const idx = parseInt(m, 10) - 1;
  return `${NAMA_BULAN_SINGKAT[idx] || m} ${y}`;
}

function createUuidFallback(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatWibHhMm(iso?: string | null): string {
  if (!iso) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(iso));
    const hh = parts.find((p) => p.type === 'hour')?.value || '';
    const mm = parts.find((p) => p.type === 'minute')?.value || '';
    return hh && mm ? `${hh}:${mm}` : '';
  } catch {
    return '';
  }
}

function getWibHhMmSsNow(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const hh = parts.find((p) => p.type === 'hour')?.value || '05';
    const mm = parts.find((p) => p.type === 'minute')?.value || '00';
    const ss = parts.find((p) => p.type === 'second')?.value || '00';
    return `${hh}:${mm}:${ss}`;
  } catch {
    return '05:00:00';
  }
}

function formatRibuanInput(raw: string | number): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export default function DapurPage() {
  const { canEditModule, pengurus, activeUnit } = useAuth();
  const canEditDapur = canEditModule('dapur');

  const [authProfile, setAuthProfile] = useState<{
    id?: string;
    role?: string;
    nama_divisi?: string;
    username?: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('timer');
  const [activeTimerShift, setActiveTimerShift] = useState<DapurShift>('pagi');
  const [activeKasBuku, setActiveKasBuku] = useState<'buku1' | 'buku2'>('buku1');
  const [showTimerStats, setShowTimerStats] = useState<boolean>(false);
  const [showTimerHistory, setShowTimerHistory] = useState<boolean>(false);
  const [todayStr, setTodayStr] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastState[]>([]);

  // Core Data States
  const [sesiList, setSesiList] = useState<DapurSesiMasak[]>([]);
  const [menuList, setMenuList] = useState<DapurMenuJadwal[]>([]);
  const [absenList, setAbsenList] = useState<DapurAbsenPetugas[]>([]);
  const [absenDbError, setAbsenDbError] = useState<string | null>(null);
  const [absenSavingKey, setAbsenSavingKey] = useState<string | null>(null);
  const [kasList, setKasList] = useState<DapurKasItem[]>([]);
  const [bukuMasakList, setBukuMasakList] = useState<DapurBukuMasakItem[]>([]);
  const [jualanMalamList, setJualanMalamList] = useState<DapurJualanMalamItem[]>([]);
  const [pengurusSource, setPengurusSource] = useState<PengurusSourceRow[]>([]);
  const [jadwalMasak, setJadwalMasak] = useState<{ pagi: string; sore: string }>({
    pagi: DEFAULT_ATURAN_OPERASIONAL.jadwal.jam_masak_pagi || SHIFT_TARGET_TIME.pagi,
    sore: DEFAULT_ATURAN_OPERASIONAL.jadwal.jam_masak_sore || SHIFT_TARGET_TIME.sore,
  });
  const getTargetMasak = useCallback(
    (shift: DapurShift) =>
      shift === 'pagi'
        ? jadwalMasak.pagi || SHIFT_TARGET_TIME.pagi
        : jadwalMasak.sore || SHIFT_TARGET_TIME.sore,
    [jadwalMasak]
  );

  // Tab 1: Timer Filters & Edit Modal
  const [riwayatFilterShift, setRiwayatFilterShift] = useState<'semua' | DapurShift>('semua');
  const [riwayatFilterStatus, setRiwayatFilterStatus] = useState<'semua' | 'tepat_waktu' | 'terlambat'>('semua');
  const [editingSesi, setEditingSesi] = useState<DapurSesiMasak | null>(null);
  const [sesiStartTimeInput, setSesiStartTimeInput] = useState<string>('');
  const [sesiFinishTimeInput, setSesiFinishTimeInput] = useState<string>('');
  const [sesiMenuInput, setSesiMenuInput] = useState<string>('');
  const [sesiPjInput, setSesiPjInput] = useState<string>('');
  const [sesiCatatanInput, setSesiCatatanInput] = useState<string>('');

  // Tab 2: Menu Modal
  const [showMenuModal, setShowMenuModal] = useState<boolean>(false);
  const [editingMenuId, setEditingMenuId] = useState<string | null>(null);
  const [menuFormTanggal, setMenuFormTanggal] = useState<string>('');
  const [menuFormShift, setMenuFormShift] = useState<DapurShift>('pagi');
  const [menuFormUtama, setMenuFormUtama] = useState<string>('');
  const [menuFormSayur, setMenuFormSayur] = useState<string>('');
  const [menuFormLauk, setMenuFormLauk] = useState<string>('');
  const [menuFormPorsi, setMenuFormPorsi] = useState<string>('250');
  const [menuFormCatatan, setMenuFormCatatan] = useState<string>('');

  // Tab 3: Absen & Petugas States
  const [absenShiftView, setAbsenShiftView] = useState<DapurShift>('pagi');
  const [absenSearch, setAbsenSearch] = useState<string>('');
  const [editingKetTarget, setEditingKetTarget] = useState<{
    petugas: DapurPetugas;
    shift: DapurShift;
    currentKet: string;
  } | null>(null);
  const [ketInput, setKetInput] = useState<string>('');

  // Tab 4: Keuangan Dapur (Buku 1 Masak & Buku 2 Jualan Malam + Legacy Kas)
  const [showBuku1Modal, setShowBuku1Modal] = useState<boolean>(false);
  const [buku1Tipe, setBuku1Tipe] = useState<'jatah_harian' | 'belanja_pagi' | 'belanja_sore'>('jatah_harian');
  const [buku1Tanggal, setBuku1Tanggal] = useState<string>('');
  const [buku1Nominal, setBuku1Nominal] = useState<string>(formatRibuanInput(DEFAULT_JATAH_MASAK_HARIAN));
  const [buku1Uraian, setBuku1Uraian] = useState<string>('');
  const [buku1Pj, setBuku1Pj] = useState<string>('');
  const [buku1Catatan, setBuku1Catatan] = useState<string>('');
  const [buku1Error, setBuku1Error] = useState<string | null>(null);

  const [showBuku2Modal, setShowBuku2Modal] = useState<boolean>(false);
  const [buku2Tipe, setBuku2Tipe] = useState<'omzet_jualan' | 'modal_belanja'>('omzet_jualan');
  const [buku2Tanggal, setBuku2Tanggal] = useState<string>('');
  const [buku2Nominal, setBuku2Nominal] = useState<string>('');
  const [buku2Uraian, setBuku2Uraian] = useState<string>('');
  const [buku2Pj, setBuku2Pj] = useState<string>('');
  const [buku2Catatan, setBuku2Catatan] = useState<string>('');

  const [showSubsidiModal, setShowSubsidiModal] = useState<boolean>(false);
  const [subsidiNominal, setSubsidiNominal] = useState<string>('');
  const [subsidiCatatan, setSubsidiCatatan] = useState<string>('');

  // Legacy Buku Kas Dapur States (tetap dipertahankan untuk arsip lama)
  const [kasFilterJenis, setKasFilterJenis] = useState<'semua' | JenisKasDapur>('semua');
  const [kasFilterPeriode, setKasFilterPeriode] = useState<'bulan_ini' | 'semua'>('bulan_ini');
  const [kasSearch, setKasSearch] = useState<string>('');
  const [showKasModal, setShowKasModal] = useState<boolean>(false);
  const [editingKas, setEditingKas] = useState<DapurKasItem | null>(null);
  const [kasFormTanggal, setKasFormTanggal] = useState<string>('');
  const [kasFormJenis, setKasFormJenis] = useState<JenisKasDapur>('keluar');
  const [kasFormKategori, setKasFormKategori] = useState<string>(KATEGORI_KAS_KELUAR[0]);
  const [kasFormUraian, setKasFormUraian] = useState<string>('');
  const [kasFormNominal, setKasFormNominal] = useState<string>('');
  const [kasFormPj, setKasFormPj] = useState<string>('');
  const [kasFormCatatan, setKasFormCatatan] = useState<string>('');

  // Delete confirmation modal
  const [deleteDialog, setDeleteDialog] = useState<{
    kind: 'menu' | 'kas' | 'buku_masak' | 'jualan_malam';
    id: string;
    label: string;
  } | null>(null);

  const showToast = useCallback((type: ToastState['type'], title: string, message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const formatSupabaseFullError = useCallback((err: unknown): string => {
    if (!err || typeof err !== 'object') {
      return String(err || 'Terjadi kesalahan saat menyimpan ke Supabase.');
    }
    const e = err as {
      message?: string;
      details?: string | null;
      code?: string | null;
      hint?: string | null;
    };
    const parts: string[] = [];
    if (e.message) parts.push(`Pesan: ${e.message}`);
    if (e.details) parts.push(`Detail: ${e.details}`);
    if (e.code) parts.push(`Kode: ${e.code}`);
    if (e.hint) parts.push(`Petunjuk: ${e.hint}`);
    return parts.length > 0 ? parts.join('\n') : JSON.stringify(err);
  }, []);

  // Hydration-safe local date & live 1-second clock ticker
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const now = new Date();
      const t = getLocalTodayStr(now);
      setTodayStr(t);
      setSelectedDate((prev) => prev || t);
      setSelectedMonth((prev) => prev || t.slice(0, 7));
      setNowMs(now.getTime());
    });

    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const fetchAllBukuMasakFromSupabase = useCallback(async (): Promise<{
    rows: DapurBukuMasakItem[];
    error: unknown | null;
  }> => {
    if (!activeUnit) return { rows: [], error: null };
    const pageSize = 1000;
    const allRows: DapurBukuMasakItem[] = [];
    let from = 0;
    while (true) {
      const baseQuery = supabase
        .from('dapur_buku_masak')
        .select('*')
        .eq('kode_unit', activeUnit)
        .order('tanggal', { ascending: true })
        .order('created_at', { ascending: true });
      const hasRange = typeof (baseQuery as { range?: unknown }).range === 'function';
      const { data, error } = hasRange
        ? await baseQuery.range(from, from + pageSize - 1)
        : await baseQuery;
      if (error) {
        return { rows: [], error };
      }
      const chunk = Array.isArray(data) ? (data as DapurBukuMasakItem[]) : [];
      allRows.push(...chunk);
      if (!hasRange || chunk.length < pageSize) break;
      from += pageSize;
    }
    return { rows: allRows, error: null };
  }, [activeUnit]);

  const loadAllData = useCallback(async () => {
    if (!activeUnit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [sesiRes, menuRes, absenRes, kasRes, bukuMasakRes, jualanMalamRes, pengurusRes, authRes] =
        await Promise.all([
          fetchTableWithFallback<DapurSesiMasak>(
            'dapur_sesi_masak',
            LS_DAPUR_SESI_KEY,
            { col: 'tanggal', ascending: false },
            activeUnit
          ),
          fetchTableWithFallback<DapurMenuJadwal>(
            'dapur_menu_jadwal',
            LS_DAPUR_MENU_KEY,
            { col: 'tanggal', ascending: true },
            activeUnit
          ),
          supabase
            .from('dapur_absen_petugas')
            .select('*')
            .eq('kode_unit', activeUnit)
            .order('tanggal', { ascending: false }),
          fetchTableWithFallback<DapurKasItem>(
            'dapur_kas',
            LS_DAPUR_KAS_KEY,
            { col: 'tanggal', ascending: false },
            activeUnit
          ),
          fetchAllBukuMasakFromSupabase(),
          fetchTableWithFallback<DapurJualanMalamItem>(
            'dapur_jualan_malam',
            LS_DAPUR_JUALAN_MALAM_KEY,
            { col: 'tanggal', ascending: false },
            activeUnit
          ),
          supabase
            .from('v_pengurus_lengkap')
            .select('*')
            .eq('kode_unit_asrama', activeUnit),
          supabase.auth.getUser(),
        ]);

      void fetchLiveAturanOperasional(activeUnit).then((aturan) => {
        setJadwalMasak({
          pagi: aturan.jadwal.jam_masak_pagi || SHIFT_TARGET_TIME.pagi,
          sore: aturan.jadwal.jam_masak_sore || SHIFT_TARGET_TIME.sore,
        });
      });

      if (authRes.data?.user) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('id, role, nama_divisi, username')
          .eq('id', authRes.data.user.id)
          .maybeSingle();
        setAuthProfile(
          prof
            ? (prof as { id?: string; role?: string; nama_divisi?: string; username?: string })
            : null
        );
      } else {
        setAuthProfile(null);
      }

      setSesiList(sesiRes.rows);
      setMenuList(menuRes.rows);

      if (!absenRes.error && Array.isArray(absenRes.data)) {
        const rows = absenRes.data as DapurAbsenPetugas[];
        setAbsenList(rows);
        setAbsenDbError(null);
        writeLocalArray(LS_DAPUR_ABSEN_KEY, rows);
      } else {
        const msg = extractSupabaseError(
          absenRes.error,
          'Gagal memuat data absensi petugas dapur dari Supabase.'
        );
        setAbsenDbError(msg);
        const fallbackAbsen = await fetchTableWithFallback<DapurAbsenPetugas>(
          'dapur_absen_petugas',
          LS_DAPUR_ABSEN_KEY,
          { col: 'tanggal', ascending: false },
          activeUnit
        );
        setAbsenList(fallbackAbsen.rows);
      }

      setKasList(kasRes.rows);
      if (bukuMasakRes.error) {
        const fullMsg = formatSupabaseFullError(bukuMasakRes.error);
        console.error('[dapur_buku_masak] Gagal memuat data:', bukuMasakRes.error);
        setBukuMasakList([]);
        showToast('error', 'Gagal Memuat dapur_buku_masak', fullMsg);
      } else {
        setBukuMasakList(bukuMasakRes.rows);
      }
      setJualanMalamList(jualanMalamRes.rows);

      let loadedPengurus: PengurusSourceRow[] = [];
      if (!pengurusRes.error && Array.isArray(pengurusRes.data) && pengurusRes.data.length > 0) {
        loadedPengurus = pengurusRes.data as PengurusSourceRow[];
      } else {
        const [pgFallback, pjFallback] = await Promise.all([
          supabase
            .from('pengurus')
            .select('*')
            .eq('kode_unit_asrama', activeUnit)
            .order('nama_lengkap', { ascending: true }),
          supabase.from('pengurus_jabatan').select('*'),
        ]);
        if (!pgFallback.error && Array.isArray(pgFallback.data)) {
          const jabRows = (
            !pjFallback.error && Array.isArray(pjFallback.data) ? pjFallback.data : []
          ) as Array<{
            pengurus_id?: string;
            divisi?: string;
            nama_jabatan?: string;
            is_utama?: boolean;
          }>;
          loadedPengurus = (pgFallback.data as PengurusSourceRow[]).map((pg) => ({
            ...pg,
            jabatan_list:
              Array.isArray(pg.jabatan_list) && pg.jabatan_list.length > 0
                ? pg.jabatan_list
                : jabRows.filter((j) => String(j.pengurus_id) === String(pg.id)),
          }));
        }
      }

      const activePengurus = loadedPengurus.filter(
        (p) => !p.status || p.status.trim().toLowerCase() === 'aktif'
      );
      setPengurusSource(activePengurus);
    } catch (err) {
      showToast('error', 'Gagal Memuat Data', extractSupabaseError(err, 'Terjadi kendala koneksi.'));
    } finally {
      setLoading(false);
    }
  }, [activeUnit, fetchAllBukuMasakFromSupabase, formatSupabaseFullError, showToast]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadAllData();
      }
    });
    const unsub = subscribePengaturanUpdated(() => {
      if (!activeUnit) return;
      void fetchLiveAturanOperasional(activeUnit).then((aturan) => {
        if (!active) return;
        setJadwalMasak({
          pagi: aturan.jadwal.jam_masak_pagi || SHIFT_TARGET_TIME.pagi,
          sore: aturan.jadwal.jam_masak_sore || SHIFT_TARGET_TIME.sore,
        });
      });
    });
    return () => {
      active = false;
      unsub();
    };
  }, [activeUnit, loadAllData]);

  // Persistence helper for upsert/insert/delete across Supabase + localStorage
  const persistUpsert = useCallback(
    async <T extends { id: string }>(
      table: string,
      lsKey: string,
      nextRows: T[],
      itemToSave: T
    ): Promise<void> => {
      const scopedLsKey = activeUnit ? `${lsKey}__${activeUnit}` : lsKey;
      writeLocalArray(scopedLsKey, nextRows);
      try {
        const payload = activeUnit ? { ...itemToSave, kode_unit: activeUnit } : itemToSave;
        const { error } = await supabase.from(table).upsert(payload, { onConflict: 'id' });
        if (error && !isMissingRelationError(error)) {
          throw error;
        }
      } catch {
        // Fallback ke localStorage tetap berjalan otomatis
      }
    },
    [activeUnit]
  );

  const persistDelete = useCallback(
    async <T extends { id: string }>(
      table: string,
      lsKey: string,
      nextRows: T[],
      id: string
    ): Promise<void> => {
      const scopedLsKey = activeUnit ? `${lsKey}__${activeUnit}` : lsKey;
      writeLocalArray(scopedLsKey, nextRows);
      try {
        let q = supabase.from(table).delete().eq('id', id);
        if (activeUnit) q = q.eq('kode_unit', activeUnit);
        await q;
      } catch {
        // Fallback ke localStorage tetap berjalan otomatis
      }
    },
    [activeUnit]
  );

  const isSuperAdmin = useMemo(() => {
    const roleVal = String(authProfile?.role || '').trim().toLowerCase();
    const divVal = String(authProfile?.nama_divisi || '').trim().toLowerCase();
    const userVal = String(authProfile?.username || '').trim().toLowerCase();
    const pgRecord = (pengurus as unknown as Record<string, unknown> | null) || null;
    const pgRole = String(pgRecord?.role || '').trim().toLowerCase();
    const pgJab = String(pgRecord?.jabatan || pgRecord?.nama_jabatan || '').trim().toLowerCase();
    const pgDiv = String(pgRecord?.divisi || '').trim().toLowerCase();

    const checkText = (txt: string) =>
      txt === 'super_admin' ||
      txt === 'superadmin' ||
      txt === 'admin' ||
      txt.includes('super_admin') ||
      txt.includes('super admin') ||
      (txt.includes('kepala pondok') && !txt.includes('wakil')) ||
      (txt.includes('pengasuh') && !txt.includes('wakil'));

    if (
      checkText(roleVal) ||
      checkText(divVal) ||
      checkText(userVal) ||
      checkText(pgRole) ||
      checkText(pgJab) ||
      checkText(pgDiv)
    ) {
      return true;
    }

    if (pengurus) {
      const matched = pengurusSource.find(
        (p) =>
          (pengurus.id && String(p.id) === String(pengurus.id)) ||
          (pengurus.nama_lengkap &&
            p.nama_lengkap.trim().toLowerCase() === pengurus.nama_lengkap.trim().toLowerCase())
      );
      if (matched) {
        const jabs = Array.isArray(matched.jabatan_list) ? matched.jabatan_list : [];
        const allTexts = [
          matched.divisi || '',
          matched.jabatan || '',
          ...jabs.flatMap((j) => [j.divisi || '', j.nama_jabatan || '']),
        ]
          .join(' ')
          .toLowerCase();
        if (checkText(allTexts)) return true;
      }
    }

    return false;
  }, [authProfile, pengurus, pengurusSource]);

  const canOperateDapur = canEditDapur || isSuperAdmin;
  const isTodaySelected = Boolean(todayStr && selectedDate === todayStr);
  const isPastOrTodaySelected = Boolean(selectedDate && (!todayStr || selectedDate <= todayStr));
  const canOperateSelectedDate = Boolean(
    canOperateDapur && isPastOrTodaySelected && (isSuperAdmin || isTodaySelected)
  );

  // Derived Today/Selected Menu & Session
  const activeMenuPagi = useMemo(
    () => menuList.find((m) => m.tanggal === selectedDate && m.shift === 'pagi') || null,
    [menuList, selectedDate]
  );
  const activeMenuSore = useMemo(
    () => menuList.find((m) => m.tanggal === selectedDate && m.shift === 'sore') || null,
    [menuList, selectedDate]
  );

  const activeSesiPagi = useMemo(
    () => sesiList.find((s) => s.tanggal === selectedDate && s.shift === 'pagi') || null,
    [sesiList, selectedDate]
  );
  const activeSesiSore = useMemo(
    () => sesiList.find((s) => s.tanggal === selectedDate && s.shift === 'sore') || null,
    [sesiList, selectedDate]
  );

  // Petugas Dapur Otomatis dari Tabel Pengurus (Status Aktif & Jabatan Divisi / Sie Dapur)
  const petugasList = useMemo<DapurPetugas[]>(() => {
    const rows: DapurPetugas[] = [];
    for (const p of pengurusSource) {
      const isAktif = !p.status || p.status.trim().toLowerCase() === 'aktif';
      if (!isAktif) continue;

      const jabList = Array.isArray(p.jabatan_list) ? p.jabatan_list : [];
      const dapurJab = jabList.find((j) => {
        const div = (j.divisi || '').toLowerCase();
        const jab = (j.nama_jabatan || '').toLowerCase();
        return div.includes('dapur') || jab.includes('dapur');
      });

      const directDiv = (p.divisi || '').toLowerCase();
      const directJab = (p.jabatan || '').toLowerCase();
      const hasDirectDapur = directDiv.includes('dapur') || directJab.includes('dapur');

      if (!dapurJab && !hasDirectDapur) continue;

      rows.push({
        id: String(p.id),
        nama: p.nama_lengkap,
        divisi: dapurJab?.divisi || p.divisi || 'Sie Dapur',
        jabatan: dapurJab?.nama_jabatan || p.jabatan || 'Petugas Dapur',
        no_wa: p.no_wa || '',
        sumber: 'pengurus',
        aktif: true,
      });
    }
    return rows.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [pengurusSource]);

  const normalizedAbsenList = useMemo<DapurAbsenPetugas[]>(() => {
    return absenList.map((a) => {
      const matched = petugasList.find(
        (pt) =>
          a.petugas_id === pt.id ||
          a.petugas_id === `pg-${pt.id}` ||
          (a.petugas_nama &&
            a.petugas_nama.trim().toLowerCase() === pt.nama.trim().toLowerCase())
      );
      if (!matched) return a;
      if (a.petugas_id === matched.id && a.petugas_nama === matched.nama) return a;
      return {
        ...a,
        petugas_id: matched.id,
        petugas_nama: matched.nama,
      };
    });
  }, [absenList, petugasList]);

  // Cooking Timeliness Analytics (Selected Month)
  const timelinessStats = useMemo(
    () => computeCookingTimelinessStats(sesiList, selectedMonth),
    [sesiList, selectedMonth]
  );

  // Petugas Analytics & Automated Behavior Analysis (Selected Month)
  const { rekap: petugasRekap, analisis: analisisOtomatis } = useMemo(
    () => computePetugasAnalytics(petugasList, normalizedAbsenList, selectedMonth),
    [petugasList, normalizedAbsenList, selectedMonth]
  );

  // Buku Kas Dapur Running Balance & Summary
  const kasAllChrono = useMemo(() => {
    const sortedAsc = [...kasList].sort((a, b) => {
      if (a.tanggal !== b.tanggal) return a.tanggal < b.tanggal ? -1 : 1;
      return String(a.created_at || '').localeCompare(String(b.created_at || ''));
    });
    const withBalance: Array<DapurKasItem & { saldoBerjalan: number }> = [];
    let saldo = 0;
    for (const item of sortedAsc) {
      const nom = Number(item.nominal || 0);
      saldo += item.jenis === 'masuk' ? nom : -nom;
      withBalance.push({ ...item, saldoBerjalan: saldo });
    }
    return {
      ascWithBalance: withBalance,
      saldoAkhir: saldo,
      totalMasukAll: sortedAsc
        .filter((i) => i.jenis === 'masuk')
        .reduce((s, i) => s + Number(i.nominal || 0), 0),
      totalKeluarAll: sortedAsc
        .filter((i) => i.jenis === 'keluar')
        .reduce((s, i) => s + Number(i.nominal || 0), 0),
    };
  }, [kasList]);

  const kasFiltered = useMemo(() => {
    const q = kasSearch.trim().toLowerCase();
    return [...kasAllChrono.ascWithBalance]
      .reverse()
      .filter((item) => {
        if (kasFilterPeriode === 'bulan_ini' && selectedMonth && !item.tanggal.startsWith(selectedMonth)) {
          return false;
        }
        if (kasFilterJenis !== 'semua' && item.jenis !== kasFilterJenis) return false;
        if (q) {
          const hay = `${item.uraian} ${item.kategori} ${item.penanggung_jawab} ${item.catatan}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [kasAllChrono.ascWithBalance, kasFilterPeriode, selectedMonth, kasFilterJenis, kasSearch]);

  const kasPeriodeSummary = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    for (const item of kasFiltered) {
      if (item.jenis === 'masuk') masuk += Number(item.nominal || 0);
      else keluar += Number(item.nominal || 0);
    }
    return { masuk, keluar };
  }, [kasFiltered]);

  // 2 Pembukuan Terhubung: Buku 1 (Dompet Belanja Masak Harian) & Buku 2 (Kas Jualan Malam)
  // Ringkasan "Hari Ini" selalu memakai tanggal lokal WIB (Asia/Jakarta), bukan UTC atau filter bulan.
  const todayWib = todayStr || getLocalTodayStr();
  const bukuMasakSummary = useMemo(
    () => computeBukuMasakSummary(bukuMasakList, todayWib),
    [bukuMasakList, todayWib]
  );

  const jualanMalamSummary = useMemo(
    () => computeJualanMalamSummary(jualanMalamList, selectedDate),
    [jualanMalamList, selectedDate]
  );

  const bukuMasakDisplay = useMemo(
    () =>
      [...bukuMasakSummary.ascWithBalance]
        .reverse()
        .filter((item) => (!selectedMonth ? true : item.tanggal.startsWith(selectedMonth))),
    [bukuMasakSummary.ascWithBalance, selectedMonth]
  );

  const jualanMalamDisplay = useMemo(
    () =>
      [...jualanMalamSummary.ascWithBalance]
        .reverse()
        .filter((item) => (!selectedMonth ? true : item.tanggal.startsWith(selectedMonth))),
    [jualanMalamSummary.ascWithBalance, selectedMonth]
  );

  // =========================================================
  // HANDLERS TAB 1: MULAI / SELESAI MEMASAK REAL-TIME & BACKDATE ADMIN UTAMA
  // =========================================================
  const handleStartCooking = async (shift: DapurShift) => {
    if (!selectedDate) return;
    if (!canOperateSelectedDate) {
      showToast(
        'error',
        'Akses Terbatas Hari Berjalan',
        'Input operasional tanggal sebelumnya hanya dapat dilakukan oleh Admin Utama.'
      );
      return;
    }
    setSaving(true);
    try {
      const isBackdated = Boolean(todayStr && selectedDate < todayStr && isSuperAdmin);
      const nowIso = isBackdated
        ? new Date(`${selectedDate}T${getWibHhMmSsNow()}+07:00`).toISOString()
        : new Date().toISOString();
      const linkedMenu = shift === 'pagi' ? activeMenuPagi : activeMenuSore;
      const existing = shift === 'pagi' ? activeSesiPagi : activeSesiSore;
      const menuText = linkedMenu
        ? [linkedMenu.menu_utama, linkedMenu.sayur_pendamping, linkedMenu.lauk_tambahan]
            .filter(Boolean)
            .join(' + ')
        : existing?.menu_ringkas || '';

      const nextItem: DapurSesiMasak = {
        id: existing?.id || createDapurId('sesi'),
        tanggal: selectedDate,
        shift,
        target_selesai: getTargetMasak(shift),
        started_at: nowIso,
        finished_at: null,
        durasi_menit: 0,
        status_waktu: 'sedang_masak',
        selisih_menit: 0,
        menu_ringkas: menuText,
        petugas_pj: existing?.petugas_pj || '',
        catatan: existing?.catatan || '',
        created_at: existing?.created_at || nowIso,
      };

      const nextList = [nextItem, ...sesiList.filter((s) => s.id !== nextItem.id)];
      setSesiList(nextList);
      await persistUpsert('dapur_sesi_masak', LS_DAPUR_SESI_KEY, nextList, nextItem);
      showToast(
        'info',
        `Masak ${shift === 'pagi' ? 'Pagi' : 'Sore'} Dimulai`,
        `Waktu mulai tercatat pukul ${formatTimeClock(nowIso)} WIB (${formatTanggalPendek(selectedDate)}). Batas matang ${getTargetMasak(shift)} WIB.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFinishCooking = async (shift: DapurShift) => {
    const existing = shift === 'pagi' ? activeSesiPagi : activeSesiSore;
    if (!existing || !existing.started_at) return;
    if (!canOperateSelectedDate) {
      showToast(
        'error',
        'Akses Terbatas Hari Berjalan',
        'Input operasional tanggal sebelumnya hanya dapat dilakukan oleh Admin Utama.'
      );
      return;
    }
    setSaving(true);
    try {
      const isBackdated = Boolean(todayStr && existing.tanggal < todayStr && isSuperAdmin);
      const finishedIso = isBackdated
        ? new Date(`${existing.tanggal}T${getWibHhMmSsNow()}+07:00`).toISOString()
        : new Date().toISOString();
      const evalResult = evaluateCookingCompletion(
        existing.tanggal,
        shift,
        existing.started_at,
        finishedIso,
        getTargetMasak(shift)
      );

      const nextItem: DapurSesiMasak = {
        ...existing,
        finished_at: finishedIso,
        target_selesai: evalResult.target_selesai,
        durasi_menit: evalResult.durasi_menit,
        status_waktu: evalResult.status_waktu,
        selisih_menit: evalResult.selisih_menit,
      };

      const nextList = [nextItem, ...sesiList.filter((s) => s.id !== nextItem.id)];
      setSesiList(nextList);
      await persistUpsert('dapur_sesi_masak', LS_DAPUR_SESI_KEY, nextList, nextItem);

      const isOnTime = evalResult.status_waktu === 'tepat_waktu';
      showToast(
        isOnTime ? 'success' : 'error',
        isOnTime
          ? `Masak ${shift === 'pagi' ? 'Pagi' : 'Sore'} Tepat Waktu`
          : `Masak ${shift === 'pagi' ? 'Pagi' : 'Sore'} Terlambat +${evalResult.selisih_menit} Menit`,
        `Selesai pukul ${formatTimeClock(finishedIso)} WIB (Durasi ${evalResult.durasi_menit} menit).`
      );
    } finally {
      setSaving(false);
    }
  };

  const openEditSesiModal = (sesi: DapurSesiMasak) => {
    setEditingSesi(sesi);
    setSesiStartTimeInput(formatWibHhMm(sesi.started_at) || (sesi.shift === 'pagi' ? '04:00' : '15:00'));
    setSesiFinishTimeInput(formatWibHhMm(sesi.finished_at) || '');
    setSesiMenuInput(sesi.menu_ringkas || '');
    setSesiPjInput(sesi.petugas_pj || '');
    setSesiCatatanInput(sesi.catatan || '');
  };

  const openAdminBackdateSesiModal = (
    shift: DapurShift,
    existing: DapurSesiMasak | null,
    menu: DapurMenuJadwal | null
  ) => {
    if (!isSuperAdmin || !selectedDate) return;
    if (existing) {
      openEditSesiModal(existing);
      return;
    }
    const defaultStart = shift === 'pagi' ? '04:00' : '15:00';
    const targetJam = getTargetMasak(shift);
    const defaultFinish = targetJam;
    const menuText = menu
      ? [menu.menu_utama, menu.sayur_pendamping, menu.lauk_tambahan].filter(Boolean).join(' + ')
      : '';
    const startIso = new Date(`${selectedDate}T${defaultStart}:00+07:00`).toISOString();
    const finishIso = new Date(`${selectedDate}T${defaultFinish}:00+07:00`).toISOString();
    const evalResult = evaluateCookingCompletion(
      selectedDate,
      shift,
      startIso,
      finishIso,
      targetJam
    );

    const draftSesi: DapurSesiMasak = {
      id: createDapurId('sesi'),
      tanggal: selectedDate,
      shift,
      target_selesai: targetJam,
      started_at: startIso,
      finished_at: finishIso,
      durasi_menit: evalResult.durasi_menit,
      status_waktu: evalResult.status_waktu,
      selisih_menit: evalResult.selisih_menit,
      menu_ringkas: menuText,
      petugas_pj: pengurus?.nama_lengkap || '',
      catatan: '',
      created_at: new Date().toISOString(),
    };
    setEditingSesi(draftSesi);
    setSesiStartTimeInput(defaultStart);
    setSesiFinishTimeInput(defaultFinish);
    setSesiMenuInput(menuText);
    setSesiPjInput(pengurus?.nama_lengkap || '');
    setSesiCatatanInput('');
  };

  const handleSaveEditSesi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSesi) return;
    const canEditTargetSesi =
      canOperateDapur && (isSuperAdmin || (todayStr && editingSesi.tanggal === todayStr));
    if (!canEditTargetSesi) {
      showToast(
        'error',
        'Akses Terbatas',
        'Perubahan sesi pada tanggal lalu hanya dapat disimpan oleh Admin Utama.'
      );
      return;
    }
    setSaving(true);
    try {
      let nextItem: DapurSesiMasak = {
        ...editingSesi,
        menu_ringkas: sesiMenuInput.trim(),
        petugas_pj: sesiPjInput.trim(),
        catatan: sesiCatatanInput.trim(),
      };

      if (isSuperAdmin && sesiStartTimeInput) {
        const startIso = new Date(
          `${editingSesi.tanggal}T${sesiStartTimeInput}:00+07:00`
        ).toISOString();
        const finishIso = sesiFinishTimeInput
          ? new Date(`${editingSesi.tanggal}T${sesiFinishTimeInput}:00+07:00`).toISOString()
          : null;

        if (finishIso) {
          const evalResult = evaluateCookingCompletion(
            editingSesi.tanggal,
            editingSesi.shift,
            startIso,
            finishIso,
            getTargetMasak(editingSesi.shift)
          );
          nextItem = {
            ...nextItem,
            started_at: startIso,
            finished_at: finishIso,
            target_selesai: evalResult.target_selesai,
            durasi_menit: evalResult.durasi_menit,
            status_waktu: evalResult.status_waktu,
            selisih_menit: evalResult.selisih_menit,
          };
        } else {
          nextItem = {
            ...nextItem,
            started_at: startIso,
            finished_at: null,
            durasi_menit: 0,
            status_waktu: 'sedang_masak',
            selisih_menit: 0,
          };
        }
      }

      const nextList = [nextItem, ...sesiList.filter((s) => s.id !== nextItem.id)];
      setSesiList(nextList);
      await persistUpsert('dapur_sesi_masak', LS_DAPUR_SESI_KEY, nextList, nextItem);
      setEditingSesi(null);
      showToast(
        'success',
        'Sesi Masak Disimpan',
        `Data sesi masak ${nextItem.shift === 'pagi' ? 'Pagi' : 'Sore'} (${formatTanggalPendek(nextItem.tanggal)}) berhasil diperbarui.`
      );
    } finally {
      setSaving(false);
    }
  };

  // =========================================================
  // HANDLERS TAB 2: JADWAL HARIAN MENU
  // =========================================================
  const weekDays = useMemo(
    () => (selectedDate ? getWeekRangeMondayToSunday(selectedDate) : []),
    [selectedDate]
  );

  const openMenuModal = (tanggal: string, shift: DapurShift, existing?: DapurMenuJadwal | null) => {
    if (!canOperateDapur || (!isSuperAdmin && todayStr && tanggal < todayStr)) {
      showToast(
        'error',
        'Akses Terbatas',
        'Perubahan menu untuk tanggal sebelumnya hanya dapat dilakukan oleh Admin Utama.'
      );
      return;
    }
    setEditingMenuId(existing?.id || null);
    setMenuFormTanggal(tanggal);
    setMenuFormShift(shift);
    setMenuFormUtama(existing?.menu_utama || '');
    setMenuFormSayur(existing?.sayur_pendamping || '');
    setMenuFormLauk(existing?.lauk_tambahan || '');
    setMenuFormPorsi(String(existing?.estimasi_porsi || 250));
    setMenuFormCatatan(existing?.catatan_belanja || '');
    setShowMenuModal(true);
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOperateDapur) return;
    if (!isSuperAdmin && todayStr && menuFormTanggal < todayStr) {
      showToast(
        'error',
        'Tanggal Terkunci',
        'Perubahan menu untuk tanggal sebelumnya hanya dapat dilakukan oleh Admin Utama.'
      );
      return;
    }
    if (!menuFormUtama.trim()) {
      showToast('error', 'Validasi Menu', 'Menu utama wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const existingBySlot = menuList.find(
        (m) => m.tanggal === menuFormTanggal && m.shift === menuFormShift
      );
      const id = editingMenuId || existingBySlot?.id || createDapurId('menu');
      const nextItem: DapurMenuJadwal = {
        id,
        tanggal: menuFormTanggal,
        shift: menuFormShift,
        menu_utama: menuFormUtama.trim(),
        sayur_pendamping: menuFormSayur.trim(),
        lauk_tambahan: menuFormLauk.trim(),
        estimasi_porsi: Math.max(1, parseInt(menuFormPorsi || '250', 10) || 250),
        catatan_belanja: menuFormCatatan.trim(),
        created_at: existingBySlot?.created_at || new Date().toISOString(),
      };
      const nextList = [...menuList.filter((m) => m.id !== id), nextItem];
      setMenuList(nextList);
      await persistUpsert('dapur_menu_jadwal', LS_DAPUR_MENU_KEY, nextList, nextItem);
      setShowMenuModal(false);
      showToast('success', 'Jadwal Menu Tersimpan', `Menu ${menuFormShift} untuk ${formatTanggalPendek(menuFormTanggal)} diperbarui.`);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLastWeekMenu = async () => {
    if (weekDays.length !== 7 || !canOperateDapur) return;
    let copiedCount = 0;
    const nextList = [...menuList];
    const itemsToSync: DapurMenuJadwal[] = [];

    for (const targetDay of weekDays) {
      if (!isSuperAdmin && todayStr && targetDay < todayStr) continue;
      const prevWeekDay = addDaysIso(targetDay, -7);
      for (const shift of ['pagi', 'sore'] as DapurShift[]) {
        const already = nextList.find((m) => m.tanggal === targetDay && m.shift === shift);
        const source = menuList.find((m) => m.tanggal === prevWeekDay && m.shift === shift);
        if (!already && source) {
          const cloned: DapurMenuJadwal = {
            ...source,
            id: createDapurId('menu'),
            tanggal: targetDay,
            created_at: new Date().toISOString(),
          };
          nextList.push(cloned);
          itemsToSync.push(cloned);
          copiedCount += 1;
        }
      }
    }

    if (copiedCount === 0) {
      showToast(
        'info',
        'Tidak Ada Slot Disalin',
        'Menu minggu sebelumnya kosong atau jadwal minggu ini sudah terisi penuh.'
      );
      return;
    }

    setSaving(true);
    try {
      setMenuList(nextList);
      writeLocalArray(LS_DAPUR_MENU_KEY, nextList);
      for (const item of itemsToSync) {
        await persistUpsert('dapur_menu_jadwal', LS_DAPUR_MENU_KEY, nextList, item);
      }
      showToast('success', 'Pola Menu Disalin', `${copiedCount} jadwal menu dari minggu lalu disalin ke minggu ini.`);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyMenuWa = async () => {
    const lines: string[] = [
      `*JADWAL MENU DAPUR e-PONDOK AN-NUR 1*`,
      `Minggu: ${formatTanggalPendek(weekDays[0])} - ${formatTanggalPendek(weekDays[6])}`,
      ``,
    ];
    for (const day of weekDays) {
      const p = menuList.find((m) => m.tanggal === day && m.shift === 'pagi');
      const s = menuList.find((m) => m.tanggal === day && m.shift === 'sore');
      lines.push(`*${formatHariTanggalIndo(day)}*`);
      lines.push(
        `- Pagi (05:45): ${
          p
            ? [p.menu_utama, p.sayur_pendamping, p.lauk_tambahan].filter(Boolean).join(' + ')
            : '_Belum dijadwalkan_'
        }`
      );
      lines.push(
        `- Sore (16:45): ${
          s
            ? [s.menu_utama, s.sayur_pendamping, s.lauk_tambahan].filter(Boolean).join(' + ')
            : '_Belum dijadwalkan_'
        }`
      );
      lines.push('');
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('success', 'Teks WA berhasil disalin', '');
    } catch {
      showToast('error', 'Gagal Menyalin', 'Browser memblokir akses clipboard.');
    }
  };

  // =========================================================
  // HANDLERS TAB 3: ABSENSI LANGSUNG KE SUPABASE + ANALISIS OTOMATIS
  // =========================================================
  const upsertAbsenRecordToSupabase = useCallback(
    async (params: {
      tanggal: string;
      shift: DapurShift;
      petugas: DapurPetugas;
      status: StatusAbsenPetugas;
      jamCatat: string;
      keterangan: string;
    }): Promise<DapurAbsenPetugas> => {
      const { tanggal, shift, petugas, status, jamCatat, keterangan } = params;

      const { data: existingRows, error: findErr } = await supabase
        .from('dapur_absen_petugas')
        .select('id')
        .eq('kode_unit', activeUnit)
        .eq('tanggal', tanggal)
        .eq('shift', shift)
        .in('petugas_id', [petugas.id, `pg-${petugas.id}`])
        .limit(1);

      if (findErr) throw findErr;

      if (existingRows && existingRows.length > 0) {
        const existingId = existingRows[0].id;
        const { data: updated, error: updErr } = await supabase
          .from('dapur_absen_petugas')
          .update({
            petugas_id: petugas.id,
            petugas_nama: petugas.nama,
            status,
            jam_catat: jamCatat,
            keterangan,
          })
          .eq('id', existingId)
          .select('*')
          .single();
        if (updErr) throw updErr;
        return updated as DapurAbsenPetugas;
      }

      const basePayload = {
        tanggal,
        shift,
        petugas_id: petugas.id,
        petugas_nama: petugas.nama,
        status,
        jam_catat: jamCatat,
        keterangan,
        kode_unit: activeUnit,
      };

      const { data: inserted, error: insErr } = await supabase
        .from('dapur_absen_petugas')
        .insert(basePayload)
        .select('*')
        .single();

      if (!insErr && inserted) {
        return inserted as DapurAbsenPetugas;
      }

      if (insErr?.code === '23502') {
        const { data: retried, error: retryErr } = await supabase
          .from('dapur_absen_petugas')
          .insert({ id: createUuidFallback(), ...basePayload })
          .select('*')
          .single();
        if (retryErr) throw retryErr;
        return retried as DapurAbsenPetugas;
      }

      if (insErr?.code === '23505') {
        const { data: updatedConflict, error: conflictUpdErr } = await supabase
          .from('dapur_absen_petugas')
          .update({
            petugas_nama: petugas.nama,
            status,
            jam_catat: jamCatat,
            keterangan,
          })
          .eq('tanggal', tanggal)
          .eq('shift', shift)
          .eq('petugas_id', petugas.id)
          .select('*')
          .single();
        if (conflictUpdErr) throw conflictUpdErr;
        return updatedConflict as DapurAbsenPetugas;
      }

      throw insErr;
    },
    []
  );

  const handleMarkAbsen = async (
    petugas: DapurPetugas,
    shift: DapurShift,
    status: StatusAbsenPetugas
  ) => {
    if (!selectedDate) return;
    if (!canOperateSelectedDate) {
      showToast(
        'error',
        'Akses Terbatas Hari Berjalan',
        'Absensi petugas pada tanggal sebelumnya hanya dapat diisi oleh Admin Utama.'
      );
      return;
    }
    const nowTime = formatTimeClock(new Date().toISOString(), false);
    const existing = normalizedAbsenList.find(
      (a) => a.tanggal === selectedDate && a.shift === shift && a.petugas_id === petugas.id
    );
    const optimisticId = existing?.id || createUuidFallback();
    const optimisticItem: DapurAbsenPetugas = {
      id: optimisticId,
      tanggal: selectedDate,
      shift,
      petugas_id: petugas.id,
      petugas_nama: petugas.nama,
      status,
      jam_catat: nowTime,
      keterangan: existing?.keterangan || '',
      created_at: existing?.created_at || new Date().toISOString(),
    };

    const prevAbsenSnapshot = absenList;
    const optimisticList = [
      optimisticItem,
      ...absenList.filter(
        (a) =>
          a.id !== optimisticId &&
          !(
            a.tanggal === selectedDate &&
            a.shift === shift &&
            (a.petugas_id === petugas.id || a.petugas_id === `pg-${petugas.id}`)
          )
      ),
    ];
    setAbsenList(optimisticList);
    setAbsenSavingKey(`${petugas.id}-${shift}`);

    try {
      const savedRow = await upsertAbsenRecordToSupabase({
        tanggal: selectedDate,
        shift,
        petugas,
        status,
        jamCatat: nowTime,
        keterangan: existing?.keterangan || '',
      });
      setAbsenDbError(null);
      setAbsenList((prev) => {
        const merged = [
          savedRow,
          ...prev.filter(
            (a) =>
              a.id !== savedRow.id &&
              a.id !== optimisticId &&
              !(
                a.tanggal === selectedDate &&
                a.shift === shift &&
                (a.petugas_id === petugas.id || a.petugas_id === `pg-${petugas.id}`)
              )
          ),
        ];
        writeLocalArray(LS_DAPUR_ABSEN_KEY, merged);
        return merged;
      });
    } catch (err) {
      setAbsenList(prevAbsenSnapshot);
      const errMsg = extractSupabaseError(err, 'Gagal menyimpan absensi ke database Supabase.');
      setAbsenDbError(errMsg);
      showToast('error', 'Gagal Menyimpan Absensi', errMsg);
    } finally {
      setAbsenSavingKey(null);
    }
  };

  const handleMarkAllHadir = async (shift: DapurShift) => {
    if (!selectedDate || petugasList.length === 0) return;
    if (!canOperateSelectedDate) {
      showToast(
        'error',
        'Akses Terbatas Hari Berjalan',
        'Absensi petugas pada tanggal sebelumnya hanya dapat diisi oleh Admin Utama.'
      );
      return;
    }
    const nowTime = formatTimeClock(new Date().toISOString(), false);
    const activeRoster = petugasList.filter((x) => x.aktif !== false);
    setSaving(true);
    try {
      const { data: existingRows, error: fetchErr } = await supabase
        .from('dapur_absen_petugas')
        .select('*')
        .eq('tanggal', selectedDate)
        .eq('shift', shift);
      if (fetchErr) throw fetchErr;

      const existingDb = (existingRows || []) as DapurAbsenPetugas[];
      const savedRows: DapurAbsenPetugas[] = [];

      const toInsert: Array<{
        tanggal: string;
        shift: DapurShift;
        petugas_id: string;
        petugas_nama: string;
        status: StatusAbsenPetugas;
        jam_catat: string;
        keterangan: string;
      }> = [];

      for (const p of activeRoster) {
        const found = existingDb.find(
          (r) =>
            r.petugas_id === p.id ||
            r.petugas_id === `pg-${p.id}` ||
            (r.petugas_nama && r.petugas_nama.trim().toLowerCase() === p.nama.trim().toLowerCase())
        );
        if (found) {
          const { data: updated, error: updErr } = await supabase
            .from('dapur_absen_petugas')
            .update({
              petugas_id: p.id,
              petugas_nama: p.nama,
              status: 'hadir',
              jam_catat: nowTime,
            })
            .eq('id', found.id)
            .select('*')
            .single();
          if (updErr) throw updErr;
          if (updated) savedRows.push(updated as DapurAbsenPetugas);
        } else {
          const localExisting = normalizedAbsenList.find(
            (a) => a.tanggal === selectedDate && a.shift === shift && a.petugas_id === p.id
          );
          toInsert.push({
            tanggal: selectedDate,
            shift,
            petugas_id: p.id,
            petugas_nama: p.nama,
            status: 'hadir',
            jam_catat: nowTime,
            keterangan: localExisting?.keterangan || '',
          });
        }
      }

      if (toInsert.length > 0) {
        const { data: inserted, error: insErr } = await supabase
          .from('dapur_absen_petugas')
          .insert(toInsert)
          .select('*');
        if (!insErr && Array.isArray(inserted)) {
          savedRows.push(...(inserted as DapurAbsenPetugas[]));
        } else if (insErr?.code === '23502') {
          const withIds = toInsert.map((row) => ({ id: createUuidFallback(), ...row }));
          const { data: retried, error: retryErr } = await supabase
            .from('dapur_absen_petugas')
            .insert(withIds)
            .select('*');
          if (retryErr) throw retryErr;
          if (Array.isArray(retried)) savedRows.push(...(retried as DapurAbsenPetugas[]));
        } else if (insErr) {
          throw insErr;
        }
      }

      setAbsenDbError(null);
      setAbsenList((prev) => {
        const rest = prev.filter((a) => !(a.tanggal === selectedDate && a.shift === shift));
        const merged = [...savedRows, ...rest];
        writeLocalArray(LS_DAPUR_ABSEN_KEY, merged);
        return merged;
      });
      showToast(
        'success',
        `Semua Hadir (${shift === 'pagi' ? 'Pagi' : 'Sore'})`,
        `${activeRoster.length} petugas ditandai Hadir dan tersimpan ke database.`
      );
    } catch (err) {
      const errMsg = extractSupabaseError(err, 'Gagal menyimpan absen massal ke Supabase.');
      setAbsenDbError(errMsg);
      showToast('error', 'Gagal Menyimpan Absensi', errMsg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveKeteranganAbsen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKetTarget || !selectedDate || !canOperateSelectedDate) return;
    const { petugas, shift } = editingKetTarget;
    const existing = normalizedAbsenList.find(
      (a) => a.tanggal === selectedDate && a.shift === shift && a.petugas_id === petugas.id
    );
    const jamCatat = existing?.jam_catat || formatTimeClock(new Date().toISOString(), false);
    const statusToSave: StatusAbsenPetugas = existing?.status || 'izin';

    setSaving(true);
    try {
      const savedRow = await upsertAbsenRecordToSupabase({
        tanggal: selectedDate,
        shift,
        petugas,
        status: statusToSave,
        jamCatat,
        keterangan: ketInput.trim(),
      });
      setAbsenDbError(null);
      setAbsenList((prev) => {
        const merged = [
          savedRow,
          ...prev.filter(
            (a) =>
              a.id !== savedRow.id &&
              !(
                a.tanggal === selectedDate &&
                a.shift === shift &&
                (a.petugas_id === petugas.id || a.petugas_id === `pg-${petugas.id}`)
              )
          ),
        ];
        writeLocalArray(LS_DAPUR_ABSEN_KEY, merged);
        return merged;
      });
      setEditingKetTarget(null);
      showToast('success', 'Keterangan Disimpan', `Catatan untuk ${petugas.nama} tersimpan ke database.`);
    } catch (err) {
      const errMsg = extractSupabaseError(err, 'Gagal menyimpan catatan absensi ke Supabase.');
      setAbsenDbError(errMsg);
      showToast('error', 'Gagal Menyimpan Catatan', errMsg);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyAnalitikWa = async () => {
    const text = buildAnalitikPetugasWaText(
      formatMonthLabel(selectedMonth),
      timelinessStats,
      analisisOtomatis,
      petugasRekap
    );
    try {
      await navigator.clipboard.writeText(text);
      showToast('success', 'Teks WA berhasil disalin', '');
    } catch {
      showToast('error', 'Gagal Menyalin', 'Browser memblokir akses clipboard.');
    }
  };

  // =========================================================
  // HANDLERS TAB 4: BUKU 1 (BELANJA MASAK) & BUKU 2 (JUALAN MALAM)
  // =========================================================
  const openBuku1Modal = (tipe: 'jatah_harian' | 'belanja_pagi' | 'belanja_sore') => {
    if (!canOperateSelectedDate) {
      showToast(
        'error',
        'Akses Terbatas Hari Berjalan',
        'Transaksi Buku 1 pada tanggal lalu hanya dapat dicatat oleh Admin Utama.'
      );
      return;
    }
    setBuku1Tipe(tipe);
    setBuku1Tanggal(selectedDate || todayStr);
    setBuku1Nominal(tipe === 'jatah_harian' ? formatRibuanInput(DEFAULT_JATAH_MASAK_HARIAN) : '');
    setBuku1Uraian(
      tipe === 'jatah_harian'
        ? `Jatah Belanja Masak Harian (${formatTanggalPendek(selectedDate || todayStr)})`
        : tipe === 'belanja_pagi'
        ? 'Belanja Bahan Masak Pagi'
        : 'Belanja Bahan Masak Sore'
    );
    setBuku1Pj(pengurus?.nama_lengkap || 'Sie Dapur');
    setBuku1Catatan('');
    setBuku1Error(null);
    setShowBuku1Modal(true);
  };

  const handleSaveBuku1 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOperateDapur) return;
    const tglSave = buku1Tanggal || selectedDate || todayStr;
    if (!isSuperAdmin && todayStr && tglSave !== todayStr) {
      showToast(
        'error',
        'Tanggal Terkunci',
        'Akun non-admin hanya diperbolehkan mencatat transaksi untuk hari ini.'
      );
      return;
    }
    const nom = parseInt(buku1Nominal.replace(/\D/g, ''), 10) || 0;
    if (!buku1Uraian.trim() || nom <= 0) {
      showToast('error', 'Validasi', 'Uraian dan nominal (> 0) wajib diisi.');
      return;
    }

    const arahVal: 'masuk' | 'keluar' = buku1Tipe === 'jatah_harian' ? 'masuk' : 'keluar';
    const payload: {
      tanggal: string;
      tipe: 'belanja_pagi' | 'belanja_sore' | 'jatah_harian';
      arah: 'masuk' | 'keluar';
      nominal: number;
      uraian: string;
      penanggung_jawab: string;
      catatan: string;
    } = {
      tanggal: tglSave,
      tipe: buku1Tipe,
      arah: arahVal,
      nominal: nom,
      uraian: buku1Uraian.trim(),
      penanggung_jawab: buku1Pj.trim() || 'Sie Dapur',
      catatan: buku1Catatan.trim(),
    };

    setSaving(true);
    setBuku1Error(null);
    try {
      const { data, error } = await supabase
        .from('dapur_buku_masak')
        .insert({ ...payload, kode_unit: activeUnit })
        .select();

      if (error) {
        const fullMsg = formatSupabaseFullError(error);
        console.error('[dapur_buku_masak] Gagal insert:', error);
        setBuku1Error(fullMsg);
        showToast('error', 'Gagal Menyimpan ke dapur_buku_masak', fullMsg);
        return;
      }

      const { rows: refreshedRows, error: fetchError } = await fetchAllBukuMasakFromSupabase();

      if (!fetchError) {
        setBukuMasakList(refreshedRows);
      } else {
        console.error('[dapur_buku_masak] Gagal memuat ulang setelah insert:', fetchError);
        if (Array.isArray(data) && data.length > 0) {
          setBukuMasakList((prev) => [...prev, ...(data as DapurBukuMasakItem[])]);
        }
      }

      setShowBuku1Modal(false);
      setBuku1Error(null);
      showToast(
        'success',
        buku1Tipe === 'jatah_harian' ? 'Jatah Harian Diterima' : 'Belanja Masak Dicatat',
        `${payload.uraian} (${formatRupiah(nom)}) tersimpan di Buku 1 Dompet Belanja Masak.`
      );
    } catch (err) {
      const fullMsg = formatSupabaseFullError(err);
      console.error('[dapur_buku_masak] Exception saat insert:', err);
      setBuku1Error(fullMsg);
      showToast('error', 'Gagal Menyimpan ke dapur_buku_masak', fullMsg);
    } finally {
      setSaving(false);
    }
  };

  const openBuku2Modal = (tipe: 'omzet_jualan' | 'modal_belanja') => {
    if (!canOperateSelectedDate) {
      showToast(
        'error',
        'Akses Terbatas Hari Berjalan',
        'Transaksi Buku 2 pada tanggal lalu hanya dapat dicatat oleh Admin Utama.'
      );
      return;
    }
    setBuku2Tipe(tipe);
    setBuku2Tanggal(selectedDate || todayStr);
    setBuku2Nominal('');
    setBuku2Uraian(
      tipe === 'omzet_jualan'
        ? `Omzet Jualan Malam Dapur (${formatTanggalPendek(selectedDate || todayStr)})`
        : 'Belanja Modal / Bahan Jualan Malam'
    );
    setBuku2Pj(pengurus?.nama_lengkap || 'Sie Dapur');
    setBuku2Catatan('');
    setShowBuku2Modal(true);
  };

  const handleSaveBuku2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOperateDapur) return;
    const tglSave = buku2Tanggal || selectedDate || todayStr;
    if (!isSuperAdmin && todayStr && tglSave !== todayStr) {
      showToast(
        'error',
        'Tanggal Terkunci',
        'Akun non-admin hanya diperbolehkan mencatat transaksi untuk hari ini.'
      );
      return;
    }
    const nom = parseInt(buku2Nominal.replace(/\D/g, ''), 10) || 0;
    if (!buku2Uraian.trim() || nom <= 0) {
      showToast('error', 'Validasi', 'Uraian dan nominal (> 0) wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const nextItem: DapurJualanMalamItem = {
        id: createDapurId('bjual'),
        tanggal: tglSave,
        tipe: buku2Tipe,
        arah: buku2Tipe === 'omzet_jualan' ? 'masuk' : 'keluar',
        nominal: nom,
        uraian: buku2Uraian.trim(),
        penanggung_jawab: buku2Pj.trim() || 'Sie Dapur',
        catatan: buku2Catatan.trim(),
        created_at: new Date().toISOString(),
      };
      const nextList = [nextItem, ...jualanMalamList];
      setJualanMalamList(nextList);
      await persistUpsert('dapur_jualan_malam', LS_DAPUR_JUALAN_MALAM_KEY, nextList, nextItem);
      setShowBuku2Modal(false);
      showToast(
        'success',
        buku2Tipe === 'omzet_jualan' ? 'Omzet Jualan Malam Tercatat' : 'Modal Jualan Malam Tercatat',
        `${nextItem.uraian} (${formatRupiah(nom)}) tersimpan di Buku 2 Kas Jualan Malam.`
      );
    } finally {
      setSaving(false);
    }
  };

  const openSubsidiModal = () => {
    if (!canOperateSelectedDate) {
      showToast(
        'error',
        'Akses Terbatas Hari Berjalan',
        'Subsidi pada tanggal lalu hanya dapat dicatat oleh Admin Utama.'
      );
      return;
    }
    if (!bukuMasakSummary.isMinus) {
      showToast(
        'info',
        'Tidak Perlu Subsidi',
        'Saldo Dompet Belanja Masak Harian masih aman (tidak minus). Dana Kas Jualan Malam tetap utuh.'
      );
      return;
    }
    if (jualanMalamSummary.saldoAkhir <= 0) {
      showToast('error', 'Saldo Jualan Malam Kosong', 'Saldo Kas Jualan Malam belum mencukupi untuk menutup kekurangan.');
      return;
    }
    const defaultAmount = Math.min(bukuMasakSummary.kekurangan, jualanMalamSummary.saldoAkhir);
    setSubsidiNominal(formatRibuanInput(defaultAmount));
    setSubsidiCatatan(`Tutup kekurangan Dompet Belanja Masak (${formatTanggalPendek(selectedDate || todayStr)})`);
    setShowSubsidiModal(true);
  };

  const handleConfirmSubsidi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOperateSelectedDate) return;
    if (!bukuMasakSummary.isMinus) return;

    const nom = parseInt(subsidiNominal.replace(/\D/g, ''), 10) || 0;
    if (nom <= 0) {
      showToast('error', 'Validasi', 'Nominal subsidi harus lebih dari Rp 0.');
      return;
    }
    if (nom > jualanMalamSummary.saldoAkhir) {
      showToast('error', 'Saldo Tidak Cukup', 'Nominal melebihi saldo Kas Jualan Malam yang tersedia.');
      return;
    }

    setSaving(true);
    try {
      const tgl = selectedDate || todayStr || getLocalTodayStr();
      const pjName = pengurus?.nama_lengkap || 'Sie Dapur';

      const buku1Payload = {
        tanggal: tgl,
        tipe: 'subsidi_jualan_malam' as const,
        arah: 'masuk' as const,
        nominal: nom,
        uraian: 'Subsidi dari Kas Jualan Malam Dapur',
        penanggung_jawab: pjName,
        catatan: subsidiCatatan.trim(),
        kode_unit: activeUnit,
      };

      const { data: insertedMasak, error: masakErr } = await supabase
        .from('dapur_buku_masak')
        .insert(buku1Payload)
        .select();

      if (masakErr) {
        const fullMsg = formatSupabaseFullError(masakErr);
        console.error('[dapur_buku_masak] Gagal insert subsidi:', masakErr);
        showToast('error', 'Gagal Menyimpan Subsidi (Buku 1)', fullMsg);
        return;
      }

      const insertedMasakId =
        Array.isArray(insertedMasak) && insertedMasak[0]?.id
          ? String(insertedMasak[0].id)
          : undefined;

      const buku2Payload = {
        tanggal: tgl,
        tipe: 'subsidi_ke_masak' as const,
        arah: 'keluar' as const,
        nominal: nom,
        uraian: 'Penarikan Subsidi Tutup Kekurangan Belanja Masak',
        penanggung_jawab: pjName,
        catatan: subsidiCatatan.trim(),
        kode_unit: activeUnit,
        ...(insertedMasakId ? { linked_masak_id: insertedMasakId } : {}),
      };

      const { data: insertedJual, error: jualErr } = await supabase
        .from('dapur_jualan_malam')
        .insert(buku2Payload)
        .select();

      if (jualErr) {
        const fullMsg = formatSupabaseFullError(jualErr);
        console.error('[dapur_jualan_malam] Gagal insert subsidi:', jualErr);
        showToast('error', 'Gagal Menyimpan Subsidi (Buku 2)', fullMsg);
        return;
      }

      const [refreshedMasak, refreshedJual] = await Promise.all([
        fetchAllBukuMasakFromSupabase(),
        supabase
          .from('dapur_jualan_malam')
          .select('*')
          .eq('kode_unit', activeUnit)
          .order('tanggal', { ascending: false }),
      ]);

      if (!refreshedMasak.error) {
        setBukuMasakList(refreshedMasak.rows);
      } else if (Array.isArray(insertedMasak) && insertedMasak.length > 0) {
        setBukuMasakList((prev) => [...prev, ...(insertedMasak as DapurBukuMasakItem[])]);
      }

      if (!refreshedJual.error && Array.isArray(refreshedJual.data)) {
        const rows = refreshedJual.data as DapurJualanMalamItem[];
        setJualanMalamList(rows);
        writeLocalArray(LS_DAPUR_JUALAN_MALAM_KEY, rows);
      } else if (Array.isArray(insertedJual) && insertedJual.length > 0) {
        const merged = [...(insertedJual as DapurJualanMalamItem[]), ...jualanMalamList];
        setJualanMalamList(merged);
        writeLocalArray(LS_DAPUR_JUALAN_MALAM_KEY, merged);
      }

      setShowSubsidiModal(false);
      showToast(
        'success',
        'Kekurangan Ditutup Otomatis',
        `${formatRupiah(nom)} dipindahkan dari Buku 2 (Kas Jualan Malam) untuk menyeimbangkan Buku 1 (Belanja Masak).`
      );
    } catch (err) {
      const fullMsg = formatSupabaseFullError(err);
      console.error('[dapur_buku_masak] Exception saat simpan subsidi:', err);
      showToast('error', 'Gagal Menyimpan Subsidi', fullMsg);
    } finally {
      setSaving(false);
    }
  };

  // =========================================================
  // HANDLERS TAB 4 LEGACY: BUKU KAS DAPUR
  // =========================================================
  const openKasModal = (jenis: JenisKasDapur, item?: DapurKasItem) => {
    if (!canOperateSelectedDate) {
      showToast(
        'error',
        'Akses Terbatas Hari Berjalan',
        'Kas Dapur pada tanggal lalu hanya dapat dicatat oleh Admin Utama.'
      );
      return;
    }
    setEditingKas(item || null);
    setKasFormTanggal(item?.tanggal || selectedDate || todayStr);
    const j = item?.jenis || jenis;
    setKasFormJenis(j);
    setKasFormKategori(
      item?.kategori || (j === 'masuk' ? KATEGORI_KAS_MASUK[0] : KATEGORI_KAS_KELUAR[0])
    );
    setKasFormUraian(item?.uraian || '');
    setKasFormNominal(item ? String(item.nominal) : '');
    setKasFormPj(item?.penanggung_jawab || '');
    setKasFormCatatan(item?.catatan || '');
    setShowKasModal(true);
  };

  const handleSaveKas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOperateDapur) return;
    const tglSave = kasFormTanggal || selectedDate || todayStr;
    if (!isSuperAdmin && todayStr && tglSave !== todayStr) {
      showToast(
        'error',
        'Tanggal Terkunci',
        'Akun non-admin hanya diperbolehkan mencatat transaksi untuk hari ini.'
      );
      return;
    }
    const nom = parseInt(kasFormNominal.replace(/\D/g, ''), 10) || 0;
    if (!kasFormUraian.trim() || nom <= 0) {
      showToast('error', 'Validasi Kas', 'Uraian transaksi dan nominal (> 0) wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const id = editingKas?.id || createDapurId('kas');
      const nextItem: DapurKasItem = {
        id,
        tanggal: tglSave,
        jenis: kasFormJenis,
        kategori: kasFormKategori,
        uraian: kasFormUraian.trim(),
        nominal: nom,
        penanggung_jawab: kasFormPj.trim() || 'Sie Dapur',
        catatan: kasFormCatatan.trim(),
        created_at: editingKas?.created_at || new Date().toISOString(),
      };
      const nextList = [nextItem, ...kasList.filter((k) => k.id !== id)];
      setKasList(nextList);
      await persistUpsert('dapur_kas', LS_DAPUR_KAS_KEY, nextList, nextItem);
      setShowKasModal(false);
      showToast(
        'success',
        kasFormJenis === 'masuk' ? 'Uang Masuk Dicatat' : 'Belanja Dapur Dicatat',
        `${nextItem.uraian} (${formatRupiah(nom)}) tersimpan di Buku Kas Dapur.`
      );
    } finally {
      setSaving(false);
    }
  };

  // Unified Delete Executor
  const handleConfirmDelete = async () => {
    if (!deleteDialog) return;
    setSaving(true);
    try {
      if (deleteDialog.kind === 'menu') {
        const next = menuList.filter((m) => m.id !== deleteDialog.id);
        setMenuList(next);
        await persistDelete('dapur_menu_jadwal', LS_DAPUR_MENU_KEY, next, deleteDialog.id);
      } else if (deleteDialog.kind === 'kas') {
        const next = kasList.filter((k) => k.id !== deleteDialog.id);
        setKasList(next);
        await persistDelete('dapur_kas', LS_DAPUR_KAS_KEY, next, deleteDialog.id);
      } else if (deleteDialog.kind === 'buku_masak') {
        const { error: delErr } = await supabase
          .from('dapur_buku_masak')
          .delete()
          .eq('id', deleteDialog.id)
          .eq('kode_unit', activeUnit);
        if (delErr) {
          const fullMsg = formatSupabaseFullError(delErr);
          console.error('[dapur_buku_masak] Gagal menghapus:', delErr);
          showToast('error', 'Gagal Menghapus Data Buku 1', fullMsg);
          return;
        }
        const { rows: refreshedRows, error: fetchError } = await fetchAllBukuMasakFromSupabase();
        if (!fetchError) {
          setBukuMasakList(refreshedRows);
        } else {
          setBukuMasakList((prev) => prev.filter((b) => b.id !== deleteDialog.id));
        }
      } else if (deleteDialog.kind === 'jualan_malam') {
        const next = jualanMalamList.filter((b) => b.id !== deleteDialog.id);
        setJualanMalamList(next);
        await persistDelete('dapur_jualan_malam', LS_DAPUR_JUALAN_MALAM_KEY, next, deleteDialog.id);
      }
      showToast('info', 'Data Dihapus', `${deleteDialog.label} telah dihapus.`);
      setDeleteDialog(null);
    } finally {
      setSaving(false);
    }
  };

  // Excel Exports
  const handleExportSesiExcel = () => {
    const rows = sesiList
      .filter((s) => (!selectedMonth ? true : s.tanggal.startsWith(selectedMonth)))
      .map((s, i) => ({
        No: i + 1,
        Tanggal: s.tanggal,
        Shift: s.shift === 'pagi' ? 'Pagi (05:45)' : 'Sore (16:45)',
        Menu: s.menu_ringkas || '-',
        Mulai: formatTimeClock(s.started_at),
        Selesai: formatTimeClock(s.finished_at),
        'Durasi (Menit)': s.durasi_menit,
        Status:
          s.status_waktu === 'tepat_waktu'
            ? 'Tepat Waktu'
            : s.status_waktu === 'terlambat'
            ? `Terlambat +${s.selisih_menit} mnt`
            : s.status_waktu,
        PJ: s.petugas_pj || '-',
        Catatan: s.catatan || '-',
      }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Ketepatan Masak');
    XLSX.writeFile(wb, `Dapur_Ketepatan_Masak_${selectedMonth || 'Semua'}.xlsx`);
  };

  const handleExportAbsenExcel = () => {
    const rows = petugasRekap.map((r, i) => ({
      No: i + 1,
      'Nama Petugas': r.nama,
      Jabatan: r.jabatan,
      'Total Sesi': r.totalTercatat,
      'Hadir Pagi': r.hadirPagi,
      'Jadwal Pagi': r.totalPagiTercatat,
      '% Pagi': r.persenHadirPagi !== null ? `${r.persenHadirPagi}%` : '-',
      'Hadir Sore': r.hadirSore,
      'Jadwal Sore': r.totalSoreTercatat,
      '% Sore': r.persenHadirSore !== null ? `${r.persenHadirSore}%` : '-',
      Izin: r.izin,
      Sakit: r.sakit,
      Alpha: r.alpha,
      '% Hadir Total': r.persenHadirTotal !== null ? `${r.persenHadirTotal}%` : '-',
      'Analisis Dominansi': r.dominansi,
      'Status Disiplin': r.statusDisiplin,
      Keterangan: r.alasanPembinaan.join('; ') || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Petugas Dapur');
    XLSX.writeFile(wb, `Dapur_Rekap_Petugas_${selectedMonth || 'Semua'}.xlsx`);
  };

  const handleExportKasExcel = () => {
    const rows = kasFiltered.map((k, i) => ({
      No: i + 1,
      Tanggal: k.tanggal,
      Jenis: k.jenis === 'masuk' ? 'Uang Masuk' : 'Pengeluaran Belanja',
      Kategori: k.kategori,
      Uraian: k.uraian,
      Nominal: k.nominal,
      'Saldo Berjalan': k.saldoBerjalan,
      'Penanggung Jawab': k.penanggung_jawab || '-',
      Catatan: k.catatan || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Buku Kas Dapur');
    XLSX.writeFile(wb, `Buku_Kas_Dapur_${selectedMonth || 'Semua'}.xlsx`);
  };

  // Filtered Session History
  const riwayatSesiFiltered = useMemo(() => {
    return sesiList.filter((s) => {
      if (selectedMonth && !s.tanggal.startsWith(selectedMonth)) return false;
      if (riwayatFilterShift !== 'semua' && s.shift !== riwayatFilterShift) return false;
      if (riwayatFilterStatus !== 'semua' && s.status_waktu !== riwayatFilterStatus) return false;
      return true;
    });
  }, [sesiList, selectedMonth, riwayatFilterShift, riwayatFilterStatus]);

  // Filtered Petugas Roster for Daily Attendance
  const rosterFiltered = useMemo(() => {
    const q = absenSearch.trim().toLowerCase();
    return petugasList.filter((p) => {
      if (p.aktif === false) return false;
      if (q && !`${p.nama} ${p.jabatan}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [petugasList, absenSearch]);

  // Helper to render Real-time Shift Card
  const renderShiftTimerCard = (
    shift: DapurShift,
    sesi: DapurSesiMasak | null,
    menu: DapurMenuJadwal | null
  ) => {
    const isPagi = shift === 'pagi';
    const targetLabel = getTargetMasak(shift);
    const deadlineMs = selectedDate
      ? getShiftDeadlineDate(selectedDate, shift, targetLabel).getTime()
      : 0;

    const status = sesi?.status_waktu || 'belum_mulai';
    const isRunning = status === 'sedang_masak' && Boolean(sesi?.started_at);
    const isDone = status === 'tepat_waktu' || status === 'terlambat';

    const elapsedSec =
      isRunning && sesi?.started_at && nowMs > 0
        ? Math.max(0, Math.floor((nowMs - new Date(sesi.started_at).getTime()) / 1000))
        : 0;

    const diffToDeadlineSec =
      deadlineMs > 0 && nowMs > 0 ? Math.floor((deadlineMs - nowMs) / 1000) : 0;

    return (
      <div
        className={`rounded-2xl border p-4 sm:p-5 bg-white flex flex-col justify-between gap-4 ${
          status === 'sedang_masak'
            ? 'border-amber-300 ring-1 ring-amber-200'
            : status === 'tepat_waktu'
            ? 'border-emerald-300'
            : status === 'terlambat'
            ? 'border-rose-300'
            : 'border-slate-200'
        }`}
      >
        <div className="space-y-3">
          {/* Card Header */}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isPagi
                    ? 'bg-amber-50 text-amber-600 border border-amber-200'
                    : 'bg-indigo-50 text-indigo-600 border border-indigo-200'
                }`}
              >
                {isPagi ? <Sun className="w-5 h-5" /> : <Sunset className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-base text-slate-900 leading-tight">
                  Masak Shift {isPagi ? 'Pagi' : 'Sore'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Batas matang maksimal pukul{' '}
                  <strong className="text-slate-800">{targetLabel} WIB</strong>
                </p>
              </div>
            </div>

            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border whitespace-nowrap shrink-0 ${
                status === 'tepat_waktu'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : status === 'terlambat'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : status === 'sedang_masak'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {status === 'tepat_waktu'
                ? 'Tepat Waktu'
                : status === 'terlambat'
                ? `Terlambat +${sesi?.selisih_menit || 0} mnt`
                : status === 'sedang_masak'
                ? 'Sedang Memasak'
                : 'Belum Dimulai'}
            </span>
          </div>

          {/* Menu Preview */}
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-500">Menu Terjadwal:</span>
              {canOperateSelectedDate && (
                <button
                  type="button"
                  onClick={() => openMenuModal(selectedDate, shift, menu)}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
                >
                  {menu ? 'Ubah Menu' : '+ Atur Menu'}
                </button>
              )}
            </div>
            <p className="font-semibold text-slate-800 mt-1">
              {menu
                ? [menu.menu_utama, menu.sayur_pendamping, menu.lauk_tambahan]
                    .filter(Boolean)
                    .join(' · ')
                : sesi?.menu_ringkas || 'Menu belum dijadwalkan untuk shift ini'}
            </p>
          </div>

          {/* Live Stopwatch & Timestamp Display (Light Pastel Card) */}
          {(() => {
            const isOverdueNow = isTodaySelected && nowMs > 0 && diffToDeadlineSec < 0;
            const toneClasses = isRunning
              ? isOverdueNow
                ? 'bg-rose-50 border border-rose-200 text-rose-950'
                : 'bg-emerald-50 border border-emerald-200 text-emerald-950'
              : isDone && sesi
              ? sesi.status_waktu === 'tepat_waktu'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border border-rose-200 text-rose-950'
              : 'bg-rose-50/80 border border-rose-200 text-rose-950';
            return (
              <div className={`p-4 rounded-xl space-y-2.5 ${toneClasses}`}>
                {isRunning && sesi?.started_at ? (
                  <>
                    <div className="flex items-center justify-between text-[11px] font-medium opacity-80">
                      <span>Durasi Berjalan</span>
                      <span className="tabular-nums">Mulai {formatTimeClock(sesi.started_at)} WIB</span>
                    </div>
                    <div
                      className={`text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums ${
                        isOverdueNow ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatElapsedHms(elapsedSec)}
                    </div>
                    <div className="text-xs font-medium tabular-nums">
                      {isTodaySelected ? (
                        diffToDeadlineSec >= 0 ? (
                          <span className="text-emerald-800">
                            Sisa {Math.floor(diffToDeadlineSec / 60)} menit sebelum batas {targetLabel} WIB
                          </span>
                        ) : (
                          <span className="text-rose-700 font-semibold">
                            Melewati batas {targetLabel} WIB (+
                            {Math.max(1, Math.ceil(Math.abs(diffToDeadlineSec) / 60))} menit)
                          </span>
                        )
                      ) : (
                        <span className="opacity-80">
                          Sesi aktif tanggal {formatTanggalPendek(selectedDate)}
                        </span>
                      )}
                    </div>
                  </>
                ) : isDone && sesi ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider opacity-70 block">
                          Mulai
                        </span>
                        <strong className="text-sm sm:text-base tabular-nums mt-0.5 block">
                          {formatTimeClock(sesi.started_at)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wider opacity-70 block">
                          Matang
                        </span>
                        <strong
                          className={`text-sm sm:text-base tabular-nums mt-0.5 block ${
                            sesi.status_waktu === 'tepat_waktu' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatTimeClock(sesi.finished_at)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wider opacity-70 block">
                          Durasi
                        </span>
                        <strong className="text-sm sm:text-base tabular-nums mt-0.5 block">
                          {sesi.durasi_menit} mnt
                        </strong>
                      </div>
                    </div>
                    <div
                      className={`pt-2 border-t text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums ${
                        sesi.status_waktu === 'tepat_waktu' ? 'border-emerald-200' : 'border-rose-200'
                      }`}
                    >
                      <span className="opacity-80">
                        Target: <strong>{targetLabel} WIB</strong>
                      </span>
                      <span
                        className={`font-bold ${
                          sesi.status_waktu === 'tepat_waktu' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {sesi.status_waktu === 'tepat_waktu'
                          ? sesi.selisih_menit < 0
                            ? `Tepat Waktu (${Math.abs(sesi.selisih_menit)} mnt lebih awal)`
                            : 'Tepat Waktu'
                          : `Terlambat +${sesi.selisih_menit} mnt`}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-[11px] font-medium text-rose-800/80">
                      <span>Belum Dimulai</span>
                      <span className="tabular-nums">Batas {targetLabel} WIB</span>
                    </div>
                    <div className="text-3xl sm:text-4xl font-extrabold tabular-nums text-rose-700">
                      00:00:00
                    </div>
                    <div className="text-xs text-rose-800/90 tabular-nums">
                      {isTodaySelected && nowMs > 0 ? (
                        diffToDeadlineSec >= 0 ? (
                          <span>
                            Klik <strong>Mulai Memasak</strong> untuk mengunci jam mulai.
                          </span>
                        ) : (
                          <span className="font-semibold text-rose-700">
                            Sudah melewati {targetLabel} WIB — klik Mulai jika masih memasak.
                          </span>
                        )
                      ) : (
                        <span>Klik Mulai saat kompor mulai dikerjakan.</span>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })()}
        </div>

        {/* Action Buttons */}
        {canOperateSelectedDate ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!isRunning && !isDone && (
              <button
                type="button"
                disabled={saving || !selectedDate}
                onClick={() => handleStartCooking(shift)}
                className="flex-1 min-h-[48px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                Mulai Memasak {isPagi ? 'Pagi' : 'Sore'}
              </button>
            )}

            {isRunning && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleFinishCooking(shift)}
                className="flex-1 min-h-[48px] px-4 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold text-sm rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Square className="w-4 h-4 fill-current shrink-0" />
                Selesai Memasak (Matang)
              </button>
            )}

            {isDone && sesi && (
              <button
                type="button"
                onClick={() => openEditSesiModal(sesi)}
                className="flex-1 min-h-[44px] px-3.5 py-2 border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                {isSuperAdmin ? 'Edit Jam, Catatan & PJ' : 'Tambah / Edit Catatan & PJ'}
              </button>
            )}

            {isSuperAdmin && !isDone && (
              <button
                type="button"
                onClick={() => openAdminBackdateSesiModal(shift, sesi, menu)}
                className="min-h-[48px] px-3.5 py-2 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                Input Jam Manual
              </button>
            )}
          </div>
        ) : (
          canOperateDapur && (
            <div className="pt-1">
              <div className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold flex items-center justify-center gap-1.5 text-center">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                Terkunci untuk tanggal lalu (Khusus Admin Utama)
              </div>
            </div>
          )
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <TransparencyBanner moduleLabel="Dapur & Masak Pondok" isReadOnly={!canOperateDapur} />
      {/* TOAST NOTIFICATIONS */}
      {toasts.length > 0 && (
        <div className="print:hidden fixed bottom-20 md:bottom-auto md:top-5 left-4 right-4 md:left-auto md:right-6 z-[110] flex flex-col gap-2 md:max-w-sm pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto px-3.5 py-2.5 rounded-xl border shadow-md flex items-center gap-2 text-xs bg-white ${
                t.type === 'success'
                  ? 'border-emerald-200 text-emerald-900'
                  : t.type === 'error'
                  ? 'border-rose-200 text-rose-800'
                  : 'border-slate-200 text-slate-800'
              }`}
            >
              {t.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : t.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-sky-600 shrink-0" />
              )}
              <span className="flex-1 min-w-0 font-semibold truncate">
                {t.title}
                {t.message ? ` · ${t.message}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* HEADER BAR RINGKAS & TERANG */}
      <div className="print:hidden bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Utensils className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                Dapur &amp; Masak
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums whitespace-nowrap">
                <Clock className="w-3 h-3" />
                {nowMs > 0 ? `${formatTimeClock(new Date(nowMs).toISOString())} WIB` : '--:--:-- WIB'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Pantau masak, menu, absen &amp; kas
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadAllData}
          disabled={loading}
          title="Muat Ulang"
          aria-label="Muat Ulang"
          className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {todayStr && selectedDate && selectedDate !== todayStr && (
        <div
          className={`print:hidden rounded-2xl border p-3 flex items-start sm:items-center justify-between gap-3 text-xs ${
            isSuperAdmin
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2">
            {isSuperAdmin ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <span>
              {isSuperAdmin ? (
                <>
                  <strong>Mode Admin Utama:</strong> Input susulan aktif untuk{' '}
                  <strong>{formatHariTanggalIndo(selectedDate)}</strong>.
                </>
              ) : (
                <>
                  <strong>Mode Lihat Saja ({formatHariTanggalIndo(selectedDate)}):</strong> Pengisian hanya untuk hari berjalan.
                </>
              )}
            </span>
          </div>
        </div>
      )}

      {/* SLIM 1-LINE KPI STRIP */}
      <div className="print:hidden bg-white border border-slate-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums text-slate-600">
        <span>
          Pagi:{' '}
          <strong
            className={
              activeSesiPagi?.status_waktu === 'tepat_waktu'
                ? 'text-emerald-700'
                : activeSesiPagi?.status_waktu === 'terlambat'
                ? 'text-rose-600'
                : activeSesiPagi?.status_waktu === 'sedang_masak'
                ? 'text-amber-600'
                : 'text-slate-700'
            }
          >
            {activeSesiPagi?.status_waktu === 'tepat_waktu'
              ? 'Tepat'
              : activeSesiPagi?.status_waktu === 'terlambat'
              ? `Telat +${activeSesiPagi.selisih_menit}m`
              : activeSesiPagi?.status_waktu === 'sedang_masak'
              ? 'Masak'
              : 'Belum'}
          </strong>
        </span>
        <span className="text-slate-300">&middot;</span>
        <span>
          Sore:{' '}
          <strong
            className={
              activeSesiSore?.status_waktu === 'tepat_waktu'
                ? 'text-emerald-700'
                : activeSesiSore?.status_waktu === 'terlambat'
                ? 'text-rose-600'
                : activeSesiSore?.status_waktu === 'sedang_masak'
                ? 'text-amber-600'
                : 'text-slate-700'
            }
          >
            {activeSesiSore?.status_waktu === 'tepat_waktu'
              ? 'Tepat'
              : activeSesiSore?.status_waktu === 'terlambat'
              ? `Telat +${activeSesiSore.selisih_menit}m`
              : activeSesiSore?.status_waktu === 'sedang_masak'
              ? 'Masak'
              : 'Belum'}
          </strong>
        </span>
        <span className="text-slate-300">&middot;</span>
        <span>
          Hadir:{' '}
          <strong className="text-slate-900">
            {loading
              ? '...'
              : analisisOtomatis.rataHadirKeseluruhan !== null
              ? `${analisisOtomatis.rataHadirKeseluruhan}%`
              : '-'}
          </strong>
        </span>
        <span className="text-slate-300">&middot;</span>
        <span>
          Buku 1:{' '}
          <strong className={bukuMasakSummary.isMinus ? 'text-rose-600' : 'text-emerald-700'}>
            {loading ? '...' : formatRupiah(bukuMasakSummary.saldoAkhir)}
          </strong>
        </span>
      </div>

      {/* TAB NAVIGATION 4 KOLOM PAS 1 LAYAR */}
      <div className="print:hidden bg-white border border-slate-200 rounded-2xl p-1.5 grid grid-cols-4 gap-1.5">
        {[
          { id: 'timer' as const, label: 'Timer', icon: Clock },
          { id: 'menu' as const, label: 'Menu', icon: Utensils },
          { id: 'absen' as const, label: 'Absen', icon: BarChart3 },
          { id: 'kas' as const, label: 'Kas', icon: Wallet },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                active
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ========================================================= */}
      {/* TAB 1: KONTROL MASAK REAL-TIME & KETEPATAN WAKTU          */}
      {/* ========================================================= */}
      {activeTab === 'timer' && (
        <div className="space-y-4">
          {/* Date Picker + Shift Toggle Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => selectedDate && setSelectedDate(addDaysIso(selectedDate, -1))}
                aria-label="Hari sebelumnya"
                className="h-9 w-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex-1 sm:w-44">
                <CustomDatePicker
                  size="sm"
                  max={todayStr || undefined}
                  value={selectedDate}
                  onChange={(raw) => {
                    const clamped = todayStr && raw > todayStr ? todayStr : raw;
                    setSelectedDate(clamped);
                    if (clamped) setSelectedMonth(clamped.slice(0, 7));
                  }}
                />
              </div>
              <button
                type="button"
                disabled={Boolean(todayStr && selectedDate >= todayStr)}
                onClick={() => {
                  if (!selectedDate) return;
                  const next = addDaysIso(selectedDate, 1);
                  if (todayStr && next > todayStr) return;
                  setSelectedDate(next);
                  setSelectedMonth(next.slice(0, 7));
                }}
                aria-label="Hari berikutnya"
                className="h-9 w-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-600 shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {todayStr && selectedDate !== todayStr && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(todayStr);
                    setSelectedMonth(todayStr.slice(0, 7));
                  }}
                  className="px-2.5 h-9 text-[11px] font-semibold bg-emerald-600 text-white rounded-xl whitespace-nowrap shrink-0"
                >
                  Hari Ini
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTimerShift('pagi')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  activeTimerShift === 'pagi'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Shift Pagi
              </button>
              <button
                type="button"
                onClick={() => setActiveTimerShift('sore')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  activeTimerShift === 'sore'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sunset className="w-3.5 h-3.5" />
                Shift Sore
              </button>
            </div>
          </div>

          {/* 1 Active Shift Card */}
          {activeTimerShift === 'pagi'
            ? renderShiftTimerCard('pagi', activeSesiPagi, activeMenuPagi)
            : renderShiftTimerCard('sore', activeSesiSore, activeMenuSore)}

          {/* Accordion: Rekap Persentase Ketepatan Waktu Memasak */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTimerStats((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-bold text-sm text-slate-900 truncate">
                  Rekap Ketepatan ({formatMonthShortLabel(selectedMonth)})
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-bold text-emerald-700 tabular-nums">
                  {timelinessStats.persenTepatWaktu !== null
                    ? `${timelinessStats.persenTepatWaktu}%`
                    : '-'}
                </span>
                {showTimerStats ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </div>
            </button>

            {showTimerStats && (
              <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    aria-label="Periode bulan analitik"
                    className="h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleExportSesiExcel}
                    disabled={sesiList.length === 0}
                    className="min-h-[36px] px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Export Excel
                  </button>
                </div>

            <div className="space-y-2.5">
              {/* Total Tepat Waktu — 1 slim top row */}
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">Total Tepat Waktu</span>
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <strong className="text-base font-extrabold text-slate-900">
                      {timelinessStats.persenTepatWaktu !== null
                        ? `${timelinessStats.persenTepatWaktu}%`
                        : '-'}
                    </strong>
                    <span className="text-[11px] text-slate-500">
                      ({timelinessStats.tepatWaktuCount}/{timelinessStats.totalSelesai} sesi)
                    </span>
                  </div>
                </div>
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${timelinessStats.persenTepatWaktu ?? 0}%` }}
                  />
                </div>
              </div>

              {/* Shift Pagi & Sore — side-by-side 2 cols */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="px-3 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
                  <span className="text-[11px] font-semibold text-amber-900 block truncate">
                    Shift Pagi (≤ 05:45)
                  </span>
                  <div className="flex items-baseline justify-between gap-1 tabular-nums">
                    <strong className="text-lg font-extrabold text-amber-950">
                      {timelinessStats.persenPagi !== null ? `${timelinessStats.persenPagi}%` : '-'}
                    </strong>
                    <span className="text-[10px] text-amber-800 whitespace-nowrap">
                      {timelinessStats.pagiTepatWaktu} tepat &bull; {timelinessStats.pagiTerlambat} telat
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-amber-200/70 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-600 transition-all"
                      style={{ width: `${timelinessStats.persenPagi ?? 0}%` }}
                    />
                  </div>
                </div>

                <div className="px-3 py-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
                  <span className="text-[11px] font-semibold text-indigo-900 block truncate">
                    Shift Sore (≤ 16:45)
                  </span>
                  <div className="flex items-baseline justify-between gap-1 tabular-nums">
                    <strong className="text-lg font-extrabold text-indigo-950">
                      {timelinessStats.persenSore !== null ? `${timelinessStats.persenSore}%` : '-'}
                    </strong>
                    <span className="text-[10px] text-indigo-800 whitespace-nowrap">
                      {timelinessStats.soreTepatWaktu} tepat &bull; {timelinessStats.soreTerlambat} telat
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-indigo-200/70 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all"
                      style={{ width: `${timelinessStats.persenSore ?? 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Rata-rata Durasi & Telat — 1 compact bottom row */}
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="font-semibold text-slate-600">Rata-rata Durasi &amp; Telat</span>
                <div className="flex items-center gap-3">
                  <span className="text-slate-600">
                    Durasi <strong className="text-slate-900">{timelinessStats.avgDurasiMenit} mnt</strong>
                  </span>
                  <span className="text-slate-300" aria-hidden="true">|</span>
                  <span className="text-slate-600">
                    Telat{' '}
                    <strong className={timelinessStats.terlambatCount > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                      {timelinessStats.terlambatCount > 0
                        ? `+${timelinessStats.avgTerlambatMenit} mnt`
                        : '0 mnt'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
              </div>
            )}
          </div>

          {/* Accordion: Riwayat Sesi Masak */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTimerHistory((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
            >
              <span className="font-bold text-sm text-slate-900 truncate">
                Riwayat Masak ({formatMonthShortLabel(selectedMonth)})
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {riwayatSesiFiltered.length} sesi
                </span>
                {showTimerHistory ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </div>
            </button>

            {showTimerHistory && (
              <>
                <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/60">
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    aria-label="Periode bulan riwayat"
                    className="h-9 px-3 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 tabular-nums"
                  />
                  <div className="grid grid-cols-2 gap-2 w-full sm:w-[270px]">
                    <CustomDropdown
                      size="sm"
                      value={riwayatFilterShift}
                      onChange={(val) => setRiwayatFilterShift(val as 'semua' | DapurShift)}
                      options={[
                        { value: 'semua', label: 'Semua Shift' },
                        { value: 'pagi', label: 'Shift Pagi' },
                        { value: 'sore', label: 'Shift Sore' },
                      ]}
                    />
                    <CustomDropdown
                      size="sm"
                      align="right"
                      value={riwayatFilterStatus}
                      onChange={(val) =>
                        setRiwayatFilterStatus(
                          val as 'semua' | 'tepat_waktu' | 'terlambat'
                        )
                      }
                      options={[
                        { value: 'semua', label: 'Semua Status' },
                        { value: 'tepat_waktu', label: 'Tepat Waktu' },
                        { value: 'terlambat', label: 'Terlambat' },
                      ]}
                    />
                  </div>
                </div>

            {riwayatSesiFiltered.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Clock className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-700">
                  Belum ada riwayat memasak pada periode ini
                </p>
                <p className="text-xs text-slate-500">
                  Klik tombol Mulai Memasak pada kartu Shift Pagi atau Sore di atas untuk merekam sesi pertama.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Tanggal</th>
                        <th className="px-4 py-3 font-semibold">Shift &amp; Target</th>
                        <th className="px-4 py-3 font-semibold">Menu &amp; PJ</th>
                        <th className="px-4 py-3 font-semibold">Mulai</th>
                        <th className="px-4 py-3 font-semibold">Selesai</th>
                        <th className="px-4 py-3 font-semibold text-right">Durasi</th>
                        <th className="px-4 py-3 font-semibold">Ketepatan</th>
                        <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {riwayatSesiFiltered.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                            {formatTanggalPendek(s.tanggal)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-bold text-slate-800">
                              {s.shift === 'pagi' ? 'Pagi' : 'Sore'}
                            </span>{' '}
                            <span className="text-slate-500 tabular-nums">
                              (≤ {s.target_selesai})
                            </span>
                          </td>
                          <td className="px-4 py-3 max-w-xs">
                            <p className="font-medium text-slate-800 truncate">
                              {s.menu_ringkas || '-'}
                            </p>
                            {s.petugas_pj && (
                              <p className="text-[11px] text-slate-500">PJ: {s.petugas_pj}</p>
                            )}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-slate-700 whitespace-nowrap">
                            {formatTimeClock(s.started_at)}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-slate-700 whitespace-nowrap">
                            {s.finished_at ? formatTimeClock(s.finished_at) : '-'}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                            {s.finished_at ? `${s.durasi_menit} mnt` : '-'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                s.status_waktu === 'tepat_waktu'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : s.status_waktu === 'terlambat'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {s.status_waktu === 'tepat_waktu'
                                ? 'Tepat Waktu'
                                : s.status_waktu === 'terlambat'
                                ? `Terlambat +${s.selisih_menit} mnt`
                                : 'Sedang Masak'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {canOperateDapur && (isSuperAdmin || (todayStr && s.tanggal === todayStr)) && (
                              <button
                                type="button"
                                onClick={() => openEditSesiModal(s)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold"
                              >
                                {isSuperAdmin ? 'Edit' : 'Catatan'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {riwayatSesiFiltered.map((s) => (
                    <div key={s.id} className="p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-slate-900">
                          {formatTanggalPendek(s.tanggal)} &bull;{' '}
                          {s.shift === 'pagi' ? 'Pagi (05:45)' : 'Sore (16:45)'}
                        </strong>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap shrink-0 ${
                            s.status_waktu === 'tepat_waktu'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : s.status_waktu === 'terlambat'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {s.status_waktu === 'tepat_waktu'
                            ? 'Tepat Waktu'
                            : s.status_waktu === 'terlambat'
                            ? `Telat +${s.selisih_menit}m`
                            : 'Sedang Masak'}
                        </span>
                      </div>
                      <p className="text-slate-700 font-medium">{s.menu_ringkas || 'Menu belum diisi'}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500 tabular-nums">
                        <span>
                          Mulai {formatTimeClock(s.started_at, false)} &rarr; Selesai{' '}
                          {s.finished_at ? formatTimeClock(s.finished_at, false) : '-'} ({s.durasi_menit} mnt)
                        </span>
                        {canOperateDapur && (isSuperAdmin || (todayStr && s.tanggal === todayStr)) && (
                          <button
                            type="button"
                            onClick={() => openEditSesiModal(s)}
                            className="min-h-[36px] px-3 py-1 bg-slate-100 text-slate-700 rounded-lg font-semibold"
                          >
                            {isSuperAdmin ? 'Edit' : 'Catatan'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: JADWAL HARIAN MENU                                 */}
      {/* ========================================================= */}
      {activeTab === 'menu' && (
        <div className="space-y-5">
          {/* Menu Hari Terpilih */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">Menu {formatHariTanggalIndo(selectedDate)}</span>
                </h2>
              </div>
              <div className="print:hidden space-y-2 w-full md:w-auto md:min-w-[320px]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectedDate && setSelectedDate(addDaysIso(selectedDate, -1))}
                    aria-label="Hari sebelumnya"
                    className="h-9 w-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex-1 min-w-[140px]">
                    <CustomDatePicker
                      size="sm"
                      max={todayStr || undefined}
                      value={selectedDate}
                      onChange={(raw) => {
                        const clamped = todayStr && raw > todayStr ? todayStr : raw;
                        setSelectedDate(clamped);
                        if (clamped) setSelectedMonth(clamped.slice(0, 7));
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(todayStr && selectedDate >= todayStr)}
                    onClick={() => {
                      if (!selectedDate) return;
                      const next = addDaysIso(selectedDate, 1);
                      if (todayStr && next > todayStr) return;
                      setSelectedDate(next);
                      setSelectedMonth(next.slice(0, 7));
                    }}
                    aria-label="Hari berikutnya"
                    className="h-9 w-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-600 shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className={`grid gap-2 w-full ${canOperateDapur ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {canOperateDapur && (
                    <button
                      type="button"
                      onClick={handleCopyLastWeekMenu}
                      disabled={saving}
                      className="w-full min-h-[38px] px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      Salin Lalu
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyMenuWa}
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    Salin WA
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    Cetak
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(['pagi', 'sore'] as DapurShift[]).map((shift) => {
                const item = shift === 'pagi' ? activeMenuPagi : activeMenuSore;
                const shiftLabel = shift === 'pagi' ? 'Shift Pagi (05:45)' : 'Shift Sore (16:45)';
                if (!item) {
                  return (
                    <div
                      key={shift}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold uppercase tracking-wide text-emerald-800 block truncate">
                          {shiftLabel}
                        </span>
                        <span className="text-[11px] text-slate-400">Belum ada menu</span>
                      </div>
                      {canOperateSelectedDate && (
                        <button
                          type="button"
                          onClick={() => openMenuModal(selectedDate, shift, null)}
                          className="print:hidden min-h-[36px] px-3 py-1.5 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-emerald-800 rounded-xl text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Tambah
                        </button>
                      )}
                    </div>
                  );
                }
                return (
                  <div
                    key={shift}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                          {shiftLabel}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                          {item.estimasi_porsi} porsi
                        </span>
                      </div>
                      <div className="space-y-0.5 text-xs">
                        <p className="text-sm font-bold text-slate-900">{item.menu_utama}</p>
                        {item.sayur_pendamping && (
                          <p className="text-slate-700">
                            <span className="text-slate-500">Sayur:</span> {item.sayur_pendamping}
                          </p>
                        )}
                        {item.lauk_tambahan && (
                          <p className="text-slate-700">
                            <span className="text-slate-500">Lauk:</span> {item.lauk_tambahan}
                          </p>
                        )}
                        {item.catatan_belanja && (
                          <p className="text-[11px] text-slate-500 pt-0.5">
                            Catatan: {item.catatan_belanja}
                          </p>
                        )}
                      </div>
                    </div>
                    {canOperateSelectedDate && (
                      <div className="print:hidden flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => openMenuModal(selectedDate, shift, item)}
                          className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit Menu
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteDialog({
                              kind: 'menu',
                              id: item.id,
                              label: `Menu ${shift} (${formatTanggalPendek(item.tanggal)})`,
                            })
                          }
                          className="min-h-[36px] px-3 py-1.5 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Jadwal Mingguan (7 Hari) */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-sm text-slate-900">
                Jadwal Menu 7 Hari ({formatTanggalPendek(weekDays[0])} &ndash;{' '}
                {formatTanggalPendek(weekDays[6])})
              </h3>
              <span className="text-xs text-slate-500">
                Klik tombol Edit / Atur pada hari yang diinginkan
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {weekDays.map((day) => {
                const pagi = menuList.find((m) => m.tanggal === day && m.shift === 'pagi') || null;
                const sore = menuList.find((m) => m.tanggal === day && m.shift === 'sore') || null;
                const isSelected = day === selectedDate;
                return (
                  <div
                    key={day}
                    className={`p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-start ${
                      isSelected ? 'bg-emerald-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="md:col-span-3">
                      <button
                        type="button"
                        onClick={() => setSelectedDate(day)}
                        className="text-left group"
                      >
                        <span className="font-bold text-xs sm:text-sm text-slate-900 group-hover:text-emerald-700 block">
                          {formatHariTanggalIndo(day)}
                        </span>
                        {day === todayStr && (
                          <span className="text-[10px] font-bold text-emerald-700 uppercase">
                            Hari Ini
                          </span>
                        )}
                      </button>
                    </div>

                    <div className="md:col-span-4 flex items-start justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
                      <div className="min-w-0 text-xs">
                        <span className="text-[10px] font-bold uppercase text-amber-800 block">
                          Pagi (05:45)
                        </span>
                        <p className="font-semibold text-slate-800 mt-0.5">
                          {pagi
                            ? [pagi.menu_utama, pagi.sayur_pendamping, pagi.lauk_tambahan]
                                .filter(Boolean)
                                .join(' + ')
                            : 'Belum diatur'}
                        </p>
                      </div>
                      {canOperateDapur && (isSuperAdmin || !todayStr || day >= todayStr) && (
                        <button
                          type="button"
                          onClick={() => openMenuModal(day, 'pagi', pagi)}
                          className="print:hidden px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 whitespace-nowrap shrink-0"
                        >
                          {pagi ? 'Edit' : '+ Atur'}
                        </button>
                      )}
                    </div>

                    <div className="md:col-span-5 flex items-start justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
                      <div className="min-w-0 text-xs">
                        <span className="text-[10px] font-bold uppercase text-indigo-800 block">
                          Sore (16:45)
                        </span>
                        <p className="font-semibold text-slate-800 mt-0.5">
                          {sore
                            ? [sore.menu_utama, sore.sayur_pendamping, sore.lauk_tambahan]
                                .filter(Boolean)
                                .join(' + ')
                            : 'Belum diatur'}
                        </p>
                      </div>
                      {canOperateDapur && (isSuperAdmin || !todayStr || day >= todayStr) && (
                        <button
                          type="button"
                          onClick={() => openMenuModal(day, 'sore', sore)}
                          className="print:hidden px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 whitespace-nowrap shrink-0"
                        >
                          {sore ? 'Edit' : '+ Atur'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: ABSENSI PETUGAS, % PER ORANG & ANALISIS OTOMATIS   */}
      {/* ========================================================= */}
      {activeTab === 'absen' && (
        <div className="space-y-5">
          {/* SECTION A: INPUT ABSEN HARIAN PAGI & SORE */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <h2 className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2 min-w-0">
                <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">Absen Petugas &mdash; {formatHariTanggalIndo(selectedDate)}</span>
              </h2>
              <div className="flex items-center justify-between sm:justify-end gap-2">
                <div className="flex-1 sm:flex-initial sm:w-44">
                  <CustomDatePicker
                    size="sm"
                    max={todayStr || undefined}
                    value={selectedDate}
                    onChange={(raw) => {
                      const clamped = todayStr && raw > todayStr ? todayStr : raw;
                      setSelectedDate(clamped);
                      if (clamped) setSelectedMonth(clamped.slice(0, 7));
                    }}
                  />
                </div>
                <span className="min-h-[36px] px-3 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums">
                  <Users className="w-3.5 h-3.5" />
                  {petugasList.length} Petugas
                </span>
              </div>
            </div>

            {absenDbError && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">Perhatian Koneksi Tabel Absensi Supabase</p>
                  <p className="text-amber-900">{absenDbError}</p>
                </div>
              </div>
            )}

            {/* Shift Switcher + Search + Mark All */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="grid grid-cols-2 sm:inline-flex bg-slate-100 p-1 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setAbsenShiftView('pagi')}
                  className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    absenShiftView === 'pagi'
                      ? 'bg-white text-amber-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Shift Pagi (05:45)
                </button>
                <button
                  type="button"
                  onClick={() => setAbsenShiftView('sore')}
                  className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    absenShiftView === 'sore'
                      ? 'bg-white text-indigo-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sunset className="w-3.5 h-3.5" />
                  Shift Sore (16:45)
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={absenSearch}
                    onChange={(e) => setAbsenSearch(e.target.value)}
                    placeholder="Cari nama petugas..."
                    className="w-full min-h-[38px] pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>
                {canOperateSelectedDate && rosterFiltered.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleMarkAllHadir(absenShiftView)}
                    className="min-h-[38px] px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    Tandai Semua Hadir
                  </button>
                )}
              </div>
            </div>

            {rosterFiltered.length === 0 ? (
              <div className="p-8 border border-dashed border-slate-300 rounded-xl text-center space-y-2 bg-slate-50/60">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                {petugasList.length === 0 ? (
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-800">
                      Belum Ada Pengurus Aktif di Divisi / Sie Dapur
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Daftar petugas dapur diambil otomatis dari tabel Pengurus berstatus Aktif yang memiliki jabatan di Divisi / Sie Dapur. Tambahkan atau atur jabatan Sie Dapur pada menu Pengurus Pondok.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-800">
                      Petugas Tidak Ditemukan
                    </p>
                    <p className="text-xs text-slate-500">
                      Tidak ada petugas Sie Dapur yang cocok dengan kata kunci &ldquo;{absenSearch}&rdquo;.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {rosterFiltered.map((p) => {
                  const rec = normalizedAbsenList.find(
                    (a) =>
                      a.tanggal === selectedDate &&
                      a.shift === absenShiftView &&
                      a.petugas_id === p.id
                  );
                  const isRowSaving = absenSavingKey === `${p.id}-${absenShiftView}`;
                  return (
                    <div
                      key={p.id}
                      className="p-3.5 bg-white flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong className="text-sm text-slate-900">{p.nama}</strong>
                          <span className="text-[11px] text-slate-500">&bull; {p.jabatan}</span>
                          {rec && (
                            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                              ({rec.jam_catat})
                            </span>
                          )}
                          {isRowSaving && (
                            <span className="text-[11px] text-emerald-700 font-semibold">
                              Menyimpan...
                            </span>
                          )}
                        </div>
                        {rec?.keterangan && (
                          <p className="text-[11px] text-amber-700 mt-0.5">
                            Catatan: {rec.keterangan}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            {
                              val: 'hadir' as const,
                              label: 'Hadir',
                              activeCls: 'bg-emerald-600 text-white border-emerald-600',
                            },
                            {
                              val: 'izin' as const,
                              label: 'Izin',
                              activeCls: 'bg-sky-600 text-white border-sky-600',
                            },
                            {
                              val: 'sakit' as const,
                              label: 'Sakit',
                              activeCls: 'bg-amber-500 text-slate-950 border-amber-500',
                            },
                            {
                              val: 'alpha' as const,
                              label: 'Alpha',
                              activeCls: 'bg-rose-600 text-white border-rose-600',
                            },
                          ] as const
                        ).map((opt) => {
                          const isSelected = rec?.status === opt.val;
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              disabled={!canOperateSelectedDate || isRowSaving}
                              onClick={() =>
                                canOperateSelectedDate && handleMarkAbsen(p, absenShiftView, opt.val)
                              }
                              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                                isSelected
                                  ? opt.activeCls
                                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}

                        {canOperateSelectedDate && (
                          <button
                            type="button"
                            disabled={isRowSaving}
                            onClick={() => {
                              setEditingKetTarget({
                                petugas: p,
                                shift: absenShiftView,
                                currentKet: rec?.keterangan || '',
                              });
                              setKetInput(rec?.keterangan || '');
                            }}
                            className="min-h-[40px] px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 rounded-lg text-xs font-medium whitespace-nowrap shrink-0"
                          >
                            Catatan
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SECTION B: ANALISIS OTOMATIS POLA & DISIPLIN PETUGAS */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <h2 className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2 min-w-0">
                <BarChart3 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">Rekap &amp; Disiplin ({formatMonthShortLabel(selectedMonth)})</span>
              </h2>
              <div className="print:hidden flex flex-wrap items-center gap-2">
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="Periode bulan rekap absen"
                  className="h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleCopyAnalitikWa}
                  className="min-h-[36px] px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Salin WA
                </button>
                <button
                  type="button"
                  onClick={handleExportAbsenExcel}
                  disabled={petugasRekap.length === 0}
                  className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel
                </button>
              </div>
            </div>

            {/* 4 Highlight Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-900">Dominan Masak Pagi</span>
                  <Sun className="w-4 h-4 text-amber-600" />
                </div>
                {analisisOtomatis.dominanPagiList.length === 0 ? (
                  <p className="text-xs text-amber-800/70">Belum ada pola dominan pagi.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-amber-950">
                    {analisisOtomatis.dominanPagiList.slice(0, 3).map((r) => (
                      <li key={r.petugasId} className="flex justify-between gap-2 tabular-nums">
                        <span className="font-semibold truncate">{r.nama}</span>
                        <span className="shrink-0">
                          Pagi {r.hadirPagi}x / Sore {r.hadirSore}x
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-900">Dominan Masak Sore</span>
                  <Sunset className="w-4 h-4 text-indigo-600" />
                </div>
                {analisisOtomatis.dominanSoreList.length === 0 ? (
                  <p className="text-xs text-indigo-800/70">Belum ada pola dominan sore.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-indigo-950">
                    {analisisOtomatis.dominanSoreList.slice(0, 3).map((r) => (
                      <li key={r.petugasId} className="flex justify-between gap-2 tabular-nums">
                        <span className="font-semibold truncate">{r.nama}</span>
                        <span className="shrink-0">
                          Sore {r.hadirSore}x / Pagi {r.hadirPagi}x
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-900">Petugas Teladan</span>
                  <Award className="w-4 h-4 text-emerald-600" />
                </div>
                {analisisOtomatis.teladanList.length === 0 ? (
                  <p className="text-xs text-emerald-800/70">Belum ada data mencukupi.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-emerald-950">
                    {analisisOtomatis.teladanList.slice(0, 3).map((r) => (
                      <li key={r.petugasId} className="flex justify-between gap-2 tabular-nums">
                        <span className="font-semibold truncate">{r.nama}</span>
                        <strong className="shrink-0">{r.persenHadirTotal}%</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div
                className={`p-3.5 rounded-xl border space-y-1.5 ${
                  analisisOtomatis.perluPembinaanList.length > 0
                    ? 'bg-rose-50/80 border-rose-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold ${
                      analisisOtomatis.perluPembinaanList.length > 0
                        ? 'text-rose-900'
                        : 'text-slate-700'
                    }`}
                  >
                    Perlu Pembinaan / Teguran
                  </span>
                  <ShieldAlert
                    className={`w-4 h-4 ${
                      analisisOtomatis.perluPembinaanList.length > 0
                        ? 'text-rose-600'
                        : 'text-slate-400'
                    }`}
                  />
                </div>
                {analisisOtomatis.perluPembinaanList.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Tidak ada petugas berstatus perlu pembinaan.
                  </p>
                ) : (
                  <ul className="space-y-1 text-xs text-rose-950">
                    {analisisOtomatis.perluPembinaanList.slice(0, 3).map((r) => (
                      <li key={r.petugasId} className="flex justify-between gap-2 tabular-nums">
                        <span className="font-semibold truncate">{r.nama}</span>
                        <span className="shrink-0 text-rose-700 font-bold">
                          {r.persenHadirTotal ?? 0}% (A:{r.alpha})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Kesimpulan Narasi Otomatis */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <span className="text-xs font-bold text-slate-800 block">
                Ringkasan Kesimpulan Otomatis:
              </span>
              <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                {analisisOtomatis.summaryBullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* SECTION C: PERSENTASE KEHADIRAN PER ORANG */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-sm text-slate-900">
                Kehadiran Petugas ({formatMonthShortLabel(selectedMonth)})
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {petugasRekap.length} petugas
              </span>
            </div>

            {petugasRekap.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada petugas maupun catatan absensi untuk ditampilkan.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Petugas</th>
                        <th className="px-3 py-2.5 font-semibold text-center">Sesi</th>
                        <th className="px-3 py-2.5 font-semibold text-center">Shift Pagi</th>
                        <th className="px-3 py-2.5 font-semibold text-center">Shift Sore</th>
                        <th className="px-3 py-2.5 font-semibold text-center">I / S / A</th>
                        <th className="px-3 py-2.5 font-semibold">% Hadir</th>
                        <th className="px-3 py-2.5 font-semibold">Dominansi</th>
                        <th className="px-3.5 py-2.5 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {petugasRekap.map((r) => (
                        <tr key={r.petugasId} className="hover:bg-slate-50/70">
                          <td className="px-3.5 py-2">
                            <p className="font-bold text-slate-900">{r.nama}</p>
                            <p className="text-[11px] text-slate-500">{r.jabatan}</p>
                          </td>
                          <td className="px-3 py-2 text-center tabular-nums font-semibold text-slate-700">
                            {r.totalTercatat}
                          </td>
                          <td className="px-3 py-2 text-center tabular-nums">
                            <span className="font-bold text-slate-800">
                              {r.hadirPagi}/{r.totalPagiTercatat}
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                              {r.persenHadirPagi !== null ? `${r.persenHadirPagi}%` : '-'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center tabular-nums">
                            <span className="font-bold text-slate-800">
                              {r.hadirSore}/{r.totalSoreTercatat}
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                              {r.persenHadirSore !== null ? `${r.persenHadirSore}%` : '-'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center tabular-nums">
                            <span className="text-sky-700">{r.izin}</span> /{' '}
                            <span className="text-amber-700">{r.sakit}</span> /{' '}
                            <span className={r.alpha > 0 ? 'text-rose-700 font-bold' : 'text-slate-500'}>
                              {r.alpha}
                            </span>
                          </td>
                          <td className="px-3 py-2 min-w-[120px]">
                            <div className="flex items-center justify-between gap-2 tabular-nums">
                              <strong
                                className={`text-sm font-extrabold ${
                                  r.persenHadirTotal === null
                                    ? 'text-slate-400'
                                    : r.persenHadirTotal >= 85
                                    ? 'text-emerald-700'
                                    : r.persenHadirTotal >= 70
                                    ? 'text-amber-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {r.persenHadirTotal !== null ? `${r.persenHadirTotal}%` : '-'}
                              </strong>
                              <span className="text-[11px] text-slate-500">
                                {r.totalHadir}/{r.totalTercatat}
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1">
                              <div
                                className={`h-full ${
                                  (r.persenHadirTotal ?? 0) >= 85
                                    ? 'bg-emerald-600'
                                    : (r.persenHadirTotal ?? 0) >= 70
                                    ? 'bg-amber-500'
                                    : 'bg-rose-600'
                                }`}
                                style={{ width: `${r.persenHadirTotal ?? 0}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap ${
                                r.dominansi === 'Dominan Pagi'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : r.dominansi === 'Dominan Sore'
                                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  : r.dominansi === 'Seimbang'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {r.dominansi}
                            </span>
                          </td>
                          <td className="px-3.5 py-2">
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap ${
                                  r.statusDisiplin === 'Teladan'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : r.statusDisiplin === 'Perlu Pembinaan'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : r.statusDisiplin === 'Cukup'
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : 'bg-slate-100 text-slate-500 border-slate-200'
                                }`}
                              >
                                {r.statusDisiplin}
                              </span>
                              {r.alpha > 0 && (
                                <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap bg-rose-50 text-rose-700 border-rose-200 tabular-nums">
                                  Alpha {r.alpha}x
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {petugasRekap.map((r) => (
                    <div key={r.petugasId} className="px-3.5 py-2.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <strong className="text-sm text-slate-900 block truncate">{r.nama}</strong>
                          <span className="text-[11px] text-slate-500">{r.jabatan}</span>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <strong
                            className={`text-base font-extrabold leading-tight block ${
                              r.persenHadirTotal === null
                                ? 'text-slate-400'
                                : r.persenHadirTotal >= 85
                                ? 'text-emerald-700'
                                : r.persenHadirTotal >= 70
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {r.persenHadirTotal !== null ? `${r.persenHadirTotal}%` : '-'}
                          </strong>
                          <span className="text-[10px] text-slate-500">
                            {r.totalHadir}/{r.totalTercatat} sesi
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 px-2.5 py-1.5 bg-slate-50 rounded-xl border border-slate-200 text-center tabular-nums">
                        <div>
                          <span className="text-[10px] text-slate-500 block">Pagi</span>
                          <strong className="text-[11px] text-slate-800">
                            {r.hadirPagi}/{r.totalPagiTercatat} ({r.persenHadirPagi !== null ? `${r.persenHadirPagi}%` : '-'})
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">Sore</span>
                          <strong className="text-[11px] text-slate-800">
                            {r.hadirSore}/{r.totalSoreTercatat} ({r.persenHadirSore !== null ? `${r.persenHadirSore}%` : '-'})
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">I / S / A</span>
                          <strong className="text-[11px] text-slate-800">
                            {r.izin}/{r.sakit}/{r.alpha}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            r.dominansi === 'Dominan Pagi'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : r.dominansi === 'Dominan Sore'
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : r.dominansi === 'Seimbang'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {r.dominansi}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            r.statusDisiplin === 'Teladan'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : r.statusDisiplin === 'Perlu Pembinaan'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : r.statusDisiplin === 'Cukup'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {r.statusDisiplin}
                        </span>
                        {r.alpha > 0 && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-rose-50 text-rose-700 border-rose-200 tabular-nums">
                            Alpha {r.alpha}x
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 4: KEUANGAN DAPUR (2 PEMBUKUAN TERHUBUNG)             */}
      {/* ========================================================= */}
      {activeTab === 'kas' && (
        <div className="space-y-4">
          {/* Bar Toggle Buku 1 / Buku 2 + Periode Bulan */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl flex-1 sm:max-w-md">
              <button
                type="button"
                onClick={() => setActiveKasBuku('buku1')}
                className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  activeKasBuku === 'buku1'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                Buku 1 (Belanja)
              </button>
              <button
                type="button"
                onClick={() => setActiveKasBuku('buku2')}
                className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  activeKasBuku === 'buku2'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className="w-3.5 h-3.5 shrink-0" />
                Buku 2 (Malam)
              </button>
            </div>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Periode bulan kas"
              className="h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 tabular-nums shrink-0"
            />
          </div>

          {activeKasBuku === 'buku1' ? (
            <div className="space-y-4">
              {/* KARTU BUKU 1: DOMPET BELANJA MASAK HARIAN */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        Buku 1 &bull; Anggaran Pondok
                      </span>
                      <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                        Dompet Belanja Masak Harian
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Sisa jatah belanja otomatis mengendap menambah saldo hari berikutnya.
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <Wallet className="w-5 h-5" />
                    </div>
                  </div>

                  <div
                    className={`p-4 rounded-xl border ${
                      bukuMasakSummary.isMinus
                        ? 'bg-rose-50 border-rose-200'
                        : 'bg-emerald-50/70 border-emerald-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600">
                        Saldo Tersedia (Carry-Forward)
                      </span>
                      {bukuMasakSummary.isMinus ? (
                        <span className="text-[11px] font-bold text-rose-700">
                          Kurang / Minus
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold text-emerald-700">
                          Sisa Mengendap Aman
                        </span>
                      )}
                    </div>
                    <strong
                      className={`text-2xl sm:text-3xl font-extrabold tabular-nums block mt-1 ${
                        bukuMasakSummary.isMinus ? 'text-rose-700' : 'text-emerald-800'
                      }`}
                    >
                      {formatRupiah(bukuMasakSummary.saldoAkhir)}
                    </strong>
                    <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-200/70 text-[11px] tabular-nums">
                      <div>
                        <span className="text-slate-500 block">Jatah Hari Ini</span>
                        <strong className="text-slate-900">
                          {formatRupiah(bukuMasakSummary.jatahHariIni)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Belanja Hari Ini</span>
                        <strong className="text-rose-700">
                          {formatRupiah(bukuMasakSummary.belanjaHariIni)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Subsidi Masuk</span>
                        <strong className="text-indigo-700">
                          {formatRupiah(bukuMasakSummary.totalSubsidiMasuk)}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {canOperateSelectedDate && (
                  <div className="space-y-2 w-full">
                    <button
                      type="button"
                      onClick={() => openBuku1Modal('jatah_harian')}
                      className="w-full min-h-[42px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      Terima Jatah Harian
                    </button>
                    <div className="grid grid-cols-2 gap-2 w-full">
                      <button
                        type="button"
                        onClick={() => openBuku1Modal('belanja_pagi')}
                        className="w-full min-h-[40px] px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Sun className="w-3.5 h-3.5 shrink-0" />
                        Belanja Pagi
                      </button>
                      <button
                        type="button"
                        onClick={() => openBuku1Modal('belanja_sore')}
                        className="w-full min-h-[40px] px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Sunset className="w-3.5 h-3.5 shrink-0" />
                        Belanja Sore
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Riwayat Buku 1 */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-slate-900">
                      Mutasi Buku 1 ({formatMonthLabel(selectedMonth)})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Jatah harian, belanja pagi/sore &amp; subsidi masuk.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
                    {bukuMasakDisplay.length} entri
                  </span>
                </div>

                {bukuMasakDisplay.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Belum ada catatan Buku 1 pada periode ini.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                    {bukuMasakDisplay.map((item) => (
                      <div key={item.id} className="p-3.5 flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {formatTanggalPendek(item.tanggal)}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                item.tipe === 'jatah_harian'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : item.tipe === 'subsidi_jualan_malam'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : item.tipe === 'belanja_pagi'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {item.tipe === 'jatah_harian'
                                ? 'Jatah Harian'
                                : item.tipe === 'subsidi_jualan_malam'
                                ? 'Subsidi Malam'
                                : item.tipe === 'belanja_pagi'
                                ? 'Belanja Pagi'
                                : 'Belanja Sore'}
                            </span>
                          </div>
                          <p className="font-semibold text-slate-900 mt-1">{item.uraian}</p>
                          <p className="text-[11px] text-slate-500">
                            PJ: {item.penanggung_jawab || '-'}
                            {item.catatan ? ` · ${item.catatan}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0 flex items-start gap-2">
                          <div>
                            <strong
                              className={`tabular-nums block ${
                                item.arah === 'masuk' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {item.arah === 'masuk' ? '+' : '-'} {formatRupiah(item.nominal)}
                            </strong>
                            <span className="text-[10px] text-slate-500 tabular-nums">
                              Saldo {formatRupiah(item.saldoBerjalan)}
                            </span>
                          </div>
                          {canOperateDapur && (isSuperAdmin || !todayStr || item.tanggal === todayStr) && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteDialog({
                                  kind: 'buku_masak',
                                  id: item.id,
                                  label: `${item.uraian} (${formatRupiah(item.nominal)})`,
                                })
                              }
                              className="p-1 text-slate-400 hover:text-rose-600 rounded"
                              aria-label="Hapus entri Buku 1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* KARTU BUKU 2: DOMPET KAS JUALAN MALAM DAPUR */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                        Buku 2 &bull; Usaha Jualan Malam
                      </span>
                      <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                        Dompet Kas Jualan Malam Dapur
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Hanya ditarik sebagai subsidi bila Dompet Belanja Masak Harian minus.
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                      <Moon className="w-5 h-5" />
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border bg-indigo-50/60 border-indigo-200">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600">
                        Saldo Kas Jualan Malam
                      </span>
                      <span className="text-[11px] font-bold text-indigo-800 tabular-nums">
                        Laba: {formatRupiah(jualanMalamSummary.labaBersihTotal)}
                      </span>
                    </div>
                    <strong className="text-2xl sm:text-3xl font-extrabold tabular-nums text-indigo-950 block mt-1">
                      {formatRupiah(jualanMalamSummary.saldoAkhir)}
                    </strong>
                    <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-indigo-200/60 text-[11px] tabular-nums">
                      <div>
                        <span className="text-slate-500 block">Total Omzet</span>
                        <strong className="text-emerald-700">
                          {formatRupiah(jualanMalamSummary.totalOmzet)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Total Modal</span>
                        <strong className="text-rose-700">
                          {formatRupiah(jualanMalamSummary.totalModal)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Subsidi Keluar</span>
                        <strong className="text-amber-700">
                          {formatRupiah(jualanMalamSummary.totalSubsidiKeluar)}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {canOperateSelectedDate && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openBuku2Modal('omzet_jualan')}
                        className="min-h-[42px] px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4 shrink-0" />
                        Catat Omzet
                      </button>
                      <button
                        type="button"
                        onClick={() => openBuku2Modal('modal_belanja')}
                        className="min-h-[42px] px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <TrendingDown className="w-4 h-4 shrink-0" />
                        Modal / Belanja
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={openSubsidiModal}
                      disabled={!bukuMasakSummary.isMinus || jualanMalamSummary.saldoAkhir <= 0}
                      className={`w-full min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
                        bukuMasakSummary.isMinus && jualanMalamSummary.saldoAkhir > 0
                          ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                          : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
                      }`}
                    >
                      <ArrowRightLeft className="w-4 h-4 shrink-0" />
                      {bukuMasakSummary.isMinus
                        ? `Tutup Kekurangan ${formatRupiah(bukuMasakSummary.kekurangan)}`
                        : 'Tutup Kekurangan (Nonaktif — Buku 1 Aman)'}
                    </button>
                  </div>
                )}
              </div>

              {/* Riwayat Buku 2 */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-slate-900">
                      Mutasi Buku 2 ({formatMonthLabel(selectedMonth)})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Omzet jualan malam, belanja modal &amp; subsidi keluar.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-indigo-700 tabular-nums whitespace-nowrap shrink-0">
                    {jualanMalamDisplay.length} entri
                  </span>
                </div>

                {jualanMalamDisplay.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Belum ada catatan Buku 2 pada periode ini.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                    {jualanMalamDisplay.map((item) => (
                      <div key={item.id} className="p-3.5 flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {formatTanggalPendek(item.tanggal)}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                item.tipe === 'omzet_jualan'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : item.tipe === 'subsidi_ke_masak'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {item.tipe === 'omzet_jualan'
                                ? 'Omzet Malam'
                                : item.tipe === 'subsidi_ke_masak'
                                ? 'Subsidi ke Buku 1'
                                : 'Modal / Belanja'}
                            </span>
                          </div>
                          <p className="font-semibold text-slate-900 mt-1">{item.uraian}</p>
                          <p className="text-[11px] text-slate-500">
                            PJ: {item.penanggung_jawab || '-'}
                            {item.catatan ? ` · ${item.catatan}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0 flex items-start gap-2">
                          <div>
                            <strong
                              className={`tabular-nums block ${
                                item.arah === 'masuk' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {item.arah === 'masuk' ? '+' : '-'} {formatRupiah(item.nominal)}
                            </strong>
                            <span className="text-[10px] text-slate-500 tabular-nums">
                              Saldo {formatRupiah(item.saldoBerjalan)}
                            </span>
                          </div>
                          {canOperateDapur && (isSuperAdmin || !todayStr || item.tanggal === todayStr) && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteDialog({
                                  kind: 'jualan_malam',
                                  id: item.id,
                                  label: `${item.uraian} (${formatRupiah(item.nominal)})`,
                                })
                              }
                              className="p-1 text-slate-400 hover:text-rose-600 rounded"
                              aria-label="Hapus entri Buku 2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ARSIP BUKU KAS DAPUR UMUM (JIKA ADA DATA LAMA) */}
          {(kasList.length > 0 || canOperateSelectedDate) && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-col gap-3">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    Catatan Kas Dapur Umum / Arsip
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Saldo arsip kas umum: <strong className="tabular-nums">{formatRupiah(kasAllChrono.saldoAkhir)}</strong>
                  </p>
                </div>

                <div className="flex flex-col gap-2 w-full">
                  {canOperateSelectedDate && (
                    <div className="grid grid-cols-2 gap-2 w-full">
                      <button
                        type="button"
                        onClick={() => openKasModal('masuk')}
                        className="w-full min-h-[38px] px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        Kas Masuk Lain
                      </button>
                      <button
                        type="button"
                        onClick={() => openKasModal('keluar')}
                        className="w-full min-h-[38px] px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        Belanja Lain
                      </button>
                    </div>
                  )}
                  <div className="relative w-full">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={kasSearch}
                      onChange={(e) => setKasSearch(e.target.value)}
                      placeholder="Cari arsip..."
                      className="w-full min-h-[38px] pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 w-full">
                    <CustomDropdown
                      size="sm"
                      value={kasFilterPeriode}
                      onChange={(val) => setKasFilterPeriode(val as 'bulan_ini' | 'semua')}
                      options={[
                        { value: 'bulan_ini', label: `Bulan ${formatMonthLabel(selectedMonth)}` },
                        { value: 'semua', label: 'Semua Riwayat' },
                      ]}
                    />
                    <CustomDropdown
                      size="sm"
                      align="right"
                      value={kasFilterJenis}
                      onChange={(val) => setKasFilterJenis(val as 'semua' | JenisKasDapur)}
                      options={[
                        { value: 'semua', label: 'Semua Jenis' },
                        { value: 'masuk', label: 'Uang Masuk' },
                        { value: 'keluar', label: 'Pengeluaran' },
                      ]}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleExportKasExcel}
                    disabled={kasFiltered.length === 0}
                    className="w-full min-h-[38px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                    Export Excel
                  </button>
                </div>
              </div>

              {kasFiltered.length > 0 && (
                <div className="divide-y divide-slate-100">
                  {kasFiltered.map((k) => (
                    <div key={k.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatTanggalPendek(k.tanggal)} &bull; {k.kategori}
                        </span>
                        <p className="font-semibold text-slate-900 truncate">{k.uraian}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <strong className={k.jenis === 'masuk' ? 'text-emerald-700' : 'text-rose-700'}>
                            {k.jenis === 'masuk' ? '+' : '-'} {formatRupiah(k.nominal)}
                          </strong>
                          <span className="text-[10px] text-slate-500 block">
                            Saldo {formatRupiah(k.saldoBerjalan)}
                          </span>
                        </div>
                        {canOperateDapur && (isSuperAdmin || !todayStr || k.tanggal === todayStr) && (
                          <button
                            type="button"
                            onClick={() => openKasModal(k.jenis, k)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg font-semibold text-slate-700"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MODALS                                                    */}
      {/* ========================================================= */}

      {/* Modal Catatan & PJ Sesi Masak (Waktu Terkunci Permanen) */}
      {editingSesi && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditSesi}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                Catatan &amp; PJ Sesi Masak {editingSesi.shift === 'pagi' ? 'Pagi' : 'Sore'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSesi(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isSuperAdmin ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                  <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Mode Admin Utama: Atur Jam Masak ({formatTanggalPendek(editingSesi.tanggal)})</span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] text-slate-600 font-semibold block mb-1">
                      Jam Mulai (WIB)
                    </label>
                    <input
                      type="time"
                      required
                      value={sesiStartTimeInput}
                      onChange={(e) => setSesiStartTimeInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-emerald-200 rounded-lg font-mono text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600 font-semibold block mb-1">
                      Jam Selesai (WIB)
                    </label>
                    <input
                      type="time"
                      value={sesiFinishTimeInput}
                      onChange={(e) => setSesiFinishTimeInput(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-emerald-200 rounded-lg font-mono text-xs text-slate-900"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                  <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Waktu Masak Terkunci Real-Time (Tidak Dapat Diubah)</span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Jam Mulai</span>
                    <strong className="font-mono text-sm text-slate-900 tabular-nums">
                      {formatTimeClock(editingSesi.started_at)} WIB
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Jam Matang / Selesai</span>
                    <strong className="font-mono text-sm text-slate-900 tabular-nums">
                      {editingSesi.finished_at
                        ? `${formatTimeClock(editingSesi.finished_at)} WIB`
                        : 'Masih Memasak'}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Menu Ringkas</label>
              <input
                type="text"
                value={sesiMenuInput}
                onChange={(e) => setSesiMenuInput(e.target.value)}
                placeholder="Contoh: Nasi Putih + Sayur Sop + Tahu Tempe"
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Penanggung Jawab</label>
              <input
                type="text"
                value={sesiPjInput}
                onChange={(e) => setSesiPjInput(e.target.value)}
                placeholder="Nama koordinator / petugas shift"
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Catatan</label>
              <textarea
                rows={2}
                value={sesiCatatanInput}
                onChange={(e) => setSesiCatatanInput(e.target.value)}
                placeholder="Catatan kendala gas/bahan atau kondisi masakan..."
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSesi(null)}
                className="min-h-[40px] px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
              >
                Simpan Catatan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tambah / Edit Menu */}
      {showMenuModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMenu}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                Jadwal Menu Shift {menuFormShift === 'pagi' ? 'Pagi (05:45)' : 'Sore (16:45)'}
              </h3>
              <button
                type="button"
                onClick={() => setShowMenuModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <CustomDatePicker
                  size="sm"
                  label="Tanggal"
                  min={!isSuperAdmin && todayStr ? todayStr : undefined}
                  value={menuFormTanggal}
                  onChange={setMenuFormTanggal}
                />
              </div>
              <div>
                <CustomDropdown
                  size="sm"
                  align="right"
                  label="Shift"
                  value={menuFormShift}
                  onChange={(val) => setMenuFormShift(val as DapurShift)}
                  options={[
                    { value: 'pagi', label: 'Pagi (Maks 05:45)' },
                    { value: 'sore', label: 'Sore (Maks 16:45)' },
                  ]}
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Menu Utama *</label>
              <input
                type="text"
                required
                value={menuFormUtama}
                onChange={(e) => setMenuFormUtama(e.target.value)}
                placeholder="Contoh: Nasi Putih / Nasi Goreng Santri"
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Sayur / Pendamping</label>
              <input
                type="text"
                value={menuFormSayur}
                onChange={(e) => setMenuFormSayur(e.target.value)}
                placeholder="Contoh: Sayur Lodeh / Tumis Kangkung"
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Lauk / Tambahan</label>
                <input
                  type="text"
                  value={menuFormLauk}
                  onChange={(e) => setMenuFormLauk(e.target.value)}
                  placeholder="Contoh: Telur Dadar + Sambal"
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Estimasi Porsi</label>
                <input
                  type="number"
                  min={1}
                  value={menuFormPorsi}
                  onChange={(e) => setMenuFormPorsi(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Catatan Belanja / Bahan</label>
              <textarea
                rows={2}
                value={menuFormCatatan}
                onChange={(e) => setMenuFormCatatan(e.target.value)}
                placeholder="Kebutuhan bahan pokok atau catatan alergi/khusus..."
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowMenuModal(false)}
                className="min-h-[40px] px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
              >
                Simpan Menu
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Keterangan Absen */}
      {editingKetTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveKeteranganAbsen}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-slate-200 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">
                Catatan Absen: {editingKetTarget.petugas.nama}
              </h3>
              <button
                type="button"
                onClick={() => setEditingKetTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Keterangan Shift {editingKetTarget.shift === 'pagi' ? 'Pagi' : 'Sore'}
              </label>
              <input
                type="text"
                value={ketInput}
                onChange={(e) => setKetInput(e.target.value)}
                placeholder="Misal: Tukar jaga / izin pulang / terlambat bangun"
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingKetTarget(null)}
                className="min-h-[38px] px-3.5 py-1.5 border border-slate-200 rounded-xl font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-3.5 py-1.5 bg-emerald-600 text-white rounded-xl font-bold"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Buku Kas Dapur */}
      {showKasModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveKas}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                {editingKas ? 'Edit Transaksi Kas Dapur' : 'Catat Kas Dapur'}
              </h3>
              <button
                type="button"
                onClick={() => setShowKasModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <CustomDropdown
                  size="sm"
                  label="Jenis Transaksi"
                  value={kasFormJenis}
                  onChange={(val) => {
                    const j = val as JenisKasDapur;
                    setKasFormJenis(j);
                    setKasFormKategori(
                      j === 'masuk' ? KATEGORI_KAS_MASUK[0] : KATEGORI_KAS_KELUAR[0]
                    );
                  }}
                  options={[
                    { value: 'masuk', label: 'Uang Masuk (+)' },
                    { value: 'keluar', label: 'Pengeluaran Belanja (-)' },
                  ]}
                />
              </div>
              <div>
                <CustomDatePicker
                  size="sm"
                  align="right"
                  label="Tanggal"
                  max={todayStr || undefined}
                  min={!isSuperAdmin && todayStr ? todayStr : undefined}
                  disabled={!isSuperAdmin}
                  value={kasFormTanggal}
                  onChange={(val) => {
                    if (isSuperAdmin) setKasFormTanggal(val);
                  }}
                />
              </div>
            </div>

            <div>
              <CustomDropdown
                size="sm"
                label="Kategori"
                value={kasFormKategori}
                onChange={setKasFormKategori}
                options={(kasFormJenis === 'masuk' ? KATEGORI_KAS_MASUK : KATEGORI_KAS_KELUAR).map(
                  (kat) => ({ value: kat, label: kat })
                )}
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Uraian Belanja / Sumber Dana *</label>
              <input
                type="text"
                required
                value={kasFormUraian}
                onChange={(e) => setKasFormUraian(e.target.value)}
                placeholder={
                  kasFormJenis === 'masuk'
                    ? 'Contoh: Dropping dana belanja mingguan dari Bendahara'
                    : 'Contoh: Belanja sayur pasar + ayam 15 kg + 2 tabung gas LPG'
                }
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nominal (Rp) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={kasFormNominal}
                  onChange={(e) => setKasFormNominal(e.target.value)}
                  placeholder="250000"
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Penanggung Jawab</label>
                <input
                  type="text"
                  value={kasFormPj}
                  onChange={(e) => setKasFormPj(e.target.value)}
                  placeholder="Nama petugas belanja"
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Catatan (Opsional)</label>
              <input
                type="text"
                value={kasFormCatatan}
                onChange={(e) => setKasFormCatatan(e.target.value)}
                placeholder="Nomor nota / keterangan tambahan"
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowKasModal(false)}
                className="min-h-[40px] px-4 py-2 border border-slate-200 rounded-xl font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`min-h-[40px] px-4 py-2 text-white rounded-xl font-bold ${
                  kasFormJenis === 'masuk'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                Simpan Transaksi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Buku 1: Dompet Belanja Masak Harian */}
      {showBuku1Modal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBuku1}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                {buku1Tipe === 'jatah_harian'
                  ? 'Terima Jatah Belanja Harian'
                  : buku1Tipe === 'belanja_pagi'
                  ? 'Catat Belanja Masak Pagi'
                  : 'Catat Belanja Masak Sore'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setBuku1Error(null);
                  setShowBuku1Modal(false);
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {buku1Error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-rose-800 whitespace-pre-line break-words leading-relaxed"
              >
                <p className="font-bold mb-0.5">Gagal menyimpan ke dapur_buku_masak:</p>
                <p className="font-mono text-[11px]">{buku1Error}</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <CustomDatePicker
                  size="sm"
                  label="Tanggal"
                  max={todayStr || undefined}
                  min={!isSuperAdmin && todayStr ? todayStr : undefined}
                  disabled={!isSuperAdmin}
                  value={buku1Tanggal}
                  onChange={(val) => {
                    if (isSuperAdmin) setBuku1Tanggal(val);
                  }}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nominal *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold pointer-events-none">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="0"
                    value={buku1Nominal}
                    onChange={(e) => setBuku1Nominal(formatRibuanInput(e.target.value))}
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 border border-slate-200 rounded-xl tabular-nums font-semibold"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Uraian *</label>
              <input
                type="text"
                required
                value={buku1Uraian}
                onChange={(e) => setBuku1Uraian(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Penanggung Jawab</label>
                <input
                  type="text"
                  value={buku1Pj}
                  onChange={(e) => setBuku1Pj(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Catatan</label>
                <input
                  type="text"
                  value={buku1Catatan}
                  onChange={(e) => setBuku1Catatan(e.target.value)}
                  placeholder="Opsional..."
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setBuku1Error(null);
                  setShowBuku1Modal(false);
                }}
                className="min-h-[40px] px-4 py-2 border border-slate-200 rounded-xl font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl font-bold"
              >
                {saving ? 'Menyimpan...' : 'Simpan ke Buku 1'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Buku 2: Dompet Kas Jualan Malam */}
      {showBuku2Modal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBuku2}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                {buku2Tipe === 'omzet_jualan'
                  ? 'Catat Omzet Jualan Malam'
                  : 'Catat Modal / Belanja Jualan Malam'}
              </h3>
              <button
                type="button"
                onClick={() => setShowBuku2Modal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <CustomDatePicker
                  size="sm"
                  label="Tanggal"
                  max={todayStr || undefined}
                  min={!isSuperAdmin && todayStr ? todayStr : undefined}
                  disabled={!isSuperAdmin}
                  value={buku2Tanggal}
                  onChange={(val) => {
                    if (isSuperAdmin) setBuku2Tanggal(val);
                  }}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nominal *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold pointer-events-none">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="0"
                    value={buku2Nominal}
                    onChange={(e) => setBuku2Nominal(formatRibuanInput(e.target.value))}
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 border border-slate-200 rounded-xl tabular-nums font-semibold"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Uraian *</label>
              <input
                type="text"
                required
                value={buku2Uraian}
                onChange={(e) => setBuku2Uraian(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Penanggung Jawab</label>
                <input
                  type="text"
                  value={buku2Pj}
                  onChange={(e) => setBuku2Pj(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Catatan</label>
                <input
                  type="text"
                  value={buku2Catatan}
                  onChange={(e) => setBuku2Catatan(e.target.value)}
                  placeholder="Opsional..."
                  className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowBuku2Modal(false)}
                className="min-h-[40px] px-4 py-2 border border-slate-200 rounded-xl font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl font-bold"
              >
                Simpan ke Buku 2
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tutup Kekurangan dari Kas Jualan Malam */}
      {showSubsidiModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmSubsidi}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                Tutup Kekurangan dari Kas Jualan Malam
              </h3>
              <button
                type="button"
                onClick={() => setShowSubsidiModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-600">Kekurangan Buku 1 (Belanja Masak):</span>
                <strong className="tabular-nums text-rose-700">
                  -{formatRupiah(bukuMasakSummary.kekurangan)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Saldo Buku 2 (Kas Jualan Malam):</span>
                <strong className="tabular-nums text-indigo-800">
                  {formatRupiah(jualanMalamSummary.saldoAkhir)}
                </strong>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Nominal Subsidi Penutup *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold pointer-events-none">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  placeholder="0"
                  value={subsidiNominal}
                  onChange={(e) => setSubsidiNominal(formatRibuanInput(e.target.value))}
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 border border-slate-200 rounded-xl tabular-nums font-bold"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Keterangan</label>
              <input
                type="text"
                value={subsidiCatatan}
                onChange={(e) => setSubsidiCatatan(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubsidiModal(false)}
                className="min-h-[40px] px-4 py-2 border border-slate-200 rounded-xl font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl font-bold"
              >
                Pindahkan &amp; Seimbangkan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteDialog && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-slate-200 text-xs">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-sm text-slate-900">Konfirmasi Hapus Data</h3>
                <p className="text-slate-600 mt-1">
                  Anda yakin ingin menghapus <strong>{deleteDialog.label}</strong>? Tindakan ini
                  tidak dapat dibatalkan.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialog(null)}
                className="min-h-[38px] px-3.5 py-1.5 border border-slate-200 rounded-xl font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDelete}
                className="min-h-[38px] px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

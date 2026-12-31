'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Clock,
  DoorOpen,
  Package,
  RefreshCw,
  SlidersHorizontal,
  UserPlus,
  Utensils,
  Wallet,
  HeartPulse,
  ShieldAlert,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import QuickMenuConfigModal, { renderQuickMenuIcon } from '@/components/QuickMenuConfigModal';
import { ToastNotification } from '@/components/ui';
import {
  type DapurSesiMasak,
  LS_DAPUR_SESI_KEY,
  fetchTableWithFallback,
} from '@/lib/dapur';
import { fetchSarprasLaporan } from '@/lib/sarpras';
import {
  DEFAULT_MENU_CEPAT_IDS,
  DEFAULT_MOBILE_NAV_HREFS,
  QUICK_MENU_CATALOG,
  type QuickMenuCatalogItem,
  getDynamicTahunAjaranAktif,
  isMissingColumnError,
  mergeAturanOperasional,
  normalizeMenuCepatIds,
  readExtendedLocal,
  readMobileNavPrefs,
  subscribePengaturanUpdated,
  writeExtendedLocal,
  writeMobileNavPrefs,
} from '@/lib/pengaturan';
import {
  computeJadwalSholatBululawang,
  formatHariPasaranIndo,
  getHijriDate,
  getNextPrayerCountdown,
  getWibTodayIso,
} from '@/lib/kalender';
import { useAuth } from '@/lib/auth';

const KEUANGAN_TUNGGAKAN_URL = 'https://keuangan.annur1.web.id/tunggakan';

interface SantriLiteRow {
  id: string;
  nama_lengkap?: string;
  nis?: string;
  status: string;
  tgl_masuk?: string | null;
}

interface PengaturanRow {
  id?: number;
  kota_surat?: string;
  rekening_bank?: string;
  rekening_nomor?: string;
  rekening_atas_nama?: string;
  kop_surat_url?: string;
  aturan_operasional?: unknown;
}

interface AbsenLiteRow {
  santri_id?: string;
  status: string;
}

interface IzinLiteRow {
  id: string;
  jenis_izin: string;
  tgl_rencana_kembali: string;
  alasan?: string | null;
  status: string;
}

interface TransaksiLiteRow {
  dompet?: string | null;
  tipe?: string | null;
  kategori?: string | null;
  keterangan?: string | null;
}

interface SakitLiteRow {
  tgl_sakit: string;
  status: string;
}

interface PelanggaranLiteRow {
  status_takzir: string;
}

type MasakBadgeStatus = 'tepat_waktu' | 'terlambat' | 'sedang_masak' | 'belum_mulai';

interface ActionRowItem {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  tone: 'rose' | 'amber' | 'sky';
  icon: React.ComponentType<{ className?: string }>;
}

const PASTEL_CIRCLE_CLASSES: Record<QuickMenuCatalogItem['tone'], string> = {
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  blue: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
  indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  teal: 'bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-300',
  violet: 'bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300',
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

const MONTH_NAME_TO_NUM: Record<string, string> = {
  januari: '01',
  jan: '01',
  februari: '02',
  feb: '02',
  maret: '03',
  mar: '03',
  april: '04',
  apr: '04',
  mei: '05',
  juni: '06',
  jun: '06',
  juli: '07',
  jul: '07',
  agustus: '08',
  agu: '08',
  ags: '08',
  september: '09',
  sep: '09',
  oktober: '10',
  okt: '10',
  november: '11',
  nov: '11',
  desember: '12',
  des: '12',
};

function getWibHour(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hh = Number(parts.find((p) => p.type === 'hour')?.value || '0');
  return hh === 24 ? 0 : hh;
}

function getWibTimeHm(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hh = parts.find((p) => p.type === 'hour')?.value || '00';
  const mm = parts.find((p) => p.type === 'minute')?.value || '00';
  return `${hh === '24' ? '00' : hh}:${mm}`;
}

function getGreetingIndo(date: Date | null): string {
  if (!date) return 'Assalamu’alaikum';
  const h = getWibHour(date);
  if (h < 11) return 'Selamat Pagi';
  if (h < 15) return 'Selamat Siang';
  if (h < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

function parseIzinBatasJam(alasan?: string | null): string {
  if (!alasan) return '17:00';
  const marker = '[IZIN_META:';
  const idx = alasan.indexOf(marker);
  if (idx === -1) return '17:00';
  try {
    const raw = alasan.slice(idx + marker.length, alasan.lastIndexOf(']'));
    const parsed = JSON.parse(raw) as { b?: string };
    return typeof parsed.b === 'string' && /^\d{2}:\d{2}$/.test(parsed.b) ? parsed.b : '17:00';
  } catch {
    return '17:00';
  }
}

function getStartPeriodeDariTglMasuk(tglMasuk?: string | null): string | null {
  if (!tglMasuk) return null;
  const match = String(tglMasuk)
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  let yr = Number(match[1]);
  let mo = Number(match[2]);
  const dy = Number(match[3]);
  if (!yr || mo < 1 || mo > 12 || dy < 1 || dy > 31) return null;
  if (dy >= 26) {
    mo += 1;
    if (mo > 12) {
      mo = 1;
      yr += 1;
    }
  }
  return `${yr}-${String(mo).padStart(2, '0')}`;
}

function calcDiffDaysIso(startIso?: string | null, endIso?: string | null): number {
  if (!startIso || !endIso) return 0;
  const sm = String(startIso)
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  const em = String(endIso)
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!sm || !em) return 0;
  const startUtc = Date.UTC(Number(sm[1]), Number(sm[2]) - 1, Number(sm[3]));
  const endUtc = Date.UTC(Number(em[1]), Number(em[2]) - 1, Number(em[3]));
  return Math.max(0, Math.floor((endUtc - startUtc) / 86400000));
}

function extractPeriodeTokens(text: string): string[] {
  const found = new Set<string>();
  const isoMatches = text.matchAll(/\b(20\d{2})-(0[1-9]|1[0-2])\b/g);
  for (const m of isoMatches) found.add(`${m[1]}-${m[2]}`);
  const idMatches = text.toLowerCase().matchAll(
    /\b(januari|jan|februari|feb|maret|mar|april|apr|mei|juni|jun|juli|jul|agustus|agu|ags|september|sep|oktober|okt|november|nov|desember|des)\s+(20\d{2})\b/g
  );
  for (const m of idMatches) {
    const mm = MONTH_NAME_TO_NUM[m[1]];
    if (mm) found.add(`${m[2]}-${mm}`);
  }
  return Array.from(found);
}

function formatCountdownCompact(raw: string): string {
  // Rapikan pemisah jam agar tetap bersih dan proporsional dengan font-sans tabular-nums
  return raw.replace(/^-?\s*/, '').replace(/\s*:\s*/g, ':');
}

function resolveMasakOverview(pagi?: DapurSesiMasak, sore?: DapurSesiMasak): {
  status: MasakBadgeStatus;
  label: string;
  detail: string;
} {
  const pagiSt = pagi?.status_waktu;
  const soreSt = sore?.status_waktu;

  if (pagiSt === 'terlambat' || soreSt === 'terlambat') {
    const which = pagiSt === 'terlambat' && soreSt === 'terlambat' ? 'Pagi & Sore' : pagiSt === 'terlambat' ? 'Sesi Pagi' : 'Sesi Sore';
    const selisih = pagiSt === 'terlambat' ? pagi?.selisih_menit || 0 : sore?.selisih_menit || 0;
    return {
      status: 'terlambat',
      label: 'Telat',
      detail: selisih > 0 ? `${which} (+${selisih} mnt)` : which,
    };
  }
  if (pagiSt === 'sedang_masak' || soreSt === 'sedang_masak') {
    return {
      status: 'sedang_masak',
      label: 'Sedang Masak',
      detail: soreSt === 'sedang_masak' ? 'Sesi Sore berlangsung' : 'Sesi Pagi berlangsung',
    };
  }
  if (pagiSt === 'tepat_waktu' || soreSt === 'tepat_waktu') {
    const doneCount = (pagiSt === 'tepat_waktu' ? 1 : 0) + (soreSt === 'tepat_waktu' ? 1 : 0);
    return {
      status: 'tepat_waktu',
      label: 'Tepat Waktu',
      detail: `${doneCount}/2 sesi sesuai jadwal`,
    };
  }
  return {
    status: 'belum_mulai',
    label: 'Belum Mulai',
    detail: 'Belum ada sesi hari ini',
  };
}

export default function DashboardPage() {
  const { pengurus, activeUnit } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowClock, setNowClock] = useState<Date | null>(null);

  const [tahunAjaran, setTahunAjaran] = useState('');
  const [bulanLabel, setBulanLabel] = useState('Bulan Ini');
  const [menuCepatIds, setMenuCepatIds] = useState<string[]>(DEFAULT_MENU_CEPAT_IDS);
  const [mobileNavHrefs, setMobileNavHrefs] = useState<string[]>(DEFAULT_MOBILE_NAV_HREFS);
  const [rawPengaturanDb, setRawPengaturanDb] = useState<PengaturanRow | null>(null);

  const [quickConfigOpen, setQuickConfigOpen] = useState(false);
  const [savingQuickConfig, setSavingQuickConfig] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; variant: 'success' | 'error' }>({
    open: false,
    message: '',
    variant: 'success',
  });

  const [jamaahStats, setJamaahStats] = useState({ total: 0, hadir: 0, persen: 0 });
  const [izinStats, setIzinStats] = useState({ sedangPulang: 0, terlambat: 0 });
  const [syahriyahStats, setSyahriyahStats] = useState({ lunas: 0, wajib: 0, persen: 0 });
  const [masakInfo, setMasakInfo] = useState<{
    status: MasakBadgeStatus;
    label: string;
    detail: string;
  }>({
    status: 'belum_mulai',
    label: 'Belum Mulai',
    detail: 'Belum ada sesi hari ini',
  });
  const [attentionCounts, setAttentionCounts] = useState({
    izinTerlambat: 0,
    sarprasAktif: 0,
    psbMenunggu: 0,
    sakitLama: 0,
    takzirPending: 0,
  });

  const fetchSummary = useCallback(async () => {
    if (!activeUnit) {
      return;
    }
    const now = new Date();
    const todayIso = getWibTodayIso(now);
    const [yyyyNum, mmNum, ddNum] = todayIso.split('-').map(Number);
    const yyyy = yyyyNum || now.getFullYear();
    const mm = String(mmNum || now.getMonth() + 1).padStart(2, '0');
    const monthPrefix = `${yyyy}-${mm}`;
    const currentHm = getWibTimeHm(now);
    const startYear = mmNum >= 7 ? yyyy : yyyy - 1;
    const wibAnchorDate = new Date(Date.UTC(yyyy, mmNum - 1, ddNum, 5, 0, 0));
    const activeTa = getDynamicTahunAjaranAktif(wibAnchorDate);

    const namaBulan = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
    ];

    const [
      santriRes,
      pengaturanRes,
      jamaahRes,
      izinRes,
      pembayaranRes,
      transaksiRes,
      dapurSesiRes,
      sarprasLapRes,
      psbRes,
      sakitRes,
      keamananRes,
    ] = await Promise.all([
      supabase
        .from('santri')
        .select('id, nama_lengkap, nis, status, tgl_masuk')
        .eq('kode_unit_asrama', activeUnit),
      supabase
        .from('pengaturan_aplikasi')
        .select('*')
        .eq('kode_unit', activeUnit)
        .limit(1)
        .maybeSingle(),
      supabase
        .from('absen_jamaah')
        .select('santri_id, status')
        .eq('tgl', todayIso)
        .eq('kode_unit', activeUnit),
      supabase
        .from('izin_pulang')
        .select('id, jenis_izin, tgl_rencana_kembali, alasan, status')
        .eq('kode_unit', activeUnit)
        .in('status', ['disetujui', 'terlambat']),
      supabase
        .from('pembayaran_santri_detail')
        .select('santri_id, item_kode, periode_bulan')
        .eq('periode_bulan', monthPrefix)
        .eq('kode_unit', activeUnit),
      supabase
        .from('keuangan_transaksi')
        .select('dompet, tipe, kategori, keterangan')
        .eq('tipe', 'masuk')
        .eq('kode_unit', activeUnit),
      fetchTableWithFallback<DapurSesiMasak>('dapur_sesi_masak', LS_DAPUR_SESI_KEY, {
        kodeUnit: activeUnit,
      }),
      fetchSarprasLaporan(activeUnit),
      supabase
        .from('psb_pendaftaran')
        .select('id')
        .eq('status', 'menunggu_verifikasi')
        .eq('kode_unit', activeUnit),
      supabase
        .from('santri_sakit')
        .select('tgl_sakit, status')
        .eq('kode_unit', activeUnit)
        .in('status', ['rawat_uks', 'dirujuk']),
      supabase
        .from('keamanan_pelanggaran')
        .select('status_takzir')
        .eq('status_takzir', 'belum_selesai')
        .eq('kode_unit', activeUnit),
    ]);

    if (santriRes.error) throw santriRes.error;

    const setting = (pengaturanRes.data || {}) as PengaturanRow;
    const localExt = readExtendedLocal();
    const mergedAturan = mergeAturanOperasional(
      setting.aturan_operasional ?? localExt?.aturan_operasional
    );

    const santriList = (santriRes.data || []) as SantriLiteRow[];
    const activeAllIds = new Set(
      santriList
        .filter((s) => ['aktif', 'ndalem', 'beasiswa_lazis'].includes(s.status))
        .map((s) => s.id)
    );

    // 1. Jamaah hari ini
    const jamaahRows = (jamaahRes.error ? [] : jamaahRes.data || []) as AbsenLiteRow[];
    let jTotal = 0;
    let jHadir = 0;
    for (const row of jamaahRows) {
      if (row.santri_id && !activeAllIds.has(row.santri_id)) continue;
      jTotal += 1;
      if (String(row.status || '').toLowerCase().trim() === 'hadir') jHadir += 1;
    }

    // 2. Santri izin pulang & terlambat
    const izinRows = (izinRes.error ? [] : izinRes.data || []) as IzinLiteRow[];
    let izinLate = 0;
    for (const row of izinRows) {
      const batasJam = parseIzinBatasJam(row.alasan);
      const isLate =
        row.status === 'terlambat' ||
        todayIso > row.tgl_rencana_kembali ||
        (row.jenis_izin === 'tidak_menginap' &&
          todayIso === row.tgl_rencana_kembali &&
          currentHm > batasJam);
      if (isLate) izinLate += 1;
    }

    // 3. Progres Syahriyah bulan ini
    const wajibSantri = santriList.filter((s) => {
      if (s.status !== 'aktif') return false;
      const startPeriode = getStartPeriodeDariTglMasuk(s.tgl_masuk);
      return !startPeriode || startPeriode <= monthPrefix;
    });
    const paidIds = new Set<string>();
    if (!pembayaranRes.error && Array.isArray(pembayaranRes.data)) {
      for (const det of pembayaranRes.data as Array<{
        santri_id?: string;
        item_kode?: string;
      }>) {
        if (!det.santri_id) continue;
        const kode = String(det.item_kode || '').toLowerCase();
        if (kode.startsWith('syahriyah')) paidIds.add(det.santri_id);
      }
    }
    if (!transaksiRes.error && Array.isArray(transaksiRes.data)) {
      const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const byLongestName = [...wajibSantri].sort(
        (a, b) => (b.nama_lengkap || '').trim().length - (a.nama_lengkap || '').trim().length
      );
      for (const tx of transaksiRes.data as TransaksiLiteRow[]) {
        const kat = String(tx.kategori || '').toLowerCase();
        const ket = String(tx.keterangan || '');
        if (tx.dompet !== 'operasional' && !kat.includes('syahriyah')) continue;
        const tokens = extractPeriodeTokens(`${kat} ${ket}`);
        if (!tokens.includes(monthPrefix)) continue;
        const ketLower = ket.toLowerCase();
        const nisMatch = wajibSantri.filter((s) => {
          const nis = String(s.nis || '').trim().toLowerCase();
          if (nis.length < 3) return false;
          return new RegExp(`(^|[^a-z0-9])${escapeRe(nis)}([^a-z0-9]|$)`).test(ketLower);
        });
        if (nisMatch.length > 0) {
          nisMatch.forEach((s) => paidIds.add(s.id));
        } else {
          const nameMatch = byLongestName.find((s) => {
            const nm = String(s.nama_lengkap || '').trim().toLowerCase();
            if (nm.length < 4) return false;
            return new RegExp(`(^|[^a-z0-9])${escapeRe(nm)}([^a-z0-9]|$)`).test(ketLower);
          });
          if (nameMatch) paidIds.add(nameMatch.id);
        }
      }
    }
    const wajibCount = wajibSantri.length;
    const lunasCount = wajibSantri.filter((s) => paidIds.has(s.id)).length;
    const syahriyahPersen = wajibCount > 0 ? Math.round((lunasCount / wajibCount) * 100) : 0;

    // 4. Info Masak hari ini
    const sesiList = dapurSesiRes.rows || [];
    const todayPagi = sesiList.find((s) => s.tanggal === todayIso && s.shift === 'pagi');
    const todaySore = sesiList.find((s) => s.tanggal === todayIso && s.shift === 'sore');

    // 5. Perlu Tindakan Hari Ini
    const sarprasAktif = (sarprasLapRes.rows || []).filter((r) => {
      const st = String(r.status || '').toLowerCase().trim();
      return st === 'menunggu' || st === 'diproses' || st === 'proses';
    }).length;
    const psbMenunggu = psbRes.error ? 0 : (psbRes.data || []).length;
    const sakitLama = (sakitRes.error ? [] : (sakitRes.data || []) as SakitLiteRow[]).filter(
      (r) => calcDiffDaysIso(r.tgl_sakit, todayIso) >= 3
    ).length;
    const takzirPending = keamananRes.error
      ? 0
      : ((keamananRes.data || []) as PelanggaranLiteRow[]).length;

    setTahunAjaran(activeTa || `${startYear}/${startYear + 1}`);
    setBulanLabel(`${namaBulan[Math.max(0, Math.min(11, mmNum - 1))]} ${yyyy}`);
    setMenuCepatIds(mergedAturan.menu_cepat_ids);
    setRawPengaturanDb(setting);
    setJamaahStats({
      total: jTotal,
      hadir: jHadir,
      persen: jTotal > 0 ? Math.round((jHadir / jTotal) * 100) : 0,
    });
    setIzinStats({ sedangPulang: izinRows.length, terlambat: izinLate });
    setSyahriyahStats({ lunas: lunasCount, wajib: wajibCount, persen: syahriyahPersen });
    setMasakInfo(resolveMasakOverview(todayPagi, todaySore));
    setAttentionCounts({
      izinTerlambat: izinLate,
      sarprasAktif,
      psbMenunggu,
      sakitLama,
      takzirPending,
    });
  }, [activeUnit]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      await fetchSummary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat ringkasan data.');
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setNowClock(new Date());
      setMobileNavHrefs(readMobileNavPrefs());
    }, 0);
    const interval = setInterval(() => {
      setNowClock(new Date());
    }, 1000);
    return () => {
      clearTimeout(t);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchSummary()
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat ringkasan data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const unsub = subscribePengaturanUpdated(() => {
      if (active) void fetchSummary();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [fetchSummary]);

  const calendarInfo = useMemo(() => {
    if (!nowClock) {
      return {
        masehiPasaran: 'Memuat tanggal...',
        hijriFormatted: '',
        nextName: 'Sholat',
        nextTime: '--:--',
        countdown: '--:--:--',
      };
    }
    const todayIso = getWibTodayIso(nowClock);
    const masehiPasaran = formatHariPasaranIndo(todayIso);
    const hijri = getHijriDate(todayIso, 0);
    const sholat = computeJadwalSholatBululawang(todayIso);
    const countdown = getNextPrayerCountdown(nowClock, sholat);
    return {
      masehiPasaran,
      hijriFormatted: hijri.formatted,
      nextName: countdown.nextName,
      nextTime: countdown.nextTime,
      countdown: formatCountdownCompact(countdown.remainingFormatted),
    };
  }, [nowClock]);

  const quickMenuItems = useMemo(() => {
    const ids = normalizeMenuCepatIds(menuCepatIds);
    return ids
      .map((id) => QUICK_MENU_CATALOG.find((item) => item.id === id))
      .filter((item): item is QuickMenuCatalogItem => Boolean(item))
      .slice(0, 8);
  }, [menuCepatIds]);

  const actionItems = useMemo<ActionRowItem[]>(() => {
    const list: ActionRowItem[] = [];
    if (attentionCounts.izinTerlambat > 0) {
      list.push({
        id: 'izin-late',
        title: `${attentionCounts.izinTerlambat} santri terlambat kembali`,
        subtitle: 'Segera tindak lanjuti di menu Perizinan',
        href: '/perizinan',
        tone: 'rose',
        icon: DoorOpen,
      });
    }
    if (attentionCounts.sarprasAktif > 0) {
      list.push({
        id: 'sarpras-active',
        title: `${attentionCounts.sarprasAktif} laporan sarpras aktif`,
        subtitle: 'Menunggu penanganan atau sedang diproses',
        href: '/sarpras',
        tone: 'amber',
        icon: Package,
      });
    }
    if (attentionCounts.psbMenunggu > 0) {
      list.push({
        id: 'psb-pending',
        title: `${attentionCounts.psbMenunggu} pendaftar PSB menunggu verifikasi`,
        subtitle: 'Periksa berkas & konfirmasi pembayaran',
        href: '/pendaftaran',
        tone: 'sky',
        icon: UserPlus,
      });
    }
    if (attentionCounts.sakitLama > 0) {
      list.push({
        id: 'sakit-lama',
        title: `${attentionCounts.sakitLama} santri dirawat ≥ 3 hari`,
        subtitle: 'Pantau perkembangan di Poskestren',
        href: '/kesehatan',
        tone: 'rose',
        icon: HeartPulse,
      });
    }
    if (attentionCounts.takzirPending > 0) {
      list.push({
        id: 'takzir-pending',
        title: `${attentionCounts.takzirPending} takzir belum selesai`,
        subtitle: 'Tinjau daftar pembinaan keamanan',
        href: '/keamanan',
        tone: 'amber',
        icon: ShieldAlert,
      });
    }
    return list.slice(0, 3);
  }, [attentionCounts]);

  const handleSaveQuickConfig = async (nextMenuIds: string[], nextMobileHrefs: string[]) => {
    setSavingQuickConfig(true);
    try {
      const normalizedIds = normalizeMenuCepatIds(nextMenuIds).slice(0, 8);
      const updatedNav = writeMobileNavPrefs(nextMobileHrefs);
      setMenuCepatIds(normalizedIds);
      setMobileNavHrefs(updatedNav);

      const localExt = readExtendedLocal();
      const baseAturan = mergeAturanOperasional(
        rawPengaturanDb?.aturan_operasional ?? localExt?.aturan_operasional
      );
      const nextAturan = { ...baseAturan, menu_cepat_ids: normalizedIds };

      const nextExtended = {
        kota_surat: rawPengaturanDb?.kota_surat || localExt?.kota_surat || 'Bululawang, Malang',
        rekening_bank: rawPengaturanDb?.rekening_bank || localExt?.rekening_bank || '',
        rekening_nomor: rawPengaturanDb?.rekening_nomor || localExt?.rekening_nomor || '',
        rekening_atas_nama: rawPengaturanDb?.rekening_atas_nama || localExt?.rekening_atas_nama || '',
        kop_surat_url: rawPengaturanDb?.kop_surat_url || localExt?.kop_surat_url || '',
        aturan_operasional: nextAturan,
      };
      writeExtendedLocal(nextExtended);

      const { error: dbErr } = await supabase
        .from('pengaturan_aplikasi')
        .update({ aturan_operasional: nextAturan })
        .eq('kode_unit', activeUnit);

      if (dbErr && !isMissingColumnError(dbErr)) {
        setToast({ open: true, message: 'Tersimpan di perangkat ini.', variant: 'success' });
      } else {
        setToast({ open: true, message: 'Pintasan & navigasi berhasil disimpan.', variant: 'success' });
      }
      setQuickConfigOpen(false);
    } finally {
      setSavingQuickConfig(false);
    }
  };

  const masakBadgeClass =
    masakInfo.status === 'tepat_waktu'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
      : masakInfo.status === 'terlambat'
        ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
        : masakInfo.status === 'sedang_masak'
          ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

  const firstName = (pengurus?.nama_lengkap || 'Pengurus').trim();

  return (
    <div className="max-w-5xl mx-auto space-y-5 font-sans">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="truncate">{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="text-xs font-semibold underline underline-offset-2 shrink-0 cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      )}

      {/* BLOK 1: Kartu Sapaan & Jadwal Sholat Ringkas */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {getGreetingIndo(nowClock)}
            </p>
            <h1 className="mt-0.5 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {firstName}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {tahunAjaran && <span>TA {tahunAjaran}</span>}
              {tahunAjaran && <span aria-hidden="true">·</span>}
              <span>{calendarInfo.masehiPasaran}</span>
              {calendarInfo.hijriFormatted && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{calendarInfo.hijriFormatted}</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={loading || refreshing}
            title="Muat ulang ringkasan"
            aria-label="Muat ulang ringkasan"
            className="w-9 h-9 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing || loading ? 'animate-spin text-emerald-600' : ''}`} />
          </button>
        </div>

        {/* Strip tipis jadwal sholat berikutnya + hitung mundur (font-sans tabular-nums) */}
        <Link
          href="/kalender"
          className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2.5 group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                Sholat berikutnya
              </p>
              <p className="text-xs sm:text-sm text-slate-900 dark:text-slate-100 leading-snug tabular-nums whitespace-nowrap">
                <span className="font-semibold">{calendarInfo.nextName}</span>
                <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {calendarInfo.nextTime} WIB
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 tabular-nums whitespace-nowrap">
              {calendarInfo.countdown}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition-colors" />
          </div>
        </Link>
      </section>

      {/* BLOK 2: Akses Cepat (Grid 4 Kolom × 2 Baris = 8 Ikon Bulat Pastel) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
            Akses Cepat
          </h2>
          <button
            type="button"
            onClick={() => setQuickConfigOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Atur
          </button>
        </div>

        <div className="grid grid-cols-4 gap-x-2 gap-y-4 sm:gap-x-4">
          {quickMenuItems.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className="group flex flex-col items-center gap-2 py-1 rounded-xl transition-colors"
            >
              <span
                className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${PASTEL_CIRCLE_CLASSES[item.tone]}`}
              >
                {renderQuickMenuIcon(item.iconKey, 'w-5 h-5 sm:w-[22px] sm:h-[22px]')}
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-slate-700 dark:text-slate-300 text-center leading-tight line-clamp-1">
                {item.shortLabel}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* BLOK 3: 4 Kartu Info Harian Penting (Grid 2×2 Kompak, tanpa Santri Aktif) */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4">
        {/* 1. Jamaah */}
        <Link
          href="/absen-jamaah"
          className="group rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/40 p-4 sm:p-5 transition-colors flex flex-col justify-between min-h-[126px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
              Jamaah
            </span>
            <span className="w-8 h-8 rounded-full bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
              <CheckSquare className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            {loading ? (
              <div className="h-8 w-20 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ) : (
              <p className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
                {jamaahStats.persen}%
              </p>
            )}
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {jamaahStats.total > 0
                ? `${jamaahStats.hadir}/${jamaahStats.total} hadir hari ini`
                : 'Belum ada input hari ini'}
            </p>
          </div>
        </Link>

        {/* 2. Santri Pulang */}
        <Link
          href="/perizinan"
          className="group rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/40 p-4 sm:p-5 transition-colors flex flex-col justify-between min-h-[126px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
              Santri Pulang
            </span>
            <span className="w-8 h-8 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <DoorOpen className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            {loading ? (
              <div className="h-8 w-16 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ) : (
              <p className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
                {izinStats.sedangPulang}
              </p>
            )}
            <p
              className={`mt-1 text-xs tabular-nums truncate ${
                izinStats.terlambat > 0
                  ? 'text-rose-600 dark:text-rose-400 font-medium'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {izinStats.terlambat > 0
                ? `${izinStats.terlambat} terlambat kembali`
                : 'Semua tepat jadwal'}
            </p>
          </div>
        </Link>

        {/* 3. Progres Syahriyah -> SSO langsung ke keuangan.annur1.web.id/tunggakan */}
        <a
          href={KEUANGAN_TUNGGAKAN_URL}
          rel="noopener noreferrer"
          className="group rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/40 p-4 sm:p-5 transition-colors flex flex-col justify-between min-h-[126px]"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-tight">
              Progres Syahriyah
            </span>
            <span className="w-7 h-7 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="mt-2.5">
            {loading ? (
              <div className="h-8 w-20 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ) : (
              <p className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
                {syahriyahStats.persen}%
              </p>
            )}
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#059669] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, syahriyahStats.persen))}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {bulanLabel}
              </p>
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 whitespace-nowrap">
                Detail
                <ArrowUpRight className="w-3 h-3" />
              </span>
            </div>
          </div>
        </a>

        {/* 4. Info Masak */}
        <Link
          href="/dapur"
          className="group rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/40 p-4 sm:p-5 transition-colors flex flex-col justify-between min-h-[126px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
              Info Masak
            </span>
            <span className="w-8 h-8 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Utensils className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            {loading ? (
              <div className="h-7 w-24 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs sm:text-sm font-semibold ${masakBadgeClass}`}
              >
                {masakInfo.status === 'tepat_waktu' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                {masakInfo.status === 'terlambat' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                {(masakInfo.status === 'sedang_masak' || masakInfo.status === 'belum_mulai') && (
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                )}
                {masakInfo.label}
              </span>
            )}
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {masakInfo.detail}
            </p>
          </div>
        </Link>
      </section>

      {/* BLOK 4: Perlu Tindakan Hari Ini (Maksimal 3 baris ringkas) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-5 sm:p-6">
        <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Perlu Tindakan Hari Ini
        </h2>

        {loading ? (
          <div className="space-y-2.5">
            <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          </div>
        ) : actionItems.length === 0 ? (
          <div className="flex items-center gap-3 py-2 text-sm text-slate-600 dark:text-slate-300">
            <span className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </span>
            <span>Semua terpantau aman hari ini.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {actionItems.map((item) => {
              const Icon = item.icon;
              const iconTone =
                item.tone === 'rose'
                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
                  : item.tone === 'amber'
                    ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300';
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1 group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${iconTone}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate tabular-nums group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-emerald-600 shrink-0 transition-colors" />
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {quickConfigOpen && (
        <QuickMenuConfigModal
          open={quickConfigOpen}
          initialMenuIds={menuCepatIds.slice(0, 8)}
          initialMobileHrefs={mobileNavHrefs}
          saving={savingQuickConfig}
          onClose={() => setQuickConfigOpen(false)}
          onSave={handleSaveQuickConfig}
        />
      )}

      <ToastNotification
        open={toast.open}
        message={toast.message}
        variant={toast.variant}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
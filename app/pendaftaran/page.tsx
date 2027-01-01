'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  ClipboardCopy,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Eye,
  HelpCircle,
  Info,
  MessageCircle,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { CustomDatePicker, CustomDropdown, ToastNotification } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth, TransparencyBanner } from '@/lib/auth';
import {
  DEFAULT_KAMAR_MASTER,
  DEFAULT_PENGATURAN_FORM,
  DEFAULT_SKEMA_PENDAFTARAN,
  getDynamicTahunPsbInfo,
  getDynamicTodayIsoWib,
  getTahunAjaranForDate,
  mergeAturanOperasional,
  subscribePengaturanUpdated,
  type SkemaPendaftaranConfig,
} from '@/lib/pengaturan';
import { formatRupiah } from '@/lib/laporan';
import { insertKeuanganTransaksiResilient } from '@/lib/keuangan';
import { requestNextGlobalNis, requestNextNoRegistrasi } from '@/lib/identifiers';
import { getUnitDisplayName, normalizeUnitKode, toUnitUrlSlug } from '@/lib/unit';
import {
  classifyKamarSppTier,
  SANTRI_NDALEM_TARIF_DEFAULT,
} from '@/lib/tahun-ajaran';
import {
  calculateCustomPsbPaket,
  computePsbSisaTagihan,
  deletePsbRecord,
  downloadPsbCicilanNotaPng,
  fetchPsbCicilanForUnit,
  fetchPsbRecords,
  groupCicilanByPsbId,
  isVipPaket,
  matchPsbPaketFromList,
  normalizePaketKey,
  normalizePsbPaketListShared,
  normalizeTitleCaseFinal,
  normalizeWaNumber,
  PSB_CICILAN_STATUS_META,
  PSB_JENJANG_OPTIONS,
  PSB_PAKET_LOCAL_KEY,
  PSB_STATUS_META,
  PSB_TABLE_SQL,
  resolvePsbApplicantBaseTotal,
  savePsbRecord,
  toTitleCase,
  toWaMeDigits,
  verifikasiPsbCicilanViaRpc,
  type PsbCicilanRecord,
  type PsbPaket,
  type PsbPaketCustom,
  type PsbPendaftaranRecord,
  type PsbStatus,
} from '@/lib/psb';

const MIN_PSB_DP = 300000;

function readUnitPsbPaketLocal(kodeUnit?: string): PsbPaketCustom[] {
  if (typeof window === 'undefined' || !kodeUnit) return [];
  try {
    const raw = window.localStorage.getItem(`${PSB_PAKET_LOCAL_KEY}__${kodeUnit}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return normalizePsbPaketListShared(parsed);
  } catch {
    return [];
  }
}

const REJECT_PRESET_REASONS = [
  'Bukti transfer tidak valid / palsu',
  'Dana belum masuk di mutasi rekening pondok',
  'Nominal transfer tidak sesuai ketentuan DP minimal',
];

function clearPsbLocalCache() {
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      const lower = k.toLowerCase();
      if (
        lower.startsWith('sb-') ||
        lower.includes('auth') ||
        lower.includes('token') ||
        lower.includes('session') ||
        lower.includes('theme') ||
        lower.includes('pengaturan')
      ) {
        continue;
      }
      if (lower.includes('psb') || lower.includes('pendaftaran') || lower.includes('calon_santri')) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

export default function PendaftaranInternalPage() {
  const { canEditModule, pengurus, activeUnit } = useAuth();
  const canEdit = canEditModule('pendaftaran');

  const [records, setRecords] = useState<PsbPendaftaranRecord[]>([]);
  const [quotaUsed, setQuotaUsed] = useState(0);
  const [sisaKuotaPromoDb, setSisaKuotaPromoDb] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const [todayIso, setTodayIso] = useState('');
  const [dynamicPsbInfo, setDynamicPsbInfo] = useState<{
    tahunPsb: number;
    tahunAjaranPsb: string;
  }>({ tahunPsb: 0, tahunAjaranPsb: '' });
  const [petugasNama, setPetugasNama] = useState('Pengurus PSB / Bendahara');

  const [skema, setSkema] = useState<SkemaPendaftaranConfig>(DEFAULT_SKEMA_PENDAFTARAN);
  const [psbPaketList, setPsbPaketList] = useState<PsbPaketCustom[]>([]);
  const [daftarKamar, setDaftarKamar] = useState<string[]>(DEFAULT_KAMAR_MASTER);
  const [pengaturan, setPengaturan] = useState({
    nama_pesantren: DEFAULT_PENGATURAN_FORM.nama_pesantren,
    alamat_lengkap: DEFAULT_PENGATURAN_FORM.alamat_lengkap,
    no_telepon: DEFAULT_PENGATURAN_FORM.no_telepon,
    email: '',
    logo_url: '',
    logo_watermark_url: '',
    stempel_url: '',
    nama_bendahara: DEFAULT_PENGATURAN_FORM.nama_bendahara,
    ttd_bendahara_url: '',
  });

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'semua' | PsbStatus>('semua');
  const [filterPaket, setFilterPaket] = useState<'semua' | 'reguler' | 'vip'>('semua');

  // Toast
  const [showAlurInfo, setShowAlurInfo] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
  }, []);

  // Detail & Workflow Modal (2 Tahap)
  const [selected, setSelected] = useState<PsbPendaftaranRecord | null>(null);
  const [editKeringanan, setEditKeringanan] = useState<number>(0);
  const [editCatatanKeringanan, setEditCatatanKeringanan] = useState('');
  const [editCatatanPengurus, setEditCatatanPengurus] = useState('');
  const [dpVerifNominal, setDpVerifNominal] = useState<number>(MIN_PSB_DP);
  const [dpVerifMetode, setDpVerifMetode] = useState<'transfer' | 'tunai'>('transfer');
  const [selectedKamar, setSelectedKamar] = useState<string>('Menunggu Penempatan');
  const [tglMasukAktual, setTglMasukAktual] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkActivating, setBulkActivating] = useState(false);

  // Input Pendaftar Offline Modal
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [offlineSaving, setOfflineSaving] = useState(false);
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [offNamaLengkap, setOffNamaLengkap] = useState('');
  const [offJk, setOffJk] = useState<'L' | 'P'>('L');
  const [offJenjang, setOffJenjang] = useState<string>(PSB_JENJANG_OPTIONS[0]);
  const [offTempatLahir, setOffTempatLahir] = useState('');
  const [offTglLahir, setOffTglLahir] = useState('');
  const [offNamaWali, setOffNamaWali] = useState('');
  const [offNoWaWali, setOffNoWaWali] = useState('');
  const [offAlamatJalan, setOffAlamatJalan] = useState('');
  const [offDesa, setOffDesa] = useState('');
  const [offKecamatan, setOffKecamatan] = useState('');
  const [offKabupaten, setOffKabupaten] = useState('');
  const [offPaket, setOffPaket] = useState<string>('reguler');
  const [offDpNominal, setOffDpNominal] = useState<number>(MIN_PSB_DP);
  const [offKeringanan, setOffKeringanan] = useState<number>(0);
  const [offCatatanKeringanan, setOffCatatanKeringanan] = useState('');
  const [offCatatanPengurus, setOffCatatanPengurus] = useState('');
  const [offLangsungVerifikasi, setOffLangsungVerifikasi] = useState(true);

  // Nota Kuitansi DP PSB Modal (21x10 cm -> Unduh Gambar PNG)
  const [kuitansiPreview, setKuitansiPreview] = useState<{
    record: PsbPendaftaranRecord;
    nomor: string;
    nominal: number;
    metode: string;
    tanggal: string;
  } | null>(null);
  const [downloadingNotaPng, setDownloadingNotaPng] = useState(false);

  // Alur Cicilan / Pelunasan PSB per unit
  const [cicilanByPsbId, setCicilanByPsbId] = useState<Record<string, PsbCicilanRecord[]>>({});
  const [cicilanActionId, setCicilanActionId] = useState<string | null>(null);
  const [cicilanRejectNotes, setCicilanRejectNotes] = useState<Record<string, string>>({});
  const [downloadingCicilanId, setDownloadingCicilanId] = useState<string | null>(null);
  const [previewCicilanImg, setPreviewCicilanImg] = useState<string | null>(null);

  const fetchPsbKuotaTerpakai = useCallback(
    async (fallbackRecords: PsbPendaftaranRecord[]): Promise<number> => {
      if (!activeUnit) return 0;
      try {
        const { data: rows, error: rowsErr } = await supabase
          .from('psb_pendaftaran')
          .select('id, status')
          .eq('kode_unit', activeUnit);
        if (!rowsErr && Array.isArray(rows)) {
          return rows.filter((r) => {
            const st = String((r as { status?: string }).status || '').toLowerCase();
            return st !== 'dibatalkan' && st !== 'batal' && st !== 'ditolak';
          }).length;
        }
      } catch {
        // fallback ke records lokal unit aktif jika tabel belum tersedia
      }

      return fallbackRecords.filter((r) => {
        const st = String(r.status || '').toLowerCase();
        return st !== 'dibatalkan' && st !== 'batal' && st !== 'ditolak';
      }).length;
    },
    [activeUnit]
  );

  const loadAll = useCallback(async () => {
    if (!activeUnit) {
      setRecords([]);
      setPsbPaketList([]);
      setQuotaUsed(0);
      setSisaKuotaPromoDb(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    clearPsbLocalCache();
    const [psbRes, setRes, authRes, livePsbIdsRes, cicilanRes] = await Promise.all([
      fetchPsbRecords(activeUnit),
      supabase.from('pengaturan_aplikasi').select('*').eq('kode_unit', activeUnit).maybeSingle(),
      supabase.auth.getUser(),
      supabase.from('psb_pendaftaran').select('id').eq('kode_unit', activeUnit),
      fetchPsbCicilanForUnit(activeUnit),
    ]);

    let finalRecords = psbRes.records;
    let finalTableMissing = psbRes.tableMissing;
    if (!livePsbIdsRes.error && Array.isArray(livePsbIdsRes.data)) {
      const liveIds = new Set(livePsbIdsRes.data.map((r: { id: string | number }) => String(r.id)));
      finalRecords = psbRes.records.filter((r) => liveIds.has(String(r.id)));
      finalTableMissing = false;
    }

    const usedCount = await fetchPsbKuotaTerpakai(finalRecords);

    clearPsbLocalCache();
    setRecords(finalRecords);
    setCicilanByPsbId(groupCicilanByPsbId(cicilanRes.records));
    setQuotaUsed(usedCount);
    setTableMissing(finalTableMissing);

    const row = (setRes.data || {}) as Record<string, unknown>;
    if (typeof row.sisa_kuota_promo === 'number' && Number.isFinite(row.sisa_kuota_promo)) {
      setSisaKuotaPromoDb(Math.max(0, row.sisa_kuota_promo));
    } else if (typeof row.sisa_kuota_promo === 'string' && row.sisa_kuota_promo.trim() !== '' && Number.isFinite(Number(row.sisa_kuota_promo))) {
      setSisaKuotaPromoDb(Math.max(0, Number(row.sisa_kuota_promo)));
    } else {
      setSisaKuotaPromoDb(null);
    }
    const mergedAturan = mergeAturanOperasional(row.aturan_operasional);
    setSkema(mergedAturan.pendaftaran);
    const hasDbPaketCol = Object.prototype.hasOwnProperty.call(row, 'psb_paket_list');
    const resolvedPakets = hasDbPaketCol
      ? normalizePsbPaketListShared(row.psb_paket_list)
      : readUnitPsbPaketLocal(activeUnit);
    setPsbPaketList(resolvedPakets);
    setDaftarKamar(mergedAturan.daftar_kamar.filter((k) => k !== 'NDALEM'));
    setPengaturan({
      nama_pesantren: String(row.nama_pesantren || DEFAULT_PENGATURAN_FORM.nama_pesantren),
      alamat_lengkap: String(row.alamat_lengkap || DEFAULT_PENGATURAN_FORM.alamat_lengkap),
      no_telepon: String(row.no_telepon || DEFAULT_PENGATURAN_FORM.no_telepon),
      email: String(row.email || ''),
      logo_url: String(row.logo_url || ''),
      logo_watermark_url: String(row.logo_watermark_url || ''),
      stempel_url: String(row.stempel_url || ''),
      nama_bendahara: String(row.nama_bendahara || DEFAULT_PENGATURAN_FORM.nama_bendahara),
      ttd_bendahara_url: String(row.ttd_bendahara_url || ''),
    });

    if (pengurus?.nama_lengkap) {
      setPetugasNama(pengurus.nama_lengkap);
    } else if (authRes.data?.user) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('nama_divisi, username')
        .eq('id', authRes.data.user.id)
        .maybeSingle();
      if (prof) {
        setPetugasNama(String(prof.nama_divisi || prof.username || 'Pengurus PSB'));
      }
    }

    setLoading(false);
  }, [activeUnit, pengurus, fetchPsbKuotaTerpakai]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const iso = getDynamicTodayIsoWib();
      const psbInfo = getDynamicTahunPsbInfo();
      setTodayIso(iso);
      setTglMasukAktual(iso);
      setDynamicPsbInfo(psbInfo);
      void loadAll();
    }, 0);
    const unsub = subscribePengaturanUpdated(() => {
      void loadAll();
    });
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, [loadAll]);

  const maxKuota = useMemo(() => {
    const raw = Number(skema.kuota_gratis_uang_pangkal);
    return Number.isFinite(raw) && raw > 0 ? raw : 100;
  }, [skema.kuota_gratis_uang_pangkal]);

  const skemaEfektif = useMemo(
    () => ({ ...skema, kuota_gratis_uang_pangkal: maxKuota }),
    [skema, maxKuota]
  );

  const activePaketOptions = useMemo(
    () => psbPaketList.filter((p) => p.aktif),
    [psbPaketList]
  );

  const activeUnitSlug = activeUnit ? toUnitUrlSlug(activeUnit) : '';
  const sisaKuota =
    sisaKuotaPromoDb !== null
      ? Math.max(0, sisaKuotaPromoDb)
      : Math.max(0, maxKuota - quotaUsed);
  const isPromoAktif = sisaKuota > 0 && skema.promo_aktif !== false;

  const openDetailModal = (rec: PsbPendaftaranRecord) => {
    setSelected(rec);
    setEditKeringanan(Number(rec.nominal_keringanan || 0));
    setEditCatatanKeringanan(rec.catatan_keringanan || '');
    setEditCatatanPengurus(rec.catatan_pengurus || '');
    setDpVerifNominal(Number(rec.dp_nominal || MIN_PSB_DP));
    setDpVerifMetode(rec.metode_dp === 'tunai' ? 'tunai' : 'transfer');

    const defaultRoom = rec.kamar_rencana || 'Menunggu Penempatan';
    setSelectedKamar(defaultRoom);
    const defaultTahunPsb = Number(
      rec.tahun_psb || skema.tahun_psb || dynamicPsbInfo.tahunPsb || getDynamicTahunPsbInfo().tahunPsb
    );
    setTglMasukAktual(`${defaultTahunPsb}-07-01`);
  };

  const openOfflineModal = () => {
    setOfflineError(null);
    setOffNamaLengkap('');
    setOffJk('L');
    setOffJenjang(PSB_JENJANG_OPTIONS[0]);
    setOffTempatLahir('');
    setOffTglLahir('');
    setOffNamaWali('');
    setOffNoWaWali('');
    setOffAlamatJalan('');
    setOffDesa('');
    setOffKecamatan('');
    setOffKabupaten('');
    setOffPaket(activePaketOptions[0]?.id || 'reguler');
    setOffDpNominal(MIN_PSB_DP);
    setOffKeringanan(0);
    setOffCatatanKeringanan('');
    setOffCatatanPengurus('');
    setOffLangsungVerifikasi(true);
    setOfflineModalOpen(true);
  };

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (filterStatus !== 'semua' && r.status !== filterStatus) return false;
      if (filterPaket !== 'semua' && normalizePaketKey(r.paket) !== filterPaket) return false;
      if (!q) return true;
      return (
        r.nama_lengkap.toLowerCase().includes(q) ||
        r.no_registrasi.toLowerCase().includes(q) ||
        r.no_wa_wali.toLowerCase().includes(q) ||
        r.nama_wali.toLowerCase().includes(q) ||
        (r.desa || '').toLowerCase().includes(q)
      );
    });
  }, [records, filterStatus, filterPaket, searchQuery]);

  const eligibleBulkRecords = useMemo(
    () =>
      filteredRecords.filter(
        (r) => r.status === 'dp_terverifikasi' || r.status === 'lunas_menunggu_kedatangan'
      ),
    [filteredRecords]
  );

  const selectedEligibleRecords = useMemo(
    () =>
      records.filter(
        (r) =>
          selectedIds.includes(r.id) &&
          (r.status === 'dp_terverifikasi' || r.status === 'lunas_menunggu_kedatangan')
      ),
    [records, selectedIds]
  );

  const counts = useMemo(
    () => ({
      total: records.length,
      menunggu: records.filter((r) => r.status === 'menunggu_verifikasi').length,
      terverifikasi: records.filter(
        (r) => r.status === 'dp_terverifikasi' || r.status === 'lunas_menunggu_kedatangan'
      ).length,
      aktif: records.filter((r) => r.status === 'diterima_aktif').length,
    }),
    [records]
  );

  const copyPublicUrl = (path: string, label: string) => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://siap.annur1.web.id';
    navigator.clipboard?.writeText(`${origin}${path}`);
    showToast('success', `Tautan ${label} berhasil disalin!`);
  };

  const buildWaNotaDpUrl = (rec: PsbPendaftaranRecord) => {
    const dpMasuk = Number(rec.dp_terbayar || rec.dp_nominal || 0);
    const cicilanMasuk = Number(rec.pelunasan_terbayar || 0);
    const totalBiaya = Number(rec.total_biaya_akhir || 0);
    const sisaKekurangan = Math.max(0, totalBiaya - dpMasuk - cicilanMasuk);
    const noKuitansi =
      rec.no_kuitansi_dp ||
      `KWT-PSBDP-${todayIso.replace(/-/g, '').slice(2)}-${rec.no_registrasi.slice(-3)}`;
    const jalur = rec.metode_dp === 'tunai' ? 'Tunai (Daftar Offline)' : 'Transfer (Daftar Online)';
    const msg =
      `*NOTA KUITANSI DP PENDAFTARAN PSB*\n` +
      `${pengaturan.nama_pesantren}\n` +
      `--------------------------------\n` +
      `No. Kuitansi : ${noKuitansi}\n` +
      `No. Registrasi : ${rec.no_registrasi}\n` +
      `Calon Santri : ${toTitleCase(rec.nama_lengkap)}\n` +
      `Wali Santri : ${toTitleCase(rec.nama_wali)}\n` +
      `Paket : ${String(rec.paket || '').toUpperCase()}\n` +
      `Jalur Bayar : ${jalur}\n` +
      `DP Diterima : ${formatRupiah(dpMasuk)}\n` +
      `Total Biaya : ${formatRupiah(totalBiaya)}\n` +
      `Sisa Kekurangan : ${
        sisaKekurangan > 0
          ? `${formatRupiah(sisaKekurangan)} (dapat dicicil atau dilunasi melalui Kantor Bendahara Pondok / transfer rekening resmi pesantren)`
          : 'LUNAS'
      }\n` +
      `--------------------------------\n` +
      `Terima kasih. Mohon simpan pesan ini sebagai bukti pembayaran DP yang sah.`;
    return `https://wa.me/${toWaMeDigits(rec.no_wa_wali)}?text=${encodeURIComponent(msg)}`;
  };

  const handleDownloadNotaDpPng = async (preview: {
    record: PsbPendaftaranRecord;
    nomor: string;
    nominal: number;
    metode: string;
    tanggal: string;
  }) => {
    setDownloadingNotaPng(true);
    try {
      const width = 1680; // 210mm * 8px/mm
      const height = 800; // 100mm * 8px/mm
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tidak mendukung pembuatan gambar');

      // Background putih bersih
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      // Bingkai luar 21 x 10 cm
      ctx.strokeStyle = '#065f46';
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, width - 40, height - 40);

      const loadImg = (url?: string): Promise<HTMLImageElement | null> =>
        new Promise((resolve) => {
          if (!url) return resolve(null);
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = url;
        });

      const [logoKopImg, watermarkImg, stempelImg, ttdBendaharaImg] = await Promise.all([
        loadImg(pengaturan.logo_url),
        loadImg(pengaturan.logo_watermark_url || pengaturan.logo_url),
        loadImg(pengaturan.stempel_url),
        loadImg(pengaturan.ttd_bendahara_url),
      ]);

      // Watermark logo di tengah
      if (watermarkImg) {
        ctx.save();
        ctx.globalAlpha = 0.08;
        ctx.globalCompositeOperation = 'multiply';
        const wmSize = 420;
        const aspect = watermarkImg.width / Math.max(1, watermarkImg.height);
        const wmW = aspect >= 1 ? wmSize : wmSize * aspect;
        const wmH = aspect >= 1 ? wmSize / aspect : wmSize;
        ctx.drawImage(watermarkImg, (width - wmW) / 2, (height - wmH) / 2 + 20, wmW, wmH);
        ctx.restore();
      }

      // Header Kop Kiri
      let textStartX = 48;
      if (logoKopImg) {
        ctx.drawImage(logoKopImg, 44, 34, 88, 88);
        textStartX = 148;
      }

      ctx.fillStyle = '#064e3b';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(pengaturan.nama_pesantren.toUpperCase(), textStartX, 68);

      ctx.fillStyle = '#475569';
      ctx.font = '18px sans-serif';
      ctx.fillText(pengaturan.alamat_lengkap, textStartX, 96);
      ctx.fillText(
        `Telp/WA: ${pengaturan.no_telepon}${pengaturan.email ? `  |  Email: ${pengaturan.email}` : ''}`,
        textStartX,
        120
      );

      // Badge Kanan Atas
      ctx.fillStyle = '#065f46';
      ctx.fillRect(width - 450, 36, 406, 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 21px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NOTA KUITANSI DP PSB', width - 247, 65);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(preview.nomor, width - 247, 105);
      ctx.fillStyle = '#475569';
      ctx.font = '16px sans-serif';
      ctx.fillText(`Tanggal: ${preview.tanggal}`, width - 247, 127);
      ctx.textAlign = 'left';

      // Garis Kop
      ctx.strokeStyle = '#065f46';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(40, 142);
      ctx.lineTo(width - 40, 142);
      ctx.stroke();

      const rec = preview.record;
      const totalBiaya = Number(rec.total_biaya_akhir || 0);
      const dpBayar = Number(preview.nominal || 0);
      const cicilanMasuk = Number(rec.pelunasan_terbayar || 0);
      const sisaTagihan = Math.max(0, totalBiaya - dpBayar - cicilanMasuk);
      const jalurLabel =
        preview.metode === 'tunai'
          ? 'DP Pendaftaran Offline (Tunai)'
          : 'DP Pendaftaran Online (Transfer)';

      // Kotak Data Calon Santri & Pembayaran
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.fillRect(44, 166, width - 88, 224);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(44, 166, width - 88, 224);

      const drawPair = (label: string, val: string, xLabel: number, xVal: number, y: number, boldVal = true) => {
        ctx.fillStyle = '#475569';
        ctx.font = '19px sans-serif';
        ctx.fillText(label, xLabel, y);
        ctx.fillStyle = '#0f172a';
        ctx.font = boldVal ? 'bold 20px sans-serif' : '20px sans-serif';
        ctx.fillText(val, xVal, y);
      };

      drawPair('No. Registrasi :', rec.no_registrasi, 72, 260, 214);
      drawPair('Calon Santri :', toTitleCase(rec.nama_lengkap), 72, 260, 262);
      drawPair('Nama Wali :', `${toTitleCase(rec.nama_wali)} (${rec.no_wa_wali})`, 72, 260, 310, false);
      drawPair(
        'Asal Daerah :',
        [rec.desa, rec.kecamatan, rec.kabupaten].filter(Boolean).join(', ') || '-',
        72,
        260,
        358,
        false
      );

      drawPair('Paket Program :', `${String(rec.paket || '').toUpperCase()}${rec.dapat_promo_pangkal ? ' (Free Uang Pangkal)' : ''}`, 880, 1080, 214);
      drawPair('Jalur Pembayaran :', jalurLabel, 880, 1080, 262);
      drawPair('Total Biaya Paket :', formatRupiah(totalBiaya), 880, 1080, 310);

      ctx.fillStyle = '#475569';
      ctx.font = '19px sans-serif';
      ctx.fillText('Sisa Kekurangan :', 880, 358);
      ctx.fillStyle = sisaTagihan > 0 ? '#92400e' : '#047857';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText(sisaTagihan > 0 ? formatRupiah(sisaTagihan) : 'LUNAS', 1080, 358);

      // Kotak Nominal DP Diterima
      ctx.fillStyle = '#ecfdf5';
      ctx.fillRect(44, 422, 980, 118);
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(44, 422, 980, 118);

      ctx.fillStyle = '#047857';
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText('NOMINAL DP DITERIMA', 68, 460);

      ctx.fillStyle = '#064e3b';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText(formatRupiah(dpBayar), 68, 514);

      // Keterangan Sisa Kekurangan di bawah box nominal
      ctx.fillStyle = '#334155';
      ctx.font = '18px sans-serif';
      if (sisaTagihan > 0) {
        ctx.fillText(
          `Sisa kekurangan sebesar ${formatRupiah(sisaTagihan)}`,
          48,
          590
        );
        ctx.fillText(
          '(dapat dicicil atau dilunasi melalui Kantor Bendahara Pondok / transfer rekening resmi pesantren).',
          48,
          620
        );
      } else {
        ctx.fillText(
          'Status Pembayaran Pendaftaran: LUNAS. Simpan bukti ini sebagai tanda terima yang sah.',
          48,
          594
        );
      }

      ctx.fillStyle = '#64748b';
      ctx.font = 'italic 16px sans-serif';
      ctx.fillText(
        'Catatan: Harap simpan gambar nota kuitansi ini sebagai bukti pembayaran resmi pondok.',
        48,
        724
      );

      // Blok TTD & Stempel Kanan Bawah
      const signCenterX = width - 255;
      ctx.fillStyle = '#334155';
      ctx.font = '19px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Bululawang, ${preview.tanggal}`, signCenterX, 456);
      ctx.fillText('Bendahara / Penerima,', signCenterX, 484);

      if (stempelImg) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(stempelImg, signCenterX - 115, 505, 115, 115);
        ctx.restore();
      }
      if (ttdBendaharaImg) {
        ctx.drawImage(ttdBendaharaImg, signCenterX - 75, 515, 150, 88);
      }

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(pengaturan.nama_bendahara, signCenterX, 668);

      // Garis bawah nama bendahara
      const nameW = ctx.measureText(pengaturan.nama_bendahara).width;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(signCenterX - nameW / 2, 675);
      ctx.lineTo(signCenterX + nameW / 2, 675);
      ctx.stroke();
      ctx.textAlign = 'left';

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `Nota_DP_${preview.nomor}_${rec.nama_lengkap.replace(/\s+/g, '_')}.png`;
      link.href = dataUrl;
      link.click();

      showToast(
        'success',
        `Nota Kuitansi PNG (${preview.nomor}) berhasil diunduh & siap dikirim via WhatsApp.`
      );
    } catch (err: unknown) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat gambar PNG nota kuitansi.'
      );
    } finally {
      setDownloadingNotaPng(false);
    }
  };

  const buildWaNotaCicilanUrl = (rec: PsbPendaftaranRecord, cicilan: PsbCicilanRecord) => {
    const billing = computePsbSisaTagihan(rec);
    const noNota = cicilan.no_kuitansi || `KWT-PSBC-${cicilan.id.slice(0, 8).toUpperCase()}`;
    const msg =
      `*NOTA KUITANSI CICILAN / PELUNASAN PSB*\n` +
      `${pengaturan.nama_pesantren}\n` +
      `--------------------------------\n` +
      `No. Kuitansi : ${noNota}\n` +
      `No. Registrasi : ${rec.no_registrasi}\n` +
      `Calon Santri : ${toTitleCase(rec.nama_lengkap)}\n` +
      `Wali Santri : ${toTitleCase(rec.nama_wali)}\n` +
      `Nominal Cicilan : ${formatRupiah(cicilan.nominal)}\n` +
      `DP Terbayar : ${formatRupiah(billing.dpTerbayar)}\n` +
      `Total Cicilan Masuk : ${formatRupiah(billing.cicilanMasuk)}\n` +
      `Sisa Tagihan : ${billing.sisaTagihan > 0 ? formatRupiah(billing.sisaTagihan) : 'LUNAS'}\n` +
      `--------------------------------\n` +
      `Terima kasih. Mohon simpan pesan ini sebagai bukti pembayaran resmi pondok.`;
    return `https://wa.me/${toWaMeDigits(rec.no_wa_wali)}?text=${encodeURIComponent(msg)}`;
  };

  const handleVerifikasiCicilan = async (
    rec: PsbPendaftaranRecord,
    cicilan: PsbCicilanRecord,
    aksi: 'terverifikasi' | 'ditolak'
  ) => {
    setCicilanActionId(cicilan.id);
    const catatanAdmin = (cicilanRejectNotes[cicilan.id] || '').trim();
    const res = await verifikasiPsbCicilanViaRpc({
      cicilanId: cicilan.id,
      aksi,
      verifiedBy: petugasNama,
      catatanAdmin,
    });
    setCicilanActionId(null);

    if (res.error || !res.cicilan) {
      showToast('error', res.error || 'Gagal memproses verifikasi cicilan.');
      return;
    }

    if (aksi === 'terverifikasi') {
      await insertKeuanganTransaksiResilient(
        [
          {
            dompet: 'pendaftaran',
            tipe: 'masuk',
            kategori: `PSB Cicilan (${String(rec.paket || '').toUpperCase()})`,
            nominal: res.cicilan.nominal,
            keterangan: `Cicilan PSB ${rec.no_registrasi} - ${toTitleCase(rec.nama_lengkap)} (${toTitleCase(rec.nama_wali)})`,
            metode_pembayaran: 'transfer',
            tgl_transaksi: todayIso || getDynamicTodayIsoWib(),
            no_kuitansi: res.cicilan.no_kuitansi || undefined,
          },
        ],
        cicilan.bukti_url || undefined
      );
    }

    setCicilanByPsbId((prev) => ({
      ...prev,
      [rec.id]: (prev[rec.id] || []).map((item) =>
        item.id === res.cicilan!.id ? res.cicilan! : item
      ),
    }));

    if (res.pendaftaran) {
      setRecords((prev) =>
        prev.map((r) => (r.id === res.pendaftaran!.id ? res.pendaftaran! : r))
      );
      setSelected((prev) =>
        prev && prev.id === res.pendaftaran!.id ? res.pendaftaran! : prev
      );
    }

    setCicilanRejectNotes((prev) => {
      const next = { ...prev };
      delete next[cicilan.id];
      return next;
    });

    if (aksi === 'terverifikasi') {
      showToast(
        'success',
        res.sisaTagihan === 0
          ? `Cicilan ${res.cicilan.no_kuitansi || ''} terverifikasi. Tagihan pendaftaran sekarang LUNAS (menunggu peresmian santri aktif)!`
          : `Cicilan ${res.cicilan.no_kuitansi || ''} terverifikasi! Sisa tagihan: ${formatRupiah(res.sisaTagihan)}.`
      );
    } else {
      showToast('success', 'Pengajuan cicilan telah ditolak.');
    }
  };

  const handleDownloadCicilanNota = async (
    rec: PsbPendaftaranRecord,
    cicilan: PsbCicilanRecord
  ) => {
    setDownloadingCicilanId(cicilan.id);
    try {
      await downloadPsbCicilanNotaPng({
        cicilan,
        record: rec,
        pengaturan,
      });
      showToast(
        'success',
        `Nota Cicilan PNG (${cicilan.no_kuitansi || 'PSB'}) berhasil diunduh.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat gambar PNG nota cicilan.'
      );
    } finally {
      setDownloadingCicilanId(null);
    }
  };

  // INPUT PENDAFTAR OFFLINE (Tunai di Kantor, minimal DP Rp 300.000)
  const handleSubmitOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setOfflineError(null);

    if (!offNamaLengkap.trim()) {
      setOfflineError('Nama lengkap calon santri wajib diisi.');
      return;
    }
    if (!offNamaWali.trim()) {
      setOfflineError('Nama orang tua / wali wajib diisi.');
      return;
    }
    const cleanWa = normalizeWaNumber(offNoWaWali);
    if (cleanWa.length < 9) {
      setOfflineError('Nomor HP / WhatsApp wali harus valid (minimal 9 digit).');
      return;
    }
    if (!offDesa.trim() || !offKecamatan.trim() || !offKabupaten.trim()) {
      setOfflineError('Desa/Kelurahan, Kecamatan, dan Kabupaten/Kota wajib diisi.');
      return;
    }
    const nominalDp = Number(offDpNominal || 0);
    if (!Number.isFinite(nominalDp) || nominalDp < MIN_PSB_DP) {
      setOfflineError('Nominal DP minimal Rp 300.000');
      showToast('error', 'Nominal DP minimal Rp 300.000');
      return;
    }

    if (!activeUnit) {
      setOfflineError('Unit asrama aktif belum ditentukan.');
      return;
    }

    const matchedOffPaket = matchPsbPaketFromList(offPaket, psbPaketList);
    if (!matchedOffPaket) {
      setOfflineError('Paket pendaftaran unit ini belum tersedia di Pengaturan → Profil & Info PSB.');
      return;
    }
    const offCalc = calculateCustomPsbPaket(matchedOffPaket, isPromoAktif);
    if (!Number.isFinite(offCalc.totalEfektif) || offCalc.totalEfektif <= 0) {
      setOfflineError('Nominal paket pendaftaran harus lebih dari Rp 0. Periksa Pengaturan → Profil & Info PSB.');
      return;
    }

    setOfflineSaving(true);
    const nowIso = new Date().toISOString();
    const tahunPsbAktif = Number(
      skema.tahun_psb || dynamicPsbInfo.tahunPsb || getDynamicTahunPsbInfo().tahunPsb
    );
    clearPsbLocalCache();
    const regRes = await requestNextNoRegistrasi(activeUnit, tahunPsbAktif);
    if (!regRes.noRegistrasi) {
      setOfflineSaving(false);
      setOfflineError(regRes.error || 'Gagal menerbitkan nomor registrasi PSB.');
      showToast('error', regRes.error || 'Gagal menerbitkan nomor registrasi PSB.');
      return;
    }
    const noRegistrasi = regRes.noRegistrasi;
    const totalBiayaAwal = offCalc.totalEfektif;
    const keringanan = Math.min(totalBiayaAwal, Math.max(0, Number(offKeringanan || 0)));
    const totalBiayaAkhir = Math.max(0, totalBiayaAwal - keringanan);

    const isActuallyLunas =
      offLangsungVerifikasi && nominalDp >= totalBiayaAkhir && totalBiayaAkhir > 0;
    const noKuitansiDp = offLangsungVerifikasi
      ? `KWT-PSBDP-${todayIso.replace(/-/g, '').slice(2)}-${noRegistrasi.slice(-3)}`
      : '';

    const cleanNamaSantri = normalizeTitleCaseFinal(offNamaLengkap);
    const cleanNamaWali = normalizeTitleCaseFinal(offNamaWali);

    const newRecord: PsbPendaftaranRecord = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `psb-off-${Date.now()}`,
      kode_unit: activeUnit,
      no_registrasi: noRegistrasi,
      tahun_psb: tahunPsbAktif,
      status: offLangsungVerifikasi
        ? isActuallyLunas
          ? 'lunas_menunggu_kedatangan'
          : 'dp_terverifikasi'
        : 'menunggu_verifikasi',
      paket: matchedOffPaket.nama as PsbPaket,
      kamar_rencana: '',
      rencana_tgl_masuk: todayIso,
      nama_lengkap: cleanNamaSantri,
      jk: offJk,
      tempat_lahir: normalizeTitleCaseFinal(offTempatLahir),
      tgl_lahir: offTglLahir || '',
      jenjang_pendidikan: offJenjang,
      nama_ayah: cleanNamaWali,
      nama_ibu: '',
      nama_wali: cleanNamaWali,
      no_wa_wali: cleanWa,
      alamat_jalan: normalizeTitleCaseFinal(offAlamatJalan),
      desa: normalizeTitleCaseFinal(offDesa),
      kecamatan: normalizeTitleCaseFinal(offKecamatan),
      kabupaten: normalizeTitleCaseFinal(offKabupaten),
      provinsi: '',
      kode_pos: '',
      dapat_promo_pangkal: offCalc.hasPromoItem,
      total_biaya_awal: totalBiayaAwal,
      nominal_keringanan: keringanan,
      catatan_keringanan: offCatatanKeringanan.trim(),
      total_biaya_akhir: totalBiayaAkhir,
      dp_nominal: nominalDp,
      dp_terbayar: offLangsungVerifikasi ? nominalDp : 0,
      pelunasan_terbayar: 0,
      bukti_dp_url: '',
      metode_dp: 'tunai',
      tgl_verifikasi_dp: offLangsungVerifikasi ? nowIso : null,
      verifikator_dp: offLangsungVerifikasi ? petugasNama : '',
      tgl_lunas: isActuallyLunas ? nowIso : null,
      santri_id: null,
      nis_terbit: '',
      no_kuitansi_dp: noKuitansiDp,
      no_kuitansi_lunas: '',
      catatan_wali: 'Pendaftaran Offline di Kantor Pondok',
      catatan_pengurus: offCatatanPengurus.trim(),
      setuju_ketentuan: true,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (offLangsungVerifikasi && nominalDp > 0) {
      await insertKeuanganTransaksiResilient([
        {
          dompet: 'pendaftaran',
          tipe: 'masuk',
          kategori: `PSB Offline DP (${String(matchedOffPaket.nama || '').toUpperCase()})`,
          nominal: nominalDp,
          keterangan: `DP PSB Offline ${noRegistrasi} - ${newRecord.nama_lengkap} (${newRecord.nama_wali})`,
          metode_pembayaran: 'tunai',
          tgl_transaksi: todayIso,
          no_kuitansi: noKuitansiDp,
        },
      ]);
    }

    const { record } = await savePsbRecord(newRecord);
    clearPsbLocalCache();
    const nextRecords = [record, ...records];
    setRecords(nextRecords);
    setQuotaUsed(await fetchPsbKuotaTerpakai(nextRecords));
    setOfflineSaving(false);
    setOfflineModalOpen(false);
    openDetailModal(record);
    showToast(
      'success',
      offLangsungVerifikasi
        ? `Pendaftar Offline ${record.no_registrasi} tersimpan & DP Tunai masuk Dompet Pendaftaran!`
        : `Pendaftar Offline ${record.no_registrasi} masuk antrean verifikasi DP Tunai.`
    );
  };

  // TAHAP 1: Verifikasi DP, Kunci Kuota Promo, & Masuk Dompet Pendaftaran (Transfer Online / Tunai Offline)
  const handleVerifikasiDp = async () => {
    if (!canEdit || !selected) return;
    const nominalVerif = Number(dpVerifNominal || 0);
    if (!Number.isFinite(nominalVerif) || nominalVerif < MIN_PSB_DP) {
      showToast('error', 'Nominal DP minimal Rp 300.000');
      return;
    }

    const baseTotal = resolvePsbApplicantBaseTotal(selected, psbPaketList, isPromoAktif);
    if (!Number.isFinite(baseTotal) || baseTotal <= 0) {
      showToast(
        'error',
        'Total biaya paket pendaftar tidak ditemukan atau Rp 0. Periksa Pengaturan → Profil & Info PSB unit ini.'
      );
      return;
    }

    setSavingAction(true);

    const keringanan = Math.min(baseTotal, Math.max(0, Number(editKeringanan || 0)));
    const totalBiayaAkhir = Math.max(0, baseTotal - keringanan);

    const noKuitansiDp =
      selected.no_kuitansi_dp ||
      `KWT-PSBDP-${todayIso.replace(/-/g, '').slice(2)}-${selected.no_registrasi.slice(-3)}`;

    const jalurMetode: 'transfer' | 'tunai' =
      selected.metode_dp === 'tunai' ? 'tunai' : dpVerifMetode;
    const isActuallyLunas =
      nominalVerif >= totalBiayaAkhir && totalBiayaAkhir > 0;
    const nextStatus: PsbStatus = isActuallyLunas
      ? 'lunas_menunggu_kedatangan'
      : 'dp_terverifikasi';

    const updated: PsbPendaftaranRecord = {
      ...selected,
      kode_unit: selected.kode_unit || activeUnit,
      status: nextStatus,
      metode_dp: jalurMetode,
      dapat_promo_pangkal: Boolean(selected.dapat_promo_pangkal),
      total_biaya_awal: baseTotal,
      nominal_keringanan: keringanan,
      catatan_keringanan: editCatatanKeringanan.trim(),
      total_biaya_akhir: totalBiayaAkhir,
      dp_terbayar: nominalVerif,
      tgl_verifikasi_dp: new Date().toISOString(),
      verifikator_dp: petugasNama,
      tgl_lunas: isActuallyLunas ? new Date().toISOString() : null,
      no_kuitansi_dp: noKuitansiDp,
      catatan_pengurus: editCatatanPengurus.trim(),
      updated_at: new Date().toISOString(),
    };

    // Catat ke Dompet Pendaftaran (Transfer untuk daftar online, Tunai untuk daftar offline)
    await insertKeuanganTransaksiResilient(
      [
        {
          dompet: 'pendaftaran',
          tipe: 'masuk',
          kategori:
            jalurMetode === 'tunai'
              ? `PSB Offline DP (${String(selected.paket || '').toUpperCase()})`
              : `PSB Online DP (${String(selected.paket || '').toUpperCase()})`,
          nominal: nominalVerif,
          keterangan: `DP PSB ${selected.no_registrasi} - ${toTitleCase(selected.nama_lengkap)} (${toTitleCase(selected.nama_wali)})`,
          metode_pembayaran: jalurMetode,
          tgl_transaksi: todayIso,
          no_kuitansi: noKuitansiDp,
        },
      ],
      selected.bukti_dp_url || undefined
    );

    const { record } = await savePsbRecord(updated);
    clearPsbLocalCache();
    const nextRecords = records.map((r) => (r.id === record.id ? record : r));
    setRecords(nextRecords);
    setQuotaUsed(await fetchPsbKuotaTerpakai(nextRecords));
    setSelected(record);
    setSavingAction(false);
    showToast(
      'success',
      jalurMetode === 'transfer'
        ? `DP ${record.no_registrasi} terverifikasi & masuk Dompet Pendaftaran (Transfer)!`
        : `DP ${record.no_registrasi} terverifikasi & masuk Dompet Pendaftaran (Tunai)!`
    );
  };

  // Penyesuaian Keringanan Sebelum Diresmikan Jadi Santri Aktif
  const handleSimpanKeringanan = async () => {
    if (!canEdit || !selected) return;
    const baseTotal = resolvePsbApplicantBaseTotal(selected, psbPaketList, isPromoAktif);
    if (!Number.isFinite(baseTotal) || baseTotal <= 0) {
      showToast('error', 'Total biaya paket pendaftar tidak valid.');
      return;
    }

    setSavingAction(true);
    const keringanan = Math.min(baseTotal, Math.max(0, Number(editKeringanan || 0)));
    const totalBiayaAkhir = Math.max(0, baseTotal - keringanan);

    const totalPaid = Number(selected.dp_terbayar || 0) + Number(selected.pelunasan_terbayar || 0);
    const isActuallyLunas = totalPaid >= totalBiayaAkhir && totalBiayaAkhir > 0;

    const updated: PsbPendaftaranRecord = {
      ...selected,
      kode_unit: selected.kode_unit || activeUnit,
      total_biaya_awal: baseTotal,
      nominal_keringanan: keringanan,
      catatan_keringanan: editCatatanKeringanan.trim(),
      total_biaya_akhir: totalBiayaAkhir,
      catatan_pengurus: editCatatanPengurus.trim(),
      status:
        isActuallyLunas && selected.status === 'dp_terverifikasi'
          ? 'lunas_menunggu_kedatangan'
          : !isActuallyLunas && selected.status === 'lunas_menunggu_kedatangan'
          ? 'dp_terverifikasi'
          : selected.status,
      updated_at: new Date().toISOString(),
    };

    const { record } = await savePsbRecord(updated);
    clearPsbLocalCache();
    setRecords((prev) => prev.map((r) => (r.id === record.id ? record : r)));
    setSelected(record);
    setSavingAction(false);
    showToast('success', 'Nominal keringanan & catatan pengurus diperbarui.');
  };

  // TAHAP 2: Aktivasi tunggal & massal ke tabel santri (menyimpan total_biaya_pendaftaran, dp_terbayar & sisa_tagihan asli)
  const activateSinglePsbRecord = async (params: {
    rec: PsbPendaftaranRecord;
    kamar: string;
    tglMasuk: string;
    workingSantri: Array<{ id: string; nis?: string | null }>;
  }): Promise<{ ok: boolean; errorMsg?: string; updatedRecord?: PsbPendaftaranRecord; newSantriEntry?: { id: string; nis: string } }> => {
    const { rec, kamar, tglMasuk } = params;
    const targetUnit = normalizeUnitKode(rec.kode_unit || activeUnit);
    if (!targetUnit) {
      return {
        ok: false,
        errorMsg: 'Kode unit asrama tidak valid untuk aktivasi santri.',
      };
    }

    const baseTotal = resolvePsbApplicantBaseTotal(rec, psbPaketList, isPromoAktif);
    const totalBiayaPendaftaran =
      Number(rec.total_biaya_akhir) > 0
        ? Number(rec.total_biaya_akhir)
        : Math.max(0, baseTotal - Math.max(0, Number(rec.nominal_keringanan || 0)));
    if (!Number.isFinite(totalBiayaPendaftaran) || totalBiayaPendaftaran <= 0) {
      return {
        ok: false,
        errorMsg: 'Nominal biaya pendaftaran calon santri tidak valid (Rp 0).',
      };
    }

    const nisRes = await requestNextGlobalNis(tglMasuk);
    if (!nisRes.nis) {
      return {
        ok: false,
        errorMsg: nisRes.error || 'Gagal menerbitkan NIS global dari counter database.',
      };
    }
    const assignedNis = nisRes.nis;
    const roomTier = classifyKamarSppTier(kamar);
    const tipeSpp: 'reguler' | 'vip' | 'ndalem' =
      roomTier === 'ndalem'
        ? 'ndalem'
        : isVipPaket(rec.paket) || roomTier === 'vip'
        ? 'vip'
        : 'reguler';
    const isVipRoom = tipeSpp === 'vip';
    const tarifSyahriyah =
      tipeSpp === 'ndalem'
        ? SANTRI_NDALEM_TARIF_DEFAULT
        : tipeSpp === 'vip'
        ? Number(skema.syahriyah_vip || 0)
        : Number(skema.syahriyah_reguler || 0);

    const dpTerbayar = Math.max(0, Number(rec.dp_terbayar || 0));
    const pelunasanTerbayar = Math.max(0, Number(rec.pelunasan_terbayar || 0));
    const sisaTagihan = Math.max(0, totalBiayaPendaftaran - dpTerbayar - pelunasanTerbayar);

    const santriPayload: Record<string, unknown> = {
      nis: assignedNis,
      tgl_masuk: tglMasuk,
      nama_lengkap: normalizeTitleCaseFinal(rec.nama_lengkap),
      nik: rec.nik || null,
      kamar,
      tarif_syahriyah: tarifSyahriyah,
      tipe_spp: tipeSpp,
      paket_pendaftaran: isVipRoom ? 'vip' : 'reguler',
      nominal_pendaftaran: totalBiayaPendaftaran,
      total_biaya_pendaftaran: totalBiayaPendaftaran,
      dp_terbayar: dpTerbayar,
      sisa_tagihan: sisaTagihan,
      catatan_keringanan: rec.catatan_keringanan || '',
      status: 'aktif',
      jk: rec.jk,
      tempat_lahir: normalizeTitleCaseFinal(rec.tempat_lahir) || null,
      tgl_lahir: rec.tgl_lahir || null,
      nama_ayah: normalizeTitleCaseFinal(rec.nama_ayah || rec.nama_wali),
      nama_ibu: normalizeTitleCaseFinal(rec.nama_ibu) || null,
      no_wa_ayah: rec.no_wa_wali,
      nama_wali: normalizeTitleCaseFinal(rec.nama_wali),
      no_wa_wali: rec.no_wa_wali,
      alamat_jalan: normalizeTitleCaseFinal(rec.alamat_jalan) || null,
      desa: normalizeTitleCaseFinal(rec.desa) || null,
      kecamatan: normalizeTitleCaseFinal(rec.kecamatan) || null,
      kabupaten: normalizeTitleCaseFinal(rec.kabupaten) || null,
      provinsi: normalizeTitleCaseFinal(rec.provinsi) || null,
      kode_pos: rec.kode_pos || null,
      unit_asrama: getUnitDisplayName(targetUnit),
      kode_unit_asrama: targetUnit,
    };

    let { data: newSantri, error: santriErr } = await supabase
      .from('santri')
      .insert([santriPayload])
      .select()
      .single();

    if (santriErr && /column|schema cache/i.test(santriErr.message || '')) {
      const msg = santriErr.message || '';
      const fallbackPayload = { ...santriPayload };
      if (msg.includes('tipe_spp')) delete fallbackPayload.tipe_spp;
      if (msg.includes('sisa_tagihan')) delete fallbackPayload.sisa_tagihan;
      if (msg.includes('total_biaya_pendaftaran')) delete fallbackPayload.total_biaya_pendaftaran;
      if (msg.includes('dp_terbayar')) delete fallbackPayload.dp_terbayar;
      if (msg.includes('nominal_pendaftaran')) delete fallbackPayload.nominal_pendaftaran;
      if (msg.includes('nik')) delete fallbackPayload.nik;
      const retry = await supabase.from('santri').insert([fallbackPayload]).select().single();
      newSantri = retry.data;
      santriErr = retry.error;
    }

    if (santriErr || !newSantri) {
      return { ok: false, errorMsg: santriErr?.message || 'Error DB saat menerbitkan santri.' };
    }

    const santriId = String((newSantri as { id: string }).id);
    const kuitansiRef = rec.no_kuitansi_dp || `KWT-PSB-${assignedNis}`;

    if (rec.no_kuitansi_dp) {
      await supabase
        .from('keuangan_transaksi')
        .update({ santri_id: santriId })
        .eq('no_kuitansi', rec.no_kuitansi_dp);
    }

    // Jangan dianggap otomatis lunas jika DP < total biaya; catat Syahriyah Bulan 1 hanya bila sudah lunas penuh
    const totalPaid = dpTerbayar + pelunasanTerbayar;
    const isActuallyLunas = totalPaid >= totalBiayaPendaftaran && totalBiayaPendaftaran > 0;

    if (isActuallyLunas && tarifSyahriyah > 0) {
      const periodeBulan = tglMasuk.slice(0, 7);
      await supabase.from('pembayaran_santri_detail').insert([
        {
          santri_id: santriId,
          tahun_ajaran: getTahunAjaranForDate(tglMasuk),
          item_kode: 'syahriyah',
          periode_bulan: periodeBulan,
          label_item: `Syahriyah Bulan Pertama (${periodeBulan})`,
          dompet: 'operasional',
          nominal: tarifSyahriyah,
          is_migrasi: false,
          no_kuitansi: kuitansiRef,
          metode_pembayaran: rec.metode_dp === 'tunai' ? 'tunai' : 'transfer',
          tgl_bayar: todayIso,
          petugas_nama: petugasNama,
        },
      ]);
    }

    const updated: PsbPendaftaranRecord = {
      ...rec,
      kode_unit: targetUnit,
      status: 'diterima_aktif',
      kamar_rencana: kamar,
      rencana_tgl_masuk: tglMasuk,
      total_biaya_awal: baseTotal,
      total_biaya_akhir: totalBiayaPendaftaran,
      santri_id: santriId,
      nis_terbit: assignedNis,
      updated_at: new Date().toISOString(),
    };

    const { record } = await savePsbRecord(updated);
    clearPsbLocalCache();
    return {
      ok: true,
      updatedRecord: record,
      newSantriEntry: { id: santriId, nis: assignedNis },
    };
  };

  // TAHAP 3: Aktifkan Jadi Santri (Setelah DP Verified — tidak harus lunas dulu)
  const handleResmikanSantri = async () => {
    if (!canEdit || !selected || !activeUnit) return;
    const roomFinal = selectedKamar.trim() || 'Menunggu Penempatan';
    const defaultTahunPsb = Number(
      selected.tahun_psb || skema.tahun_psb || dynamicPsbInfo.tahunPsb || getDynamicTahunPsbInfo().tahunPsb
    );
    const tglMasuk = tglMasukAktual || `${defaultTahunPsb}-07-01`;

    setSavingAction(true);
    const { data: existingSantriRows } = await supabase
      .from('santri')
      .select('id, nis')
      .eq('kode_unit_asrama', activeUnit);
    const workingSantri = Array.isArray(existingSantriRows)
      ? (existingSantriRows as Array<{ id: string; nis?: string | null }>)
      : [];

    const res = await activateSinglePsbRecord({
      rec: selected,
      kamar: roomFinal,
      tglMasuk,
      workingSantri,
    });
    setSavingAction(false);

    if (!res.ok || !res.updatedRecord || !res.newSantriEntry) {
      showToast('error', 'Gagal menerbitkan data santri: ' + (res.errorMsg || 'Error DB'));
      return;
    }

    const record = res.updatedRecord;
    setRecords((prev) => prev.map((r) => (r.id === record.id ? record : r)));
    setSelectedIds((prev) => prev.filter((id) => id !== record.id));
    setSelected(record);
    showToast(
      'success',
      `${toTitleCase(record.nama_lengkap)} resmi menjadi Santri Aktif (NIS ${record.nis_terbit} · Kamar: ${roomFinal})!`
    );
  };

  // Centang Massal -> Aktifkan Massal (Menunggu Penempatan + NIS dinamis berurutan)
  const handleBulkAktifkanMassal = async () => {
    if (!canEdit || !activeUnit || selectedEligibleRecords.length === 0) return;
    setBulkActivating(true);
    const { data: existingSantriRows } = await supabase
      .from('santri')
      .select('id, nis')
      .eq('kode_unit_asrama', activeUnit);
    const workingSantri: Array<{ id: string; nis?: string | null }> = Array.isArray(existingSantriRows)
      ? [...(existingSantriRows as Array<{ id: string; nis?: string | null }>)]
      : [];
    const updatedMap = new Map<string, PsbPendaftaranRecord>();
    let successCount = 0;
    let firstError = '';

    for (const rec of selectedEligibleRecords) {
      const tahunPsb = Number(
        rec.tahun_psb || skema.tahun_psb || dynamicPsbInfo.tahunPsb || getDynamicTahunPsbInfo().tahunPsb
      );
      const tglMasuk = `${tahunPsb}-07-01`;
      const res = await activateSinglePsbRecord({
        rec,
        kamar: rec.kamar_rencana || 'Menunggu Penempatan',
        tglMasuk,
        workingSantri,
      });
      if (res.ok && res.updatedRecord && res.newSantriEntry) {
        workingSantri.push(res.newSantriEntry);
        updatedMap.set(res.updatedRecord.id, res.updatedRecord);
        successCount += 1;
      } else if (!firstError) {
        firstError = res.errorMsg || 'Sebagian data gagal diaktifkan.';
      }
    }

    if (updatedMap.size > 0) {
      setRecords((prev) => prev.map((r) => updatedMap.get(r.id) || r));
    }
    setSelectedIds([]);
    setBulkActivating(false);

    if (successCount > 0) {
      showToast(
        'success',
        `${successCount} santri berhasil diaktifkan massal (Kamar: Menunggu Penempatan). Atur kamar & lengkapi EMIS di Data Santri.`
      );
    } else {
      showToast('error', `Gagal mengaktifkan massal: ${firstError}`);
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllEligible = () => {
    const eligibleIds = eligibleBulkRecords.map((r) => r.id);
    if (eligibleIds.length === 0) return;
    const allSelected = eligibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !eligibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...eligibleIds])));
    }
  };

  const handleTolak = async (alasanOverride?: string) => {
    if (!canEdit || !selected) return;
    setSavingAction(true);
    const reasonText =
      (alasanOverride || editCatatanPengurus).trim() ||
      'Bukti transfer tidak valid / belum ditemukan di mutasi rekening.';
    const updated: PsbPendaftaranRecord = {
      ...selected,
      status: 'ditolak',
      catatan_pengurus: reasonText,
      updated_at: new Date().toISOString(),
    };
    const { record } = await savePsbRecord(updated);
    clearPsbLocalCache();
    const nextRecords = records.map((r) => (r.id === record.id ? record : r));
    setRecords(nextRecords);
    setQuotaUsed(await fetchPsbKuotaTerpakai(nextRecords));
    setSelected(record);
    setEditCatatanPengurus(reasonText);
    setSavingAction(false);
    showToast('success', 'Pendaftaran ditolak. Alasan penolakan tampil ke wali di halaman /cek-daftar.');
  };

  const handleDeleteRecord = async (id: string) => {
    if (!canEdit || !activeUnit) return;
    await deletePsbRecord(id, activeUnit);
    clearPsbLocalCache();
    const nextRecords = records.filter((r) => r.id !== id);
    setRecords(nextRecords);
    setQuotaUsed(await fetchPsbKuotaTerpakai(nextRecords));
    setConfirmDeleteId(null);
    if (selected?.id === id) setSelected(null);
    showToast('success', 'Data antrean PSB dihapus.');
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto pb-24">
      <ToastNotification
        open={Boolean(toast)}
        variant={toast?.type || 'success'}
        message={toast?.msg || ''}
        onClose={() => setToast(null)}
      />

      {/* HEADER */}
      <header className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                Pendaftaran Santri Baru (PSB)
              </h1>
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 mt-0.5 flex-wrap">
                <span className="truncate tabular-nums">
                  TA {skema.tahun_ajaran_psb || dynamicPsbInfo.tahunAjaranPsb || '...'} · Verifikasi DP &amp; Aktivasi Santri
                </span>
                <button
                  type="button"
                  onClick={() => setShowAlurInfo((prev) => !prev)}
                  title="Lihat alur 2 tahap"
                  aria-label="Info alur pendaftaran"
                  className="inline-flex items-center justify-center w-4 h-4 rounded-full text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            title="Muat ulang data PSB"
            aria-label="Muat ulang data PSB"
            className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 shrink-0 transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {showAlurInfo && (
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
            Alur 2 Tahap: (1) Verifikasi DP Online/Offline ke Dompet Pendaftaran &amp; kirim kuitansi DP, lalu (2) Resmikan jadi Santri Aktif. Pelunasan/cicilan melalui Kantor Bendahara Pondok.
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={openOfflineModal}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition shrink-0"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              + Daftar Offline
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={!activeUnitSlug}
              onClick={() => {
                if (!activeUnitSlug || !activeUnit) return;
                copyPublicUrl(
                  `/daftar/${activeUnitSlug}`,
                  `Pendaftaran Unit ${getUnitDisplayName(activeUnit)}`
                );
              }}
              className="flex-1 sm:flex-none min-h-[36px] px-3 py-1.5 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 rounded-xl text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition disabled:opacity-50"
            >
              <ClipboardCopy className="w-3.5 h-3.5 shrink-0" />
              <span>Salin Link Pendaftaran Unit</span>
            </button>
            <a
              href={activeUnitSlug ? `/daftar/${activeUnitSlug}` : '/daftar'}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Buka Form</span>
            </a>
            <button
              type="button"
              onClick={() => copyPublicUrl('/cek-daftar', 'Cek Status /cek-daftar')}
              className="min-h-[36px] px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition"
            >
              <ClipboardCopy className="w-3.5 h-3.5 shrink-0" />
              <span>Cek Daftar</span>
            </button>
          </div>
        </div>
      </header>

      <TransparencyBanner moduleLabel="Pendaftaran Santri Baru (PSB)" isReadOnly={!canEdit} />

      {/* INFO JIKA TABEL psb_pendaftaran BELUM DIBUAT DI SUPABASE */}
      {tableMissing && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Database className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block">
                Tabel <code className="font-mono">psb_pendaftaran</code> belum ada di Supabase (sementara aktif mode lokal).
              </span>
              <span className="text-[11px] text-amber-800">
                Salin SQL tabel PSB ini dan jalankan di Supabase SQL Editor agar formulir wali &amp; pengurus sinkron online.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(PSB_TABLE_SQL);
              showToast('success', 'SQL tabel psb_pendaftaran disalin ke clipboard!');
            }}
            className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg text-[11px] font-bold text-amber-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Salin SQL Tabel PSB
          </button>
        </div>
      )}

      {/* 4 KPI RINGKAS (2x2 di HP, senada Beranda) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-3.5 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Total Antrean</p>
            <p className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums leading-tight">
              {counts.total}
            </p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-3.5 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Menunggu DP</p>
            <p className="text-lg sm:text-xl font-bold text-amber-700 tabular-nums leading-tight">
              {counts.menunggu}
            </p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-3.5 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <UserCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">DP Verified</p>
            <p className="text-lg sm:text-xl font-bold text-sky-700 tabular-nums leading-tight">
              {counts.terverifikasi}
            </p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-3.5 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Sisa Kuota Promo</p>
            <p className="text-lg sm:text-xl font-bold text-emerald-700 tabular-nums leading-tight">
              {sisaKuotaPromoDb !== null ? sisaKuota : `${quotaUsed}/${maxKuota}`}
            </p>
            <p className="text-[10px] text-slate-500 tabular-nums truncate">
              {isPromoAktif ? `Tersisa ${sisaKuota} kuota promo` : 'Kuota promo penuh'}
            </p>
          </div>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-col md:flex-row gap-2 justify-between">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Cari nama, no. registrasi, WA wali, atau desa..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        <div className="grid grid-cols-2 md:flex gap-2 shrink-0">
          <div className="md:w-48">
            <CustomDropdown
              size="sm"
              value={filterStatus}
              onChange={(val) => setFilterStatus(val as 'semua' | PsbStatus)}
              options={[
                { value: 'semua', label: 'Status: Semua' },
                { value: 'menunggu_verifikasi', label: 'Menunggu Verifikasi DP' },
                { value: 'dp_terverifikasi', label: 'DP Terverifikasi' },
                { value: 'lunas_menunggu_kedatangan', label: 'Lunas · Siap Sowan' },
                { value: 'diterima_aktif', label: 'Resmi Santri Aktif' },
                { value: 'ditolak', label: 'Ditolak' },
              ]}
            />
          </div>

          <div className="md:w-40">
            <CustomDropdown
              size="sm"
              align="right"
              value={filterPaket}
              onChange={(val) => setFilterPaket(val as 'semua' | 'reguler' | 'vip')}
              options={[
                { value: 'semua', label: 'Paket: Semua' },
                { value: 'reguler', label: 'Reguler' },
                { value: 'vip', label: 'VIP (Al-Fachriyah)' },
              ]}
            />
          </div>
        </div>
      </div>

      {/* BULK ACTION BAR CENTANG MASSAL */}
      {canEdit && (eligibleBulkRecords.length > 0 || selectedEligibleRecords.length > 0) && (
        <div className="siap-btn-sidebar text-white border border-white/15 rounded-2xl p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={toggleSelectAllEligible}
              className="min-h-[36px] px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white font-bold rounded-xl cursor-pointer whitespace-nowrap transition-colors"
            >
              {eligibleBulkRecords.length > 0 &&
              eligibleBulkRecords.every((r) => selectedIds.includes(r.id))
                ? 'Batalkan Semua Centang'
                : `Pilih Semua DP Terverifikasi (${eligibleBulkRecords.length})`}
            </button>
            <span className="text-white/90">
              Terpilih: <strong className="font-mono">{selectedEligibleRecords.length}</strong> calon santri terverifikasi DP (otomatis masuk kamar{' '}
              <strong>Menunggu Penempatan</strong> &amp; NIS{' '}
              {String(skema.tahun_psb || dynamicPsbInfo.tahunPsb || 'XX').slice(-2)}XXXX)
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedEligibleRecords.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="min-h-[36px] px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white/90 font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={bulkActivating}
                  onClick={handleBulkAktifkanMassal}
                  style={{ color: 'var(--siap-sidebar, #064e3b)' }}
                  className="min-h-[38px] px-4 py-1.5 bg-white hover:bg-white/90 font-extrabold rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <UserCheck className="w-4 h-4 siap-text-accent" />
                  {bulkActivating
                    ? 'Mengaktifkan...'
                    : `Aktifkan Massal (${selectedEligibleRecords.length}) Jadi Santri`}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* DAFTAR ANTREAN (MOBILE CARDS + DESKTOP TABLE) */}
      {filteredRecords.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
          <UserPlus className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">Belum Ada Antrean Pendaftaran</p>
          <p className="text-xs text-slate-500">
            Bagikan tautan <code className="font-mono font-bold siap-text-accent">/daftar</code> ke calon wali santri untuk mulai menerima pendaftaran online.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-3 lg:hidden">
            {filteredRecords.map((rec) => {
              const meta = PSB_STATUS_META[rec.status];
              const paid = Number(rec.dp_terbayar || 0) + Number(rec.pelunasan_terbayar || 0);
              const sisa = Math.max(0, Number(rec.total_biaya_akhir || 0) - paid);
              const canBulkCheck =
                rec.status === 'dp_terverifikasi' || rec.status === 'lunas_menunggu_kedatangan';
              const checked = selectedIds.includes(rec.id);
              const pendingCicilanCount = (cicilanByPsbId[rec.id] || []).filter(
                (c) => c.status === 'menunggu_verifikasi'
              ).length;
              return (
                <div
                  key={rec.id}
                  className={`bg-white border rounded-2xl p-4 space-y-3 shadow-xs ${
                    checked ? 'siap-border-accent ring-1' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {canEdit && canBulkCheck && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectId(rec.id)}
                          aria-label={`Pilih ${rec.nama_lengkap} untuk aktivasi massal`}
                          className="mt-1 w-4 h-4 siap-accent-control rounded cursor-pointer shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] font-bold siap-text-accent">
                          {rec.no_registrasi}
                        </span>
                        <h3 className="text-sm font-extrabold text-slate-900">{toTitleCase(rec.nama_lengkap)}</h3>
                        <p className="text-[11px] text-slate-500">
                          Wali: {toTitleCase(rec.nama_wali)} · {rec.no_wa_wali}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${meta.badgeClass}`}>
                        {meta.shortLabel}
                      </span>
                      {pendingCicilanCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 tabular-nums">
                          {pendingCicilanCount} Cicilan Baru
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">Paket</span>
                      <span className="font-bold uppercase">{rec.paket}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">DP Diajukan</span>
                      <span className="font-mono font-bold tabular-nums">{formatRupiah(rec.dp_nominal)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Sisa Tagihan</span>
                      <span className="font-mono font-bold text-amber-800 tabular-nums">{formatRupiah(sisa)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openDetailModal(rec)}
                    className="w-full min-h-[40px] px-3 py-2 siap-btn-primary text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    Periksa &amp; Proses Pendaftar
                  </button>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="pl-4 pr-2 py-3 w-10">
                      {canEdit && (
                        <input
                          type="checkbox"
                          disabled={eligibleBulkRecords.length === 0}
                          checked={
                            eligibleBulkRecords.length > 0 &&
                            eligibleBulkRecords.every((r) => selectedIds.includes(r.id))
                          }
                          onChange={toggleSelectAllEligible}
                          aria-label="Pilih semua calon santri terverifikasi DP"
                          className="w-4 h-4 siap-accent-control rounded cursor-pointer disabled:opacity-40"
                        />
                      )}
                    </th>
                    <th className="px-4 py-3 font-bold">No. Reg &amp; Calon Santri</th>
                    <th className="px-4 py-3 font-bold">Wali &amp; Asal</th>
                    <th className="px-4 py-3 font-bold">Paket</th>
                    <th className="px-4 py-3 font-bold text-right">Biaya Akhir</th>
                    <th className="px-4 py-3 font-bold text-right">Sudah Masuk</th>
                    <th className="px-4 py-3 font-bold text-right">Sisa</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.map((rec) => {
                    const meta = PSB_STATUS_META[rec.status];
                    const paid = Number(rec.dp_terbayar || 0) + Number(rec.pelunasan_terbayar || 0);
                    const sisa = Math.max(0, Number(rec.total_biaya_akhir || 0) - paid);
                    const canBulkCheck =
                      rec.status === 'dp_terverifikasi' || rec.status === 'lunas_menunggu_kedatangan';
                    const checked = selectedIds.includes(rec.id);
                    return (
                      <tr key={rec.id} className={checked ? 'siap-soft-box' : 'hover:bg-slate-50/70'}>
                        <td className="pl-4 pr-2 py-3">
                          {canEdit && canBulkCheck ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectId(rec.id)}
                              aria-label={`Pilih ${rec.nama_lengkap}`}
                              className="w-4 h-4 siap-accent-control rounded cursor-pointer"
                            />
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono text-[11px] font-bold siap-text-accent block">
                            {rec.no_registrasi}
                          </span>
                          <span className="font-bold text-slate-900">{toTitleCase(rec.nama_lengkap)}</span>
                          {rec.nis_terbit && (
                            <span className="text-[11px] text-slate-500 block">
                              NIS: {rec.nis_terbit} · Kamar {rec.kamar_rencana || 'Menunggu Penempatan'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-slate-800 block">{toTitleCase(rec.nama_wali)}</span>
                          <span className="text-[11px] font-mono text-slate-500 block">
                            {rec.no_wa_wali}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {rec.desa}, {rec.kabupaten}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                              isVipPaket(rec.paket)
                                ? 'bg-indigo-50 text-indigo-800'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {rec.paket}
                          </span>
                          {rec.dapat_promo_pangkal && (
                            <span className="block text-[10px] font-semibold siap-text-accent mt-0.5">
                              Free Pangkal
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(rec.total_biaya_akhir)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold siap-text-accent tabular-nums">
                          {formatRupiah(paid)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-amber-800 tabular-nums">
                          {formatRupiah(sisa)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold border ${meta.badgeClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                            {(cicilanByPsbId[rec.id] || []).some(
                              (c) => c.status === 'menunggu_verifikasi'
                            ) && (
                              <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 tabular-nums">
                                {
                                  (cicilanByPsbId[rec.id] || []).filter(
                                    (c) => c.status === 'menunggu_verifikasi'
                                  ).length
                                }{' '}
                                Cicilan Baru
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openDetailModal(rec)}
                            className="px-3 py-1.5 siap-btn-primary text-xs font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Proses
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* MODAL DETAIL & PROSES 2 TAHAP PSB */}
      {selected && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="siap-btn-sidebar text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-white/80 font-bold">
                  {selected.no_registrasi} · {PSB_STATUS_META[selected.status].label}
                </p>
                <h2 className="text-base sm:text-lg font-extrabold">{toTitleCase(selected.nama_lengkap)}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Tutup detail pendaftaran"
                className="p-1.5 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 text-xs">
              {/* Data Pendaftar & Bukti DP */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                  <p className="font-bold text-slate-900 mb-1">Data Calon Santri &amp; Wali</p>
                  <p>
                    <span className="text-slate-500">Wali:</span>{' '}
                    <strong>{toTitleCase(selected.nama_wali)}</strong> ({selected.no_wa_wali})
                  </p>
                  {selected.nik && (
                    <p>
                      <span className="text-slate-500">NIK Santri:</span>{' '}
                      <strong className="tabular-nums">{selected.nik}</strong>
                    </p>
                  )}
                  <p>
                    <span className="text-slate-500">Jenjang / JK:</span> {selected.jenjang_pendidikan} ·{' '}
                    {selected.jk === 'P' ? 'Putri' : 'Putra'}
                  </p>
                  <p>
                    <span className="text-slate-500">Jalur Daftar:</span>{' '}
                    <strong className="uppercase">
                      {selected.metode_dp === 'tunai' ? 'Offline (Tunai)' : 'Online (Transfer)'}
                    </strong>
                  </p>
                  <p>
                    <span className="text-slate-500">Alamat:</span>{' '}
                    {[
                      selected.alamat_jalan,
                      selected.desa,
                      selected.kecamatan ? `Kec. ${selected.kecamatan}` : '',
                      selected.kabupaten,
                      selected.kode_pos,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  <p>
                    <span className="text-slate-500">Tanggal Pendaftaran:</span>{' '}
                    <strong>{(selected.created_at || todayIso).slice(0, 10)}</strong>
                  </p>
                  {selected.catatan_wali && (
                    <p className="text-amber-800 bg-amber-50 p-2 rounded-lg mt-1">
                      Catatan Wali: {selected.catatan_wali}
                    </p>
                  )}

                  <div className="pt-2 flex flex-wrap gap-2">
                    <a
                      href={`https://wa.me/${toWaMeDigits(selected.no_wa_wali)}?text=${encodeURIComponent(
                        `Assalamu'alaikum Bapak/Ibu ${toTitleCase(selected.nama_wali)}, kami dari Pengurus PSB ${pengaturan.nama_pesantren} menginformasikan pendaftaran ananda ${toTitleCase(selected.nama_lengkap)} (${selected.no_registrasi}).`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 siap-btn-primary font-bold rounded-lg inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Chat WA Wali
                    </a>
                    {(selected.no_kuitansi_dp ||
                      (selected.status !== 'menunggu_verifikasi' &&
                        selected.status !== 'ditolak' &&
                        Number(selected.dp_terbayar || 0) > 0)) && (
                      <button
                        type="button"
                        onClick={() =>
                          setKuitansiPreview({
                            record: selected,
                            nomor:
                              selected.no_kuitansi_dp ||
                              `KWT-PSBDP-${todayIso.replace(/-/g, '').slice(2)}-${selected.no_registrasi.slice(-3)}`,
                            nominal: Number(selected.dp_terbayar || selected.dp_nominal || 0),
                            metode: selected.metode_dp === 'tunai' ? 'tunai' : 'transfer',
                            tanggal: (selected.tgl_verifikasi_dp || todayIso).slice(0, 10),
                          })
                        }
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh / Kirim Nota Kuitansi DP
                      </button>
                    )}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                  <p className="font-bold text-slate-900">Bukti Transfer DP ({formatRupiah(selected.dp_nominal)})</p>
                  {selected.bukti_dp_url ? (
                    <a href={selected.bukti_dp_url} target="_blank" rel="noopener noreferrer" className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={selected.bukti_dp_url}
                        alt="Bukti Transfer DP"
                        className="w-full max-h-48 object-contain rounded-lg border border-slate-200 bg-slate-50"
                        referrerPolicy="no-referrer"
                      />
                    </a>
                  ) : (
                    <div className="h-32 rounded-lg border border-dashed border-slate-200 flex items-center justify-center text-slate-400">
                      Tidak ada foto bukti DP
                    </div>
                  )}
                </div>
              </div>

              {/* Pengaturan Keringanan & Catatan Pengurus */}
              {canEdit && selected.status !== 'diterima_aktif' && (
                <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/70">
                  <p className="font-bold text-slate-900">
                    Keringanan Biaya &amp; Catatan Pengurus (Khusus Sisi Pengurus)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Nominal Keringanan (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editKeringanan}
                        onChange={(e) => setEditKeringanan(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Alasan / Keterangan Keringanan
                      </label>
                      <input
                        type="text"
                        placeholder="Misal: Yatim / Beasiswa / Saudara Kandung"
                        value={editCatatanKeringanan}
                        onChange={(e) => setEditCatatanKeringanan(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Catatan Tampil ke Wali Santri (Opsional)
                    </label>
                    <input
                      type="text"
                      placeholder="Info jadwal sowan atau catatan perbaikan"
                      value={editCatatanPengurus}
                      onChange={(e) => setEditCatatanPengurus(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  {selected.status === 'dp_terverifikasi' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingAction}
                        onClick={handleSimpanKeringanan}
                        className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-lg cursor-pointer"
                      >
                        Simpan Perubahan Keringanan
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* AKSI TAHAP 1: VERIFIKASI DP */}
              {canEdit && selected.status === 'menunggu_verifikasi' && (
                <div className="border-2 siap-border-accent siap-soft-box rounded-xl p-4 space-y-3">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 siap-text-accent" />
                    Tahap 1: Verifikasi DP &amp; Catat ke Dompet Pendaftaran (Min. Rp 300.000)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Nominal DP Diterima (Rp, min. 300.000)
                      </label>
                      <input
                        type="number"
                        min={MIN_PSB_DP}
                        step={10000}
                        value={dpVerifNominal}
                        onChange={(e) => setDpVerifNominal(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                      />
                    </div>
                    <div>
                      <CustomDropdown
                        label="Jalur Dompet Pendaftaran"
                        size="sm"
                        value={dpVerifMetode}
                        onChange={(val) => setDpVerifMetode(val === 'tunai' ? 'tunai' : 'transfer')}
                        options={[
                          { value: 'transfer', label: 'Transfer (Daftar Online)' },
                          { value: 'tunai', label: 'Tunai di Kantor (Daftar Offline)' },
                        ]}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingAction}
                      onClick={handleVerifikasiDp}
                      className="min-h-[40px] px-4 py-2 siap-btn-primary font-bold rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      {savingAction ? 'Memproses...' : 'Verifikasi DP & Catat Kas'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {dpVerifMetode === 'transfer'
                      ? 'Masuk ke Dompet Pendaftaran jalur Transfer (daftar online).'
                      : 'Masuk ke Dompet Pendaftaran jalur Tunai (daftar offline).'}
                  </p>
                  <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                    <p className="text-[11px] font-bold text-rose-800">
                      Jika bukti transfer palsu / tidak ditemukan di mutasi rekening:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {REJECT_PRESET_REASONS.map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleTolak(reason)}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-800 cursor-pointer"
                        >
                          Tolak: {reason}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STATUS TAHAP 1 SELESAI: CETAK / KIRIM NOTA KUITANSI DP */}
              {selected.status !== 'menunggu_verifikasi' && selected.status !== 'ditolak' && (
                <div className="border siap-border-accent siap-soft-box rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 siap-text-accent" />
                      Tahap 1 Selesai: DP Terverifikasi ({formatRupiah(selected.dp_terbayar || selected.dp_nominal)})
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Tercatat di Dompet Pendaftaran jalur{' '}
                      <strong>{selected.metode_dp === 'tunai' ? 'Tunai (Offline)' : 'Transfer (Online)'}</strong>
                      {selected.no_kuitansi_dp ? ` · No. ${selected.no_kuitansi_dp}` : ''}. Sisa tagihan:{' '}
                      <strong className="font-mono text-amber-800">
                        {formatRupiah(computePsbSisaTagihan(selected).sisaTagihan)}
                      </strong>{' '}
                      (dapat dicicil atau dilunasi melalui Kantor Bendahara Pondok / transfer rekening resmi pesantren).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setKuitansiPreview({
                          record: selected,
                          nomor:
                            selected.no_kuitansi_dp ||
                            `KWT-PSBDP-${todayIso.replace(/-/g, '').slice(2)}-${selected.no_registrasi.slice(-3)}`,
                          nominal: Number(selected.dp_terbayar || selected.dp_nominal || 0),
                          metode: selected.metode_dp === 'tunai' ? 'tunai' : 'transfer',
                          tanggal: (selected.tgl_verifikasi_dp || todayIso).slice(0, 10),
                        })
                      }
                      className="min-h-[38px] px-3.5 py-2 siap-btn-primary font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Unduh / Kirim Nota Kuitansi DP
                    </button>
                    <a
                      href={buildWaNotaDpUrl(selected)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold rounded-xl inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Kirim WA Wali
                    </a>
                  </div>
                </div>
              )}

              {/* RIWAYAT CICILAN / PELUNASAN PSB */}
              {selected.status !== 'menunggu_verifikasi' && selected.status !== 'ditolak' && (
                <div className="border border-slate-200 bg-slate-50/50 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-sky-700" />
                      Riwayat Cicilan / Pelunasan
                    </p>
                    <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                      DP: {formatRupiah(selected.dp_terbayar || 0)} · Cicilan Masuk:{' '}
                      <strong className="text-sky-700">
                        {formatRupiah(selected.pelunasan_terbayar || 0)}
                      </strong>{' '}
                      · Sisa:{' '}
                      <strong className="text-amber-800">
                        {formatRupiah(computePsbSisaTagihan(selected).sisaTagihan)}
                      </strong>
                    </span>
                  </div>

                  {selected.status === 'diterima_aktif' && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 flex items-start gap-2 text-[11px] text-emerald-950">
                      <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                      <span>
                        Santri sudah resmi aktif. Pembayaran sisa tagihan berikutnya dicatat melalui{' '}
                        <strong>Loket / Tunggakan Aplikasi Keuangan</strong>.
                      </span>
                    </div>
                  )}

                  {(cicilanByPsbId[selected.id] || []).length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      Belum ada pengajuan cicilan / pelunasan lanjutan dari wali santri.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {(cicilanByPsbId[selected.id] || []).map((c) => {
                        const cMeta = PSB_CICILAN_STATUS_META[c.status];
                        const isBusy = cicilanActionId === c.id;
                        return (
                          <div
                            key={c.id}
                            className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5 text-xs"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="flex items-start gap-3">
                                {c.bukti_url ? (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewCicilanImg(c.bukti_url)}
                                    className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 shrink-0 hover:ring-2 hover:ring-emerald-500 cursor-pointer"
                                    title="Klik untuk memperbesar bukti transfer"
                                  >
                                    <img
                                      src={c.bukti_url}
                                      alt="Bukti transfer cicilan"
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                ) : (
                                  <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] text-slate-400 shrink-0">
                                    No Foto
                                  </div>
                                )}
                                <div className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                                      {formatRupiah(c.nominal)}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${cMeta.badgeClass}`}
                                    >
                                      {cMeta.label}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 tabular-nums">
                                    Tgl Ajuan: {(c.created_at || '').slice(0, 10)}
                                    {c.no_kuitansi ? ` · ${c.no_kuitansi}` : ''}
                                    {c.verified_by ? ` · Oleh ${c.verified_by}` : ''}
                                  </p>
                                  {c.catatan_wali && (
                                    <p className="text-[11px] text-slate-700">
                                      Catatan Wali: {c.catatan_wali}
                                    </p>
                                  )}
                                  {c.status === 'ditolak' && c.catatan_admin && (
                                    <p className="text-[11px] text-rose-700 font-semibold">
                                      Alasan Tolak: {c.catatan_admin}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {c.status === 'terverifikasi' && (
                                <div className="flex flex-wrap gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={downloadingCicilanId === c.id}
                                    onClick={() => void handleDownloadCicilanNota(selected, c)}
                                    className="px-3 py-1.5 siap-btn-primary text-[11px] font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    {downloadingCicilanId === c.id
                                      ? 'Menyiapkan...'
                                      : 'Unduh / Kirim Nota Kuitansi'}
                                  </button>
                                  <a
                                    href={buildWaNotaCicilanUrl(selected, c)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-[11px] font-bold rounded-lg inline-flex items-center gap-1.5"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    Kirim WA Wali
                                  </a>
                                </div>
                              )}
                            </div>

                            {canEdit && c.status === 'menunggu_verifikasi' && (
                              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2">
                                <input
                                  type="text"
                                  placeholder="Catatan / alasan penolakan (opsional)"
                                  value={cicilanRejectNotes[c.id] || ''}
                                  onChange={(e) =>
                                    setCicilanRejectNotes((prev) => ({
                                      ...prev,
                                      [c.id]: e.target.value,
                                    }))
                                  }
                                  className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px]"
                                />
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleVerifikasiCicilan(selected, c, 'terverifikasi')}
                                    className="px-3 py-1.5 siap-btn-primary text-[11px] font-bold rounded-lg cursor-pointer disabled:opacity-60"
                                  >
                                    {isBusy ? 'Memproses...' : 'Verifikasi Cicilan'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleVerifikasiCicilan(selected, c, 'ditolak')}
                                    className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold rounded-lg cursor-pointer disabled:opacity-60"
                                  >
                                    Tolak
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* AKSI TAHAP 2: RESMIKAN JADI SANTRI AKTIF */}
              {canEdit &&
                (selected.status === 'dp_terverifikasi' ||
                  selected.status === 'lunas_menunggu_kedatangan') && (
                <div className="border-2 border-indigo-200 bg-indigo-50/60 rounded-xl p-4 space-y-3">
                  <div className="space-y-1">
                    <p className="font-bold text-indigo-950 flex items-center gap-1.5">
                      <BedDouble className="w-4 h-4 text-indigo-700" />
                      Tahap 2: Resmikan Jadi Santri Aktif (Terbitkan NIS &amp; Pindahkan ke Data Santri)
                    </p>
                    <p className="text-[11px] text-indigo-900/80">
                      Menyimpan Total Biaya Pendaftaran{' '}
                      <strong className="font-mono">{formatRupiah(selected.total_biaya_akhir)}</strong>, DP Terbayar{' '}
                      <strong className="font-mono">{formatRupiah(selected.dp_terbayar)}</strong>
                      {Number(selected.pelunasan_terbayar || 0) > 0 && (
                        <>
                          , dan Cicilan Masuk{' '}
                          <strong className="font-mono">{formatRupiah(selected.pelunasan_terbayar)}</strong>
                        </>
                      )}{' '}
                      ke data santri agar sisa{' '}
                      <strong className="font-mono">
                        {formatRupiah(computePsbSisaTagihan(selected).sisaTagihan)}
                      </strong>{' '}
                      otomatis terbaca untuk dicicil atau dilunasi melalui Kantor Bendahara Pondok.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <CustomDropdown
                        label="Status Kamar Awal"
                        size="sm"
                        searchable={daftarKamar.length > 6}
                        value={selectedKamar}
                        onChange={setSelectedKamar}
                        options={[
                          { value: 'Menunggu Penempatan', label: 'Menunggu Penempatan' },
                          ...daftarKamar.map((km) => ({ value: km, label: km })),
                        ]}
                      />
                    </div>
                    <div>
                      <CustomDatePicker
                        label={`Tanggal Masuk Resmi (NIS ${tglMasukAktual.slice(2, 4) || String(skema.tahun_psb || dynamicPsbInfo.tahunPsb || '').slice(-2) || 'XX'}XXXX) *`}
                        size="sm"
                        value={tglMasukAktual}
                        onChange={setTglMasukAktual}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingAction}
                      onClick={handleResmikanSantri}
                      className="min-h-[40px] px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4" />
                      Resmikan Jadi Santri Aktif
                    </button>
                  </div>
                </div>
              )}

              {/* Footer Modal: Tolak / Hapus */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  {canEdit && selected.status === 'menunggu_verifikasi' && (
                    <button
                      type="button"
                      disabled={savingAction}
                      onClick={() => void handleTolak()}
                      className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Tolak Bukti TF
                    </button>
                  )}
                  {canEdit &&
                    (confirmDeleteId === selected.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteRecord(selected.id)}
                        className="px-3 py-2 bg-rose-700 text-white font-bold rounded-lg cursor-pointer"
                      >
                        Konfirmasi Hapus Antrean
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selected.id)}
                        className="px-3 py-2 text-slate-500 hover:text-rose-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus
                      </button>
                    ))}
                </div>

                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL INPUT PENDAFTAR OFFLINE (DP TUNAI MIN. Rp 300.000) */}
      {offlineModalOpen && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="siap-btn-sidebar text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/80">
                  Pendaftaran Offline di Kantor Pondok
                </p>
                <h2 className="text-base sm:text-lg font-extrabold">
                  Input Pendaftar Offline (DP Minimal Rp 300.000)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOfflineModalOpen(false)}
                aria-label="Tutup form pendaftaran offline"
                className="p-1.5 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              noValidate
              onSubmit={handleSubmitOffline}
              className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4 text-xs"
            >
              {offlineError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-3 font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>{offlineError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Nama Lengkap Calon Santri *
                  </label>
                  <input
                    type="text"
                    value={offNamaLengkap}
                    onChange={(e) => setOffNamaLengkap(e.target.value)}
                    placeholder="Sesuai Akta / KK"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <CustomDropdown
                    label="Jenis Kelamin *"
                    size="sm"
                    value={offJk}
                    onChange={(val) => setOffJk(val === 'P' ? 'P' : 'L')}
                    options={[
                      { value: 'L', label: 'Laki-laki (Putra)' },
                      { value: 'P', label: 'Perempuan (Putri)' },
                    ]}
                  />
                </div>

                <div>
                  <CustomDropdown
                    label="Jenjang Pendidikan *"
                    size="sm"
                    value={offJenjang}
                    onChange={setOffJenjang}
                    options={PSB_JENJANG_OPTIONS.map((j) => ({ value: j, label: j }))}
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Tempat Lahir (Opsional)
                  </label>
                  <input
                    type="text"
                    value={offTempatLahir}
                    onChange={(e) => setOffTempatLahir(e.target.value)}
                    placeholder="Contoh: Malang"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <CustomDatePicker
                    label="Tanggal Lahir (Opsional)"
                    size="sm"
                    clearable
                    value={offTglLahir}
                    onChange={setOffTglLahir}
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nama Orang Tua / Wali *
                  </label>
                  <input
                    type="text"
                    value={offNamaWali}
                    onChange={(e) => setOffNamaWali(e.target.value)}
                    placeholder="Nama Wali Santri"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    No. HP / WA Wali *
                  </label>
                  <input
                    type="tel"
                    value={offNoWaWali}
                    onChange={(e) => setOffNoWaWali(e.target.value)}
                    placeholder="081234567890"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Desa / Kelurahan *
                  </label>
                  <input
                    type="text"
                    value={offDesa}
                    onChange={(e) => setOffDesa(e.target.value)}
                    placeholder="Desa/Kelurahan"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kecamatan *</label>
                  <input
                    type="text"
                    value={offKecamatan}
                    onChange={(e) => setOffKecamatan(e.target.value)}
                    placeholder="Kecamatan"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Kabupaten / Kota *
                  </label>
                  <input
                    type="text"
                    value={offKabupaten}
                    onChange={(e) => setOffKabupaten(e.target.value)}
                    placeholder="Kabupaten/Kota"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Detail Jalan / RT-RW (Opsional)
                  </label>
                  <input
                    type="text"
                    value={offAlamatJalan}
                    onChange={(e) => setOffAlamatJalan(e.target.value)}
                    placeholder="Dusun / Jalan / RT-RW"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <CustomDropdown
                      label="Paket Pendaftaran *"
                      size="sm"
                      value={offPaket}
                      onChange={setOffPaket}
                      options={
                        activePaketOptions.length > 0
                          ? activePaketOptions.map((p) => ({ value: p.id, label: p.nama }))
                          : [
                              { value: 'reguler', label: 'Reguler' },
                              { value: 'vip', label: 'VIP' },
                            ]
                      }
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Nominal DP Tunai (Minimal Rp 300.000) *
                    </label>
                    <input
                      type="number"
                      min={MIN_PSB_DP}
                      step={10000}
                      value={offDpNominal === 0 ? '' : offDpNominal}
                      onChange={(e) =>
                        setOffDpNominal(e.target.value === '' ? 0 : Number(e.target.value))
                      }
                      className={`w-full px-3 py-2 bg-slate-50 border rounded-xl font-mono font-bold ${
                        Number(offDpNominal || 0) < MIN_PSB_DP
                          ? 'border-rose-400 text-rose-800'
                          : 'border-slate-300'
                      }`}
                    />
                    {Number(offDpNominal || 0) < MIN_PSB_DP && (
                      <p className="text-[11px] font-bold text-rose-700 mt-1">
                        Nominal DP minimal Rp 300.000
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nominal Keringanan (Rp, Opsional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={offKeringanan}
                      onChange={(e) => setOffKeringanan(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Keterangan Keringanan / Catatan
                    </label>
                    <input
                      type="text"
                      value={offCatatanKeringanan}
                      onChange={(e) => setOffCatatanKeringanan(e.target.value)}
                      placeholder="Misal: Yatim / Beasiswa"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                    />
                  </div>
                </div>

                {(() => {
                  const matchedPreview = matchPsbPaketFromList(offPaket, psbPaketList);
                  const calcPreview = matchedPreview
                    ? calculateCustomPsbPaket(matchedPreview, isPromoAktif)
                    : null;
                  const totalAwal = calcPreview?.totalEfektif ?? 0;
                  const totalAkhir = Math.max(0, totalAwal - Math.max(0, Number(offKeringanan || 0)));
                  const dpMasuk = Math.max(0, Number(offDpNominal || 0));
                  const sisaKekurangan = Math.max(0, totalAkhir - dpMasuk);
                  return (
                    <div className="siap-soft-box border rounded-xl p-3 grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Total Biaya Paket</span>
                        <strong className="font-mono text-slate-900">
                          {formatRupiah(totalAkhir)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">DP Tunai Masuk</span>
                        <strong className="font-mono siap-text-accent">
                          {formatRupiah(dpMasuk)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Sisa Kekurangan</span>
                        <strong className="font-mono text-amber-800">
                          {formatRupiah(sisaKekurangan)}
                        </strong>
                      </div>
                    </div>
                  );
                })()}

                <label className="flex items-start gap-2 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={offLangsungVerifikasi}
                    onChange={(e) => setOffLangsungVerifikasi(e.target.checked)}
                    className="mt-0.5 w-4 h-4 siap-accent-control rounded"
                  />
                  <span className="text-[11px] font-semibold text-slate-700">
                    Langsung verifikasi DP Tunai ke Dompet Pendaftaran (jalur Tunai) &amp; terbitkan Nota Kuitansi DP
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setOfflineModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={offlineSaving}
                  className="px-5 py-2 siap-btn-primary font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {offlineSaving ? 'Menyimpan...' : 'Simpan Pendaftar Offline'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL NOTA KUITANSI DP PSB (21 x 10 CM, UNDUH PNG SIAP KIRIM WA) */}
      {kuitansiPreview && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Nota Kuitansi DP PSB · 21 × 10 cm
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildWaNotaDpUrl(kuitansiPreview.record)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  Kirim WA ke Wali
                </a>
                <button
                  type="button"
                  disabled={downloadingNotaPng}
                  onClick={() => void handleDownloadNotaDpPng(kuitansiPreview)}
                  className="px-4 py-2 siap-btn-primary text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  {downloadingNotaPng ? 'Membuat PNG...' : 'Unduh Gambar PNG'}
                </button>
                <button
                  type="button"
                  onClick={() => setKuitansiPreview(null)}
                  className="px-3 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <div
                style={{ borderColor: 'var(--siap-sidebar, #064e3b)' }}
                className="w-[21cm] min-h-[10cm] mx-auto border-2 rounded-xl p-5 flex flex-col justify-between bg-white text-slate-900"
              >
                {/* KOP SURAT DARI PENGATURAN APLIKASI */}
                <div
                  style={{ borderColor: 'var(--siap-primary, #047857)' }}
                  className="flex items-center justify-between border-b-2 pb-2.5 gap-3"
                >
                  <div className="flex items-center gap-3">
                    {pengaturan.logo_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pengaturan.logo_url}
                        alt="Logo Pesantren"
                        className="w-12 h-12 object-contain shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div>
                      <p
                        style={{ color: 'var(--siap-sidebar, #064e3b)' }}
                        className="text-sm font-black uppercase tracking-tight"
                      >
                        {pengaturan.nama_pesantren}
                      </p>
                      <p className="text-[10px] text-slate-600 leading-snug">
                        {pengaturan.alamat_lengkap}
                      </p>
                      <p className="text-[10px] text-slate-600">
                        Telp/WA: {pengaturan.no_telepon}
                        {pengaturan.email ? ` · Email: ${pengaturan.email}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      style={{ color: 'var(--siap-primary, #047857)' }}
                      className="text-[10px] font-bold uppercase tracking-wider"
                    >
                      NOTA KUITANSI DP PSB
                    </p>
                    <p className="font-mono text-xs font-bold">{kuitansiPreview.nomor}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Tanggal: {kuitansiPreview.tanggal}
                    </p>
                  </div>
                </div>

                {(() => {
                  const totalBiaya = Number(kuitansiPreview.record.total_biaya_akhir || 0);
                  const dpBayar = Number(kuitansiPreview.nominal || 0);
                  const sisaTagihan = Math.max(0, totalBiaya - dpBayar);
                  return (
                    <>
                      <div className="grid grid-cols-2 gap-4 text-xs my-3">
                        <div className="space-y-1">
                          <p>
                            <span className="text-slate-500">No. Registrasi:</span>{' '}
                            <strong className="font-mono">{kuitansiPreview.record.no_registrasi}</strong>
                          </p>
                          <p>
                            <span className="text-slate-500">Calon Santri:</span>{' '}
                            <strong>{toTitleCase(kuitansiPreview.record.nama_lengkap)}</strong>
                          </p>
                          <p>
                            <span className="text-slate-500">Nama Wali:</span>{' '}
                            {toTitleCase(kuitansiPreview.record.nama_wali)} ({kuitansiPreview.record.no_wa_wali})
                          </p>
                        </div>
                        <div className="space-y-1 text-right">
                          <p>
                            <span className="text-slate-500">Paket:</span>{' '}
                            <strong className="uppercase">{kuitansiPreview.record.paket}</strong>
                          </p>
                          <p>
                            <span className="text-slate-500">Pembayaran:</span>{' '}
                            <strong>
                              {kuitansiPreview.metode === 'tunai'
                                ? 'DP Pendaftaran Offline (Tunai)'
                                : 'DP Pendaftaran Online (Transfer)'}
                            </strong>
                          </p>
                          <p>
                            <span className="text-slate-500">Total Biaya / Sisa:</span>{' '}
                            <span className="font-mono font-semibold">
                              {formatRupiah(totalBiaya)} /{' '}
                              {sisaTagihan > 0 ? (
                                <strong className="text-amber-800">{formatRupiah(sisaTagihan)}</strong>
                              ) : (
                                <strong className="text-emerald-700">LUNAS</strong>
                              )}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-end justify-between border-t border-slate-200 pt-2">
                        <div className="space-y-1">
                          <div className="siap-soft-box border rounded-lg px-4 py-2 inline-block">
                            <p className="text-[10px] font-semibold siap-text-accent uppercase">
                              Nominal DP Diterima
                            </p>
                            <p className="text-lg font-black font-mono text-slate-900">
                              {formatRupiah(dpBayar)}
                            </p>
                          </div>
                          {sisaTagihan > 0 && (
                            <p className="text-[10px] text-slate-500 max-w-md">
                              Sisa kekurangan {formatRupiah(sisaTagihan)} (dapat dicicil atau dilunasi melalui Kantor Bendahara Pondok / transfer rekening resmi pesantren).
                            </p>
                          )}
                        </div>
                        <div className="text-center text-[11px] min-w-[170px]">
                          <p>Bululawang, {kuitansiPreview.tanggal}</p>
                          <p className="font-semibold">Bendahara / Penerima</p>
                          <div className="h-11 flex items-center justify-center relative">
                            {pengaturan.stempel_url && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={pengaturan.stempel_url}
                                alt="Stempel"
                                className="h-10 object-contain opacity-65 absolute left-4"
                                referrerPolicy="no-referrer"
                              />
                            )}
                            {pengaturan.ttd_bendahara_url && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={pengaturan.ttd_bendahara_url}
                                alt="TTD"
                                className="h-9 object-contain relative z-10"
                                referrerPolicy="no-referrer"
                              />
                            )}
                          </div>
                          <p className="font-bold underline">{pengaturan.nama_bendahara}</p>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
      {previewCicilanImg && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewCicilanImg(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl p-2 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewCicilanImg(null)}
              aria-label="Tutup preview bukti transfer"
              className="absolute top-3 right-3 p-1.5 rounded-full bg-slate-900/70 text-white hover:bg-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={previewCicilanImg}
              alt="Bukti transfer cicilan PSB"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}

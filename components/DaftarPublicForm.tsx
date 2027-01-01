'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSearch,
  Landmark,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Upload,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  buildDefaultProfilPondokForUnit,
  DEFAULT_SKEMA_PENDAFTARAN,
  getDynamicTahunPsbInfo,
  getDynamicTodayIsoWib,
  mergeAturanOperasional,
  mergeProfilPondokPsb,
  readExtendedLocal,
  type ProfilPondokPsbConfig,
  type SkemaPendaftaranConfig,
} from '@/lib/pengaturan';
import { formatRupiah } from '@/lib/laporan';
import {
  compressBuktiTransfer,
  normalizeWaNumber,
  PSB_JENJANG_OPTIONS,
  PSB_PROFIL_PONDOK,
  toWaMeDigits,
  type PsbPaket,
  type PsbPendaftaranRecord,
} from '@/lib/psb';
import { submitPsbPublicViaRpc } from '@/lib/identifiers';
import { getUnitDisplayName, getUnitPsbLabel, normalizeUnitKode, toUnitUrlSlug } from '@/lib/unit';
import { PsbPondokInfoCard, PsbPublicHeader } from '@/components/PsbPondokInfo';
import { CustomDatePicker, CustomDropdown, ToastNotification } from '@/components/ui';

const MIN_DP_BOOKING = 300000;
const PSB_PAKET_LOCAL_KEY = 'siap_psb_paket_list_v1';

/**
 * Mengubah huruf awal tiap kata menjadi kapital sambil mempertahankan spasi
 * agar tidak mengganggu posisi kursor saat mengetik.
 */
function toTitleCase(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/(^|[\s\-/])([a-z])/g, (_match, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

function normalizeTitleCaseFinal(raw: string): string {
  return toTitleCase(raw.replace(/\s+/g, ' ').trim());
}

interface PsbPaketCostItem {
  id: string;
  nama_item: string;
  nominal: number;
  ikut_promo_gratis: boolean;
}

interface PsbPaketCustom {
  id: string;
  nama: string;
  deskripsi: string;
  aktif: boolean;
  items: PsbPaketCostItem[];
}

function buildDefaultPsbPaketList(skema: SkemaPendaftaranConfig): PsbPaketCustom[] {
  const uangPangkal = Number(skema.uang_pangkal ?? DEFAULT_SKEMA_PENDAFTARAN.uang_pangkal);
  const dipanVip = Number(skema.dipan_vip ?? DEFAULT_SKEMA_PENDAFTARAN.dipan_vip);
  const formulir = Number(skema.formulir ?? DEFAULT_SKEMA_PENDAFTARAN.formulir);
  const kotakAlmari = Number(skema.kotak_almari ?? DEFAULT_SKEMA_PENDAFTARAN.kotak_almari);
  const syahriyahReguler = Number(skema.syahriyah_reguler ?? DEFAULT_SKEMA_PENDAFTARAN.syahriyah_reguler);
  const syahriyahVip = Number(skema.syahriyah_vip ?? DEFAULT_SKEMA_PENDAFTARAN.syahriyah_vip);

  return [
    {
      id: 'reguler',
      nama: 'Paket Reguler',
      deskripsi: 'Kamar Reguler Putra',
      aktif: true,
      items: [
        { id: 'reg-pangkal', nama_item: 'Uang Pangkal Pondok', nominal: uangPangkal, ikut_promo_gratis: true },
        { id: 'reg-formulir', nama_item: 'Formulir Pendaftaran', nominal: formulir, ikut_promo_gratis: false },
        { id: 'reg-almari', nama_item: 'Kotak Almari', nominal: kotakAlmari, ikut_promo_gratis: false },
        { id: 'reg-syahriyah', nama_item: 'Syahriyah Bulan Pertama', nominal: syahriyahReguler, ikut_promo_gratis: false },
      ],
    },
    {
      id: 'vip',
      nama: 'Paket VIP',
      deskripsi: 'Fasilitas Kamar VIP + Dipan',
      aktif: true,
      items: [
        { id: 'vip-pangkal', nama_item: 'Uang Pangkal Pondok', nominal: uangPangkal, ikut_promo_gratis: true },
        { id: 'vip-dipan', nama_item: 'Dipan (Khusus VIP)', nominal: dipanVip, ikut_promo_gratis: false },
        { id: 'vip-formulir', nama_item: 'Formulir Pendaftaran', nominal: formulir, ikut_promo_gratis: false },
        { id: 'vip-almari', nama_item: 'Kotak Almari', nominal: kotakAlmari, ikut_promo_gratis: false },
        { id: 'vip-syahriyah', nama_item: 'Syahriyah Bulan Pertama', nominal: syahriyahVip, ikut_promo_gratis: false },
      ],
    },
  ];
}

function normalizePsbPaketList(raw: unknown, fallbackSkema: SkemaPendaftaranConfig): PsbPaketCustom[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return buildDefaultPsbPaketList(fallbackSkema);
  }
  const normalized: PsbPaketCustom[] = raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((entry, pIdx) => {
      const rawItems = Array.isArray(entry.items) ? entry.items : [];
      const items: PsbPaketCostItem[] = rawItems
        .filter((it): it is Record<string, unknown> => Boolean(it) && typeof it === 'object')
        .map((it, iIdx) => ({
          id: String(it.id || `item-${pIdx + 1}-${iIdx + 1}`),
          nama_item: String(it.nama_item ?? ''),
          nominal: Math.max(0, Number(it.nominal || 0)),
          ikut_promo_gratis: Boolean(it.ikut_promo_gratis),
        }));
      return {
        id: String(entry.id || `paket-${pIdx + 1}`),
        nama: String(entry.nama ?? ''),
        deskripsi: String(entry.deskripsi ?? ''),
        aktif: entry.aktif !== false,
        items,
      };
    });
  return normalized.length > 0 ? normalized : buildDefaultPsbPaketList(fallbackSkema);
}

function readPsbPaketLocal(kodeUnit?: string): PsbPaketCustom[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const unitKey = kodeUnit ? `${PSB_PAKET_LOCAL_KEY}__${kodeUnit}` : '';
    const raw =
      (unitKey ? window.localStorage.getItem(unitKey) : null) ||
      window.localStorage.getItem(PSB_PAKET_LOCAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function calculateCustomPaket(paket: PsbPaketCustom, isPromoAktif: boolean) {
  let totalNormal = 0;
  let totalEfektif = 0;
  let hasPromoItem = false;

  const items = paket.items.map((it) => {
    const nominalNormal = Math.max(0, Number(it.nominal || 0));
    const isFreePromo = Boolean(isPromoAktif && it.ikut_promo_gratis);
    if (isFreePromo) hasPromoItem = true;
    const nominalBayar = isFreePromo ? 0 : nominalNormal;
    totalNormal += nominalNormal;
    totalEfektif += nominalBayar;
    return {
      ...it,
      nominalNormal,
      nominalBayar,
      isFreePromo,
    };
  });

  return { items, totalNormal, totalEfektif, hasPromoItem };
}

interface WilayahRow {
  Kelurahan: string;
  Kecamatan: string;
  Kabupaten: string;
  Provinsi: string;
  'Kode Pos': string | number;
}

export default function DaftarPublicForm({ unitKode = 'induk_putra' }: { unitKode?: string }) {
  const lockedUnit = normalizeUnitKode(unitKode) || 'induk_putra';
  const lockedUnitName = getUnitDisplayName(lockedUnit);
  const lockedUnitPsbLabel = getUnitPsbLabel(lockedUnit);
  const lockedUnitSlug = toUnitUrlSlug(lockedUnit);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loadingInit, setLoadingInit] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ open: boolean; variant: 'success' | 'error'; message: string }>({
    open: false,
    variant: 'success',
    message: '',
  });
  const [expandedPaketIds, setExpandedPaketIds] = useState<Record<string, boolean>>({});
  const [dbSisaKuotaPromo, setDbSisaKuotaPromo] = useState<number | null>(null);

  const [pengaturan, setPengaturan] = useState({
    nama_pesantren: PSB_PROFIL_PONDOK.namaResmi,
    alamat_lengkap: PSB_PROFIL_PONDOK.alamat,
    no_telepon: PSB_PROFIL_PONDOK.waAdminDefault,
    logo_url: '',
    rekening_bank: PSB_PROFIL_PONDOK.rekeningOfflinePdf.bank,
    rekening_nomor: PSB_PROFIL_PONDOK.rekeningOfflinePdf.nomor,
    rekening_atas_nama: PSB_PROFIL_PONDOK.rekeningOfflinePdf.atasNama,
  });
  const [skema, setSkema] = useState<SkemaPendaftaranConfig>(DEFAULT_SKEMA_PENDAFTARAN);
  const [paketList, setPaketList] = useState<PsbPaketCustom[]>(() =>
    buildDefaultPsbPaketList(DEFAULT_SKEMA_PENDAFTARAN)
  );
  const [profilPondok, setProfilPondok] = useState<ProfilPondokPsbConfig>(() =>
    buildDefaultProfilPondokForUnit(lockedUnit)
  );
  const [quotaUsed, setQuotaUsed] = useState(0);

  // Form Steps Data
  const [selectedPaketId, setSelectedPaketId] = useState<string>('reguler');
  const [todayIso, setTodayIso] = useState('');
  const [dynamicPsbInfo, setDynamicPsbInfo] = useState<{
    tahunPsb: number;
    tahunAjaranPsb: string;
  }>({ tahunPsb: 0, tahunAjaranPsb: '' });
  const [setujuKetentuan, setSetujuKetentuan] = useState(false);

  const [namaLengkap, setNamaLengkap] = useState('');
  const [nikCalon, setNikCalon] = useState('');
  const [jk, setJk] = useState<'L' | 'P'>(lockedUnit === 'az_zubaidah' ? 'P' : 'L');
  const [tempatLahir, setTempatLahir] = useState('');
  const [tglLahir, setTglLahir] = useState('');
  const [jenjangPendidikan, setJenjangPendidikan] = useState<string>(PSB_JENJANG_OPTIONS[0]);
  const [namaAyah, setNamaAyah] = useState('');
  const [namaIbu, setNamaIbu] = useState('');
  const [namaWali, setNamaWali] = useState('');
  const [noWaWali, setNoWaWali] = useState('');

  // Alamat Domisili (Wilayah Search + Manual Fallback)
  const [wilayahQuery, setWilayahQuery] = useState('');
  const [wilayahResults, setWilayahResults] = useState<WilayahRow[]>([]);
  const [alamatJalan, setAlamatJalan] = useState('');
  const [desa, setDesa] = useState('');
  const [kecamatan, setKecamatan] = useState('');
  const [kabupaten, setKabupaten] = useState('');
  const [provinsi, setProvinsi] = useState('');
  const [kodePos, setKodePos] = useState('');

  // Step 3: Pembayaran DP
  const [jenisBayar, setJenisBayar] = useState<'dp' | 'lunas'>('dp');
  const [dpNominal, setDpNominal] = useState<number>(MIN_DP_BOOKING);
  const [buktiFileLabel, setBuktiFileLabel] = useState('');
  const [buktiUrl, setBuktiUrl] = useState('');
  const [uploadingBukti, setUploadingBukti] = useState(false);
  const [catatanWali, setCatatanWali] = useState('');

  // Hasil Sukses
  const [submittedRecord, setSubmittedRecord] = useState<PsbPendaftaranRecord | null>(null);

  useEffect(() => {
    let active = true;
    const fetchKuotaTerpakai = async (fallbackRecords: PsbPendaftaranRecord[]): Promise<number> => {
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('get_psb_kuota_terpakai');
        if (!rpcError && rpcData !== null && rpcData !== undefined) {
          const parsed =
            typeof rpcData === 'number'
              ? rpcData
              : typeof rpcData === 'string' && rpcData.trim() !== ''
              ? Number(rpcData)
              : NaN;
          if (Number.isFinite(parsed) && parsed >= 0) {
            return parsed;
          }
        }
      } catch {
        // lanjut ke fallback query tabel psb_pendaftaran
      }

      try {
        const { data: rows, error: rowsErr } = await supabase
          .from('psb_pendaftaran')
          .select('id, status')
          .eq('kode_unit', lockedUnit);
        if (!rowsErr && Array.isArray(rows)) {
          return rows.filter((r) => {
            const st = String((r as { status?: string }).status || '').toLowerCase();
            return st !== 'dibatalkan' && st !== 'batal' && st !== 'ditolak';
          }).length;
        }
      } catch {
        // fallback ke records lokal jika tabel belum siap
      }

      return fallbackRecords.filter((r) => {
        const st = String(r.status || '').toLowerCase();
        return st !== 'dibatalkan' && st !== 'batal' && st !== 'ditolak';
      }).length;
    };

    const loadInit = async () => {
      const localExt = readExtendedLocal();
      const [setRes] = await Promise.all([
        supabase.from('pengaturan_aplikasi').select('*').eq('kode_unit', lockedUnit).maybeSingle(),
      ]);

      const usedCount = await fetchKuotaTerpakai([]);

      if (!active) return;

      const row = (setRes.data || {}) as Record<string, unknown>;
      if (typeof row.sisa_kuota_promo === 'number' && Number.isFinite(row.sisa_kuota_promo)) {
        setDbSisaKuotaPromo(Math.max(0, row.sisa_kuota_promo));
      }
      const mergedAturan = mergeAturanOperasional(
        row.aturan_operasional ?? localExt?.aturan_operasional
      );
      setSkema(mergedAturan.pendaftaran);
      const hasDbPaketCol = Object.prototype.hasOwnProperty.call(row, 'psb_paket_list');
      const rawPaketList = hasDbPaketCol ? row.psb_paket_list : readPsbPaketLocal(lockedUnit);
      const normalizedPakets = normalizePsbPaketList(rawPaketList, mergedAturan.pendaftaran);
      setPaketList(normalizedPakets);
      const firstActive = normalizedPakets.find((p) => p.aktif) || normalizedPakets[0];
      if (firstActive) {
        setSelectedPaketId((prev) =>
          normalizedPakets.some((p) => p.aktif && p.id === prev) ? prev : firstActive.id
        );
      }
      const rawAturanObj =
        (row.aturan_operasional && typeof row.aturan_operasional === 'object'
          ? (row.aturan_operasional as Record<string, unknown>)
          : undefined) ||
        (localExt?.aturan_operasional && typeof localExt.aturan_operasional === 'object'
          ? (localExt.aturan_operasional as unknown as Record<string, unknown>)
          : undefined);
      const unitProfilDefaults = buildDefaultProfilPondokForUnit(
        lockedUnit,
        typeof row.alamat_lengkap === 'string' ? row.alamat_lengkap : undefined,
        typeof row.nama_pengasuh === 'string' ? row.nama_pengasuh : undefined
      );
      setProfilPondok(mergeProfilPondokPsb(rawAturanObj?.profil_pondok, unitProfilDefaults));

      setTodayIso(getDynamicTodayIsoWib());
      setDynamicPsbInfo(getDynamicTahunPsbInfo());

      const rekNo = String(row.rekening_nomor || localExt?.rekening_nomor || '').trim();
      setPengaturan({
        nama_pesantren: String(row.nama_pesantren || PSB_PROFIL_PONDOK.namaResmi),
        alamat_lengkap: String(row.alamat_lengkap || PSB_PROFIL_PONDOK.alamat),
        no_telepon: String(row.no_telepon || PSB_PROFIL_PONDOK.waAdminDefault),
        logo_url: String(row.logo_url || ''),
        rekening_bank: rekNo
          ? String(row.rekening_bank || localExt?.rekening_bank || 'BSI')
          : PSB_PROFIL_PONDOK.rekeningOfflinePdf.bank,
        rekening_nomor: rekNo || PSB_PROFIL_PONDOK.rekeningOfflinePdf.nomor,
        rekening_atas_nama: rekNo
          ? String(row.rekening_atas_nama || localExt?.rekening_atas_nama || 'Pondok Pesantren An-Nur 1')
          : PSB_PROFIL_PONDOK.rekeningOfflinePdf.atasNama,
      });

      setQuotaUsed(usedCount);
      setLoadingInit(false);
    };

    const timer = setTimeout(() => {
      void loadInit();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [lockedUnit]);

  const tahunPsbAktif = Number(skema.tahun_psb || dynamicPsbInfo.tahunPsb || 0);
  const tahunAjaranPsbAktif = String(
    skema.tahun_ajaran_psb || dynamicPsbInfo.tahunAjaranPsb || '...'
  );

  const maxKuota = useMemo(() => {
    const raw = Number(skema.kuota_gratis_uang_pangkal);
    return Number.isFinite(raw) && raw > 0 ? raw : 100;
  }, [skema.kuota_gratis_uang_pangkal]);

  const skemaEfektif = useMemo(
    () => ({ ...skema, kuota_gratis_uang_pangkal: maxKuota }),
    [skema, maxKuota]
  );

  const sisaKuota = dbSisaKuotaPromo !== null ? Math.max(0, dbSisaKuotaPromo) : Math.max(0, maxKuota - quotaUsed);
  const isPromoAktif = sisaKuota > 0 && skema.promo_aktif !== false;
  const promoProgressPercent = useMemo(() => {
    if (sisaKuota <= 0) return 100;
    const cap = Math.max(sisaKuota, maxKuota > 0 && maxKuota <= 50 ? maxKuota : 40);
    return Math.min(96, Math.max(18, Math.round(((cap - sisaKuota) / cap) * 100)));
  }, [sisaKuota, maxKuota]);

  const activePaketList = useMemo(() => {
    const filtered = paketList.filter((p) => p.aktif);
    return filtered.length > 0 ? filtered : buildDefaultPsbPaketList(skemaEfektif);
  }, [paketList, skemaEfektif]);

  const selectedPaketObj = useMemo(
    () => activePaketList.find((p) => p.id === selectedPaketId) || activePaketList[0],
    [activePaketList, selectedPaketId]
  );

  const selectedBilling = useMemo(
    () => calculateCustomPaket(selectedPaketObj, isPromoAktif),
    [selectedPaketObj, isPromoAktif]
  );

  const selectedPaketNama = selectedPaketObj?.nama || 'Paket Reguler';
  const parsedDpInput = Number.isFinite(Number(dpNominal)) ? Number(dpNominal) : 0;
  const effectiveBayarNominal =
    jenisBayar === 'lunas' ? selectedBilling.totalEfektif : parsedDpInput;

  const copyText = (key: string, text: string, label?: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setToast({
      open: true,
      variant: 'success',
      message: label ? `${label} berhasil disalin` : 'Berhasil disalin',
    });
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleSearchWilayah = async (query: string) => {
    setWilayahQuery(query);
    if (query.trim().length < 2) {
      setWilayahResults([]);
      return;
    }
    const { data } = await supabase
      .from('wilayah_indonesia')
      .select('*')
      .or(
        `Kelurahan.ilike.%${query}%,Kecamatan.ilike.%${query}%,Kabupaten.ilike.%${query}%,Provinsi.ilike.%${query}%`
      )
      .limit(10);
    if (Array.isArray(data)) {
      setWilayahResults(data as WilayahRow[]);
    }
  };

  const handleSelectWilayah = (item: WilayahRow) => {
    const cleanDesa = normalizeTitleCaseFinal(item.Kelurahan || '');
    const cleanKec = normalizeTitleCaseFinal(item.Kecamatan || '');
    const cleanKab = normalizeTitleCaseFinal(item.Kabupaten || '');
    const cleanProv = normalizeTitleCaseFinal(item.Provinsi || '');
    setDesa(cleanDesa);
    setKecamatan(cleanKec);
    setKabupaten(cleanKab);
    setProvinsi(cleanProv);
    setKodePos(String(item['Kode Pos'] || ''));
    setWilayahQuery([cleanDesa, cleanKec, cleanKab].filter(Boolean).join(', '));
    setWilayahResults([]);
  };

  const handleUploadBukti = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingBukti(true);
    try {
      const { blob, dataUrl } = await compressBuktiTransfer(file);
      const fileName = `psb_dp_${Date.now()}.jpg`;
      let finalUrl = dataUrl;
      const { error } = await supabase.storage
        .from('kegiatan-foto')
        .upload(fileName, blob, { contentType: 'image/jpeg', upsert: true });
      if (!error) {
        const { data } = supabase.storage.from('kegiatan-foto').getPublicUrl(fileName);
        if (data?.publicUrl) finalUrl = data.publicUrl;
      }
      setBuktiUrl(finalUrl);
      setBuktiFileLabel(file.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses foto bukti transfer.');
    } finally {
      setUploadingBukti(false);
    }
  };

  const handleNextStep1 = () => {
    setErrorMsg(null);
    if (!setujuKetentuan) {
      setErrorMsg('Mohon centang persetujuan ketentuan Pondok & Wali Santri terlebih dahulu.');
      return;
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextStep2 = () => {
    setErrorMsg(null);
    if (!namaLengkap.trim()) {
      setErrorMsg('Nama lengkap calon santri wajib diisi.');
      return;
    }
    const nikDigits = nikCalon.replace(/[^0-9]/g, '');
    if (nikDigits.length !== 16) {
      setErrorMsg('NIK Santri wajib diisi tepat 16 digit sesuai Kartu Keluarga (KK).');
      return;
    }
    if (!tempatLahir.trim()) {
      setErrorMsg('Tempat lahir calon santri wajib diisi.');
      return;
    }
    if (!tglLahir.trim()) {
      setErrorMsg('Tanggal lahir calon santri wajib diisi.');
      return;
    }
    if (!namaWali.trim()) {
      setErrorMsg('Nama orang tua / wali santri wajib diisi.');
      return;
    }
    const cleanWa = normalizeWaNumber(noWaWali);
    if (cleanWa.length < 9) {
      setErrorMsg('Nomor HP / WhatsApp wali harus aktif dan valid (minimal 9 digit).');
      return;
    }
    if (!desa.trim() || !kecamatan.trim() || !kabupaten.trim()) {
      setErrorMsg(
        'Silakan pilih Desa/Kecamatan/Kabupaten dari pencarian wilayah (atau isi manual secara lengkap).'
      );
      return;
    }
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitPendaftaran = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (
      (jenisBayar === 'dp' && parsedDpInput < MIN_DP_BOOKING) ||
      effectiveBayarNominal < MIN_DP_BOOKING
    ) {
      setErrorMsg('Nominal DP minimal Rp 300.000');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!buktiUrl) {
      setErrorMsg('Mohon unggah foto/screenshot bukti transfer DP terlebih dahulu.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    const nikDigits = nikCalon.replace(/[^0-9]/g, '');
    if (nikDigits.length !== 16) {
      setSubmitting(false);
      setErrorMsg('NIK Santri wajib diisi tepat 16 digit sesuai Kartu Keluarga (KK).');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const cleanNamaSantri = normalizeTitleCaseFinal(namaLengkap);
    const cleanTempatLahir = normalizeTitleCaseFinal(tempatLahir);
    const cleanNamaWali = normalizeTitleCaseFinal(namaWali);
    const cleanNamaAyah = normalizeTitleCaseFinal(namaAyah) || cleanNamaWali;
    const cleanNamaIbu = normalizeTitleCaseFinal(namaIbu);
    const cleanAlamatJalan = normalizeTitleCaseFinal(alamatJalan);
    const cleanDesa = normalizeTitleCaseFinal(desa);
    const cleanKecamatan = normalizeTitleCaseFinal(kecamatan);
    const cleanKabupaten = normalizeTitleCaseFinal(kabupaten);
    const cleanProvinsi = normalizeTitleCaseFinal(provinsi);

    const rpcRes = await submitPsbPublicViaRpc({
      kode_unit: lockedUnit,
      tahun_psb: tahunPsbAktif,
      paket: selectedPaketNama as PsbPaket,
      kamar_rencana: '',
      rencana_tgl_masuk: todayIso,
      nama_lengkap: cleanNamaSantri,
      nik: nikDigits,
      jk,
      tempat_lahir: cleanTempatLahir,
      tgl_lahir: tglLahir || null,
      jenjang_pendidikan: jenjangPendidikan,
      nama_ayah: cleanNamaAyah,
      nama_ibu: cleanNamaIbu,
      nama_wali: cleanNamaWali,
      no_wa_wali: normalizeWaNumber(noWaWali),
      alamat_jalan: cleanAlamatJalan,
      desa: cleanDesa,
      kecamatan: cleanKecamatan,
      kabupaten: cleanKabupaten,
      provinsi: cleanProvinsi,
      kode_pos: kodePos.trim(),
      dapat_promo_pangkal: selectedBilling.hasPromoItem,
      total_biaya_awal: selectedBilling.totalEfektif,
      nominal_keringanan: 0,
      catatan_keringanan: '',
      total_biaya_akhir: selectedBilling.totalEfektif,
      dp_nominal: effectiveBayarNominal,
      bukti_dp_url: buktiUrl,
      metode_dp: 'transfer',
      catatan_wali: catatanWali.trim(),
      setuju_ketentuan: true,
    });

    if (rpcRes.error || !rpcRes.record) {
      setSubmitting(false);
      setErrorMsg(rpcRes.error || 'Gagal menyimpan pendaftaran. Silakan coba lagi.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const savedRec = rpcRes.record;
    if (typeof savedRec.sisa_kuota_promo_terbaru === 'number') {
      setDbSisaKuotaPromo(Math.max(0, savedRec.sisa_kuota_promo_terbaru));
    } else {
      setDbSisaKuotaPromo((prev) => (prev !== null ? Math.max(0, prev - 1) : prev));
    }
    setQuotaUsed((prev) => prev + 1);
    setSubmitting(false);
    setSubmittedRecord(savedRec);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (submittedRecord) {
    const waDigits = toWaMeDigits(pengaturan.no_telepon || PSB_PROFIL_PONDOK.waAdminDefault);
    const sisaEstimasi = Math.max(0, submittedRecord.total_biaya_akhir - submittedRecord.dp_nominal);
    const waText = encodeURIComponent(
      `Assalamu'alaikum Admin PSB ${pengaturan.nama_pesantren}.\nSaya wali santri telah mengirim pendaftaran online:\n` +
        `• No. Registrasi: ${submittedRecord.no_registrasi}\n` +
        `• Nama Calon Santri: ${submittedRecord.nama_lengkap}\n` +
        `• Paket: ${submittedRecord.paket}\n` +
        `• Transfer DP: ${formatRupiah(submittedRecord.dp_nominal)}\n` +
        `• Tanggal Daftar: ${submittedRecord.rencana_tgl_masuk}\n` +
        `Mohon konfirmasi bukti transfer kami. Terima kasih.`
    );

    return (
      <div className="min-h-screen bg-slate-50 pb-14">
        <PsbPublicHeader
          activePage="daftar"
          logoUrl={pengaturan.logo_url}
          namaPesantren={pengaturan.nama_pesantren}
          unitSubtitle={lockedUnitPsbLabel}
          daftarHref={`/daftar/${lockedUnitSlug}`}
        />

        <main className="max-w-2xl mx-auto px-4 pt-6 space-y-5">
          <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
            <div className="bg-emerald-800 text-white p-5 sm:p-6 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-white/15 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7 text-emerald-200" />
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold">
                Pendaftaran Berhasil Dikirim!
              </h2>
              <p className="text-xs text-emerald-100">
                Simpan Nomor Registrasi di bawah ini untuk memantau verifikasi DP dan status penerimaan.
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Nomor Registrasi Anda
                </p>
                <div className="mt-1 flex items-center justify-center gap-2">
                  <span className="text-2xl sm:text-3xl font-black tabular-nums tracking-wider text-emerald-950">
                    {submittedRecord.no_registrasi}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('reg', submittedRecord.no_registrasi, 'Nomor registrasi')}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-bold text-emerald-800 hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedKey === 'reg' ? 'Tersalin' : 'Salin'}
                  </button>
                </div>
                <span className="inline-block mt-2 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                  Status: Menunggu Verifikasi DP oleh Bendahara
                </span>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Asrama Tujuan</span>
                  <span className="font-bold text-slate-900 text-right">{lockedUnitPsbLabel}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Calon Santri</span>
                  <span className="font-bold text-slate-900 text-right">{submittedRecord.nama_lengkap}</span>
                </div>
                {submittedRecord.nik && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">NIK Santri</span>
                    <span className="font-semibold tabular-nums text-slate-800 text-right">
                      {submittedRecord.nik}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Nama Wali / No. WA</span>
                  <span className="font-semibold text-slate-800 text-right tabular-nums">
                    {submittedRecord.nama_wali} ({submittedRecord.no_wa_wali})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Paket Dipilih</span>
                  <span className="font-bold text-emerald-800 text-right">
                    {submittedRecord.paket}
                    {submittedRecord.dapat_promo_pangkal ? ' · Gratis Uang Pangkal' : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Total Biaya Paket</span>
                  <span className="tabular-nums font-bold text-slate-900">
                    {formatRupiah(submittedRecord.total_biaya_akhir)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Nominal DP Dikirim</span>
                  <span className="tabular-nums font-bold text-emerald-700">
                    {formatRupiah(submittedRecord.dp_nominal)}
                  </span>
                </div>
                <div className="flex justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="font-semibold text-slate-700">Estimasi Sisa Pelunasan</span>
                  <span className="tabular-nums font-extrabold text-slate-900">
                    {formatRupiah(sisaEstimasi)}
                  </span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 space-y-1.5">
                <p className="font-bold text-slate-900">Berkas Fisik Wajib Dibawa Saat Kedatangan:</p>
                <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                  {profilPondok.berkasFisikWajib.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={`https://wa.me/${waDigits}?text=${waText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  Konfirmasi ke WhatsApp Admin
                </a>
                <Link
                  href={`/cek-daftar?wa=${encodeURIComponent(submittedRecord.no_wa_wali)}&reg=${encodeURIComponent(submittedRecord.no_registrasi)}`}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <FileSearch className="w-4 h-4" />
                  Cek Status Pendaftaran
                </Link>
              </div>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedRecord(null);
                    setStep(1);
                    setNamaLengkap('');
                    setNikCalon('');
                    setTempatLahir('');
                    setTglLahir('');
                    setBuktiUrl('');
                    setBuktiFileLabel('');
                    setCatatanWali('');
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  + Daftarkan Anak Lainnya (Nomor WA Wali Boleh Sama)
                </button>
              </div>
            </div>
          </div>
        </main>
        <ToastNotification
          open={toast.open}
          variant={toast.variant}
          message={toast.message}
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PsbPublicHeader
        activePage="daftar"
        logoUrl={pengaturan.logo_url}
        namaPesantren={pengaturan.nama_pesantren}
        unitSubtitle={lockedUnitPsbLabel}
        daftarHref={`/daftar/${lockedUnitSlug}`}
      />

      <main className="max-w-4xl mx-auto px-3 sm:px-4 pt-3.5 sm:pt-5 space-y-3.5 sm:space-y-4">
        {/* Hero Ringkas + Banner Promo Gratis Uang Pangkal */}
        <section className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-800 text-white rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-xl font-extrabold tracking-tight leading-tight truncate">
              Pendaftaran {lockedUnitName}
            </h2>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white/15 text-emerald-100 text-[11px] font-bold tabular-nums whitespace-nowrap shrink-0">
              TA {tahunAjaranPsbAktif}
            </span>
          </div>

          <div className="bg-white/10 border border-amber-300/40 rounded-xl px-3.5 py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm sm:text-base font-extrabold tracking-tight leading-tight text-white">
                  {loadingInit
                    ? 'Memuat Promo...'
                    : isPromoAktif
                    ? 'Promo Gratis Uang Pangkal'
                    : 'Kuota Promo Telah Penuh'}
                </p>
                <p className="text-[11px] text-emerald-100/85 leading-snug">
                  {loadingInit
                    ? 'Mengecek ketersediaan kuota unit...'
                    : isPromoAktif
                    ? 'Kembali ke tarif normal setelah kuota habis.'
                    : 'Pendaftaran tetap dibuka dengan tarif normal.'}
                </p>
              </div>
              {!loadingInit && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold tabular-nums whitespace-nowrap shrink-0 shadow-xs ${
                    isPromoAktif
                      ? 'bg-gradient-to-r from-amber-300 to-amber-400 text-amber-950'
                      : 'bg-white/15 text-emerald-100 border border-white/25'
                  }`}
                >
                  {isPromoAktif ? (
                    <>
                      <span aria-hidden="true">🔥</span>
                      Sisa {sisaKuota} Kuota
                    </>
                  ) : (
                    'Kuota Habis'
                  )}
                </span>
              )}
            </div>
            <div className="w-full h-2 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 transition-all duration-500"
                style={{ width: loadingInit ? '35%' : `${promoProgressPercent}%` }}
              />
            </div>
          </div>
        </section>

        {/* Stepper 3 Langkah (1 Baris Compact) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-2">
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { n: 1 as const, label: '1. Paket' },
              { n: 2 as const, label: '2. Data' },
              { n: 3 as const, label: '3. Bayar' },
            ].map((item) => {
              const isCurrent = step === item.n;
              const isDone = step > item.n;
              return (
                <button
                  key={item.n}
                  type="button"
                  onClick={() => {
                    if (item.n < step) setStep(item.n);
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-bold text-center border whitespace-nowrap transition-colors ${
                    isCurrent
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : isDone
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-pointer'
                      : 'bg-slate-50 text-slate-400 border-slate-200 cursor-default'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-3 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {/* LANGKAH 1: PILIH PAKET (REGULER / VIP) & SYARAT */}
        {step === 1 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-700" />
                Pilih Paket Pendaftaran
              </h3>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                Min. DP {formatRupiah(MIN_DP_BOOKING)}
              </span>
            </div>

            {loadingInit ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="h-36 rounded-xl bg-slate-100 animate-pulse" />
                <div className="h-36 rounded-xl bg-slate-100 animate-pulse" />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activePaketList.map((opt) => {
                  const active = selectedPaketObj?.id === opt.id;
                  const calc = calculateCustomPaket(opt, isPromoAktif);
                  const isExpanded = Boolean(expandedPaketIds[opt.id]);
                  return (
                    <div
                      key={opt.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedPaketId(opt.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedPaketId(opt.id);
                        }
                      }}
                      className={`text-left rounded-2xl border-2 p-4 transition-all cursor-pointer flex flex-col gap-2.5 ${
                        active
                          ? 'border-emerald-700 bg-emerald-50/40 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-emerald-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm sm:text-base font-extrabold text-slate-900">
                              {opt.nama}
                            </p>
                            {calc.hasPromoItem && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold whitespace-nowrap">
                                Gratis Uang Pangkal
                              </span>
                            )}
                          </div>
                          {opt.deskripsi && (
                            <p className="text-[11px] text-slate-500">{opt.deskripsi}</p>
                          )}
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 whitespace-nowrap ${
                            active
                              ? 'bg-emerald-700 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {active ? 'Dipilih' : 'Pilih'}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 pt-1">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Total Biaya
                          </p>
                          <p className="text-xl sm:text-2xl font-black tabular-nums text-emerald-800 leading-tight">
                            {formatRupiah(calc.totalEfektif)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedPaketIds((prev) => ({
                              ...prev,
                              [opt.id]: !prev[opt.id],
                            }));
                          }}
                          className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-emerald-100/70 cursor-pointer whitespace-nowrap"
                        >
                          {isExpanded ? 'Sembunyikan rincian' : 'Lihat rincian'}
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-slate-200/80 pt-2.5 space-y-1 text-xs">
                          {calc.items.map((it) => (
                            <div key={it.id} className="flex items-center justify-between gap-2">
                              <span className="text-slate-600">{it.nama_item}</span>
                              {it.isFreePromo ? (
                                <span className="tabular-nums text-right">
                                  <span className="line-through text-slate-400 mr-1.5 text-[11px]">
                                    {formatRupiah(it.nominalNormal)}
                                  </span>
                                  <span className="font-bold text-emerald-700">Rp 0</span>
                                </span>
                              ) : (
                                <span className="tabular-nums font-semibold text-slate-800">
                                  {formatRupiah(it.nominalBayar)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 flex items-center gap-2.5">
              <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Booking cukup transfer DP minimal <strong className="tabular-nums text-slate-900">{formatRupiah(MIN_DP_BOOKING)}</strong>. Sisa pembayaran dapat dilunasi menyusul saat sowan.
              </p>
            </div>

            {/* Accordion Profil Pondok diletakkan rapi di bawah kartu paket agar paket langsung terlihat di layar pertama */}
            <PsbPondokInfoCard profil={profilPondok} />

            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 sm:p-4 space-y-2.5 text-xs text-amber-950">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                Ketentuan Santri &amp; Wali
              </p>
              <ul className="list-disc list-inside space-y-1 text-[11px] leading-snug">
                {profilPondok.ketentuanWali.map((item, idx) => (
                  <li key={`${idx}-${item}`}>{item}</li>
                ))}
              </ul>
              <p className="text-[11px] text-amber-900/90 pt-0.5">
                Membawa berkas fisik lengkap saat sowan (lihat tab <strong>Berkas</strong> di atas).
              </p>
              <label className="flex items-start gap-2.5 pt-1.5 border-t border-amber-200/70 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={setujuKetentuan}
                  onChange={(e) => setSetujuKetentuan(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-700 shrink-0"
                />
                <span className="font-bold text-slate-900 leading-snug">
                  Saya telah membaca Profil Pondok, ketentuan wali, dan rincian biaya serta bersedia mematuhinya.
                </span>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleNextStep1}
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                Lanjut Isi Data Santri
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 2: DATA ESENSIAL CALON SANTRI & WALI */}
        {step === 2 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xs">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-700" />
                Langkah 2: Data Calon Santri &amp; Wali
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Mohon isi data calon santri dengan benar sesuai Kartu Keluarga atau Akta Kelahiran.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-4 text-xs">
              <div className="col-span-2">
                <label htmlFor="nama_lengkap" className="block font-bold text-slate-700 mb-1.5">
                  Nama Lengkap Calon Santri *
                </label>
                <input
                  id="nama_lengkap"
                  type="text"
                  autoCapitalize="words"
                  placeholder="Sesuai Akta Kelahiran / Ijazah"
                  value={namaLengkap}
                  onChange={(e) => setNamaLengkap(toTitleCase(e.target.value))}
                  onBlur={() => setNamaLengkap((prev) => normalizeTitleCaseFinal(prev))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div className="col-span-2">
                <label htmlFor="nik_calon" className="block font-bold text-slate-700 mb-1.5">
                  NIK Santri *
                </label>
                <input
                  id="nik_calon"
                  type="text"
                  inputMode="numeric"
                  maxLength={16}
                  placeholder="Masukkan 16 digit NIK santri"
                  value={nikCalon}
                  onChange={(e) => setNikCalon(e.target.value.replace(/[^0-9]/g, '').slice(0, 16))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm tabular-nums"
                />
                <div className="flex items-center justify-between gap-2 mt-1">
                  <p className="text-[11px] text-slate-500">Sesuai Kartu Keluarga (KK)</p>
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${
                      nikCalon.length === 16 ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {nikCalon.length}/16 digit
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="jk" className="block font-bold text-slate-700 mb-1.5">
                  Jenis Kelamin *
                </label>
                <CustomDropdown
                  id="jk"
                  value={jk}
                  onChange={(val) => setJk(val === 'P' ? 'P' : 'L')}
                  options={[
                    { value: 'L', label: 'Laki-laki (Putra)' },
                    { value: 'P', label: 'Perempuan (Putri)' },
                  ]}
                  size="md"
                />
              </div>

              <div>
                <label htmlFor="jenjang" className="block font-bold text-slate-700 mb-1.5">
                  Jenjang Pendidikan *
                </label>
                <CustomDropdown
                  id="jenjang"
                  value={jenjangPendidikan}
                  onChange={(val) => setJenjangPendidikan(val)}
                  options={PSB_JENJANG_OPTIONS.map((j) => ({ value: j, label: j }))}
                  size="md"
                />
              </div>

              <div>
                <label htmlFor="tempat_lahir" className="block font-bold text-slate-700 mb-1.5">
                  Tempat Lahir *
                </label>
                <input
                  id="tempat_lahir"
                  type="text"
                  autoCapitalize="words"
                  placeholder="Contoh: Malang"
                  value={tempatLahir}
                  onChange={(e) => setTempatLahir(toTitleCase(e.target.value))}
                  onBlur={() => setTempatLahir((prev) => normalizeTitleCaseFinal(prev))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Tanggal Lahir *
                </label>
                <CustomDatePicker
                  value={tglLahir}
                  onChange={setTglLahir}
                  placeholder="Pilih tanggal"
                  clearable
                  size="md"
                  align="right"
                  className="w-full"
                />
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label htmlFor="nama_wali" className="block font-bold text-slate-700 mb-1.5">
                  Nama Lengkap Orang Tua / Wali *
                </label>
                <input
                  id="nama_wali"
                  type="text"
                  autoCapitalize="words"
                  placeholder="Nama Ayah / Ibu / Wali"
                  value={namaWali}
                  onChange={(e) => setNamaWali(toTitleCase(e.target.value))}
                  onBlur={() => setNamaWali((prev) => normalizeTitleCaseFinal(prev))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label htmlFor="no_wa_wali" className="block font-bold text-slate-700 mb-1.5">
                  No. HP / WhatsApp Wali Aktif *
                </label>
                <input
                  id="no_wa_wali"
                  type="tel"
                  inputMode="tel"
                  placeholder="Contoh: 081234567890"
                  value={noWaWali}
                  onChange={(e) => setNoWaWali(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm tabular-nums"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Dipakai untuk cek status. 1 nomor WA boleh untuk &gt;1 anak.
                </p>
              </div>

              <div>
                <label htmlFor="nama_ayah" className="block font-semibold text-slate-700 mb-1.5">
                  Nama Ayah
                </label>
                <input
                  id="nama_ayah"
                  type="text"
                  autoCapitalize="words"
                  placeholder="Nama Ayah"
                  value={namaAyah}
                  onChange={(e) => setNamaAyah(toTitleCase(e.target.value))}
                  onBlur={() => setNamaAyah((prev) => normalizeTitleCaseFinal(prev))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div>
                <label htmlFor="nama_ibu" className="block font-semibold text-slate-700 mb-1.5">
                  Nama Ibu
                </label>
                <input
                  id="nama_ibu"
                  type="text"
                  autoCapitalize="words"
                  placeholder="Nama Ibu"
                  value={namaIbu}
                  onChange={(e) => setNamaIbu(toTitleCase(e.target.value))}
                  onBlur={() => setNamaIbu((prev) => normalizeTitleCaseFinal(prev))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>
            </div>

            {/* Pencarian Alamat Wilayah */}
            <div className="border-t border-slate-200 pt-4 space-y-3 text-xs">
              <p className="font-bold text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-700" />
                Alamat Domisili Calon Santri *
              </p>

              <div className="relative">
                <label htmlFor="cari_wilayah" className="block font-semibold text-slate-700 mb-1">
                  Cari Cepat Desa / Kelurahan / Kecamatan
                </label>
                <input
                  id="cari_wilayah"
                  type="text"
                  placeholder="Ketik minimal 2 huruf, misal: Bululawang / Krebet..."
                  value={wilayahQuery}
                  onChange={(e) => void handleSearchWilayah(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
                {wilayahResults.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto">
                    {wilayahResults.map((w, idx) => (
                      <button
                        key={`${w.Kelurahan}-${w.Kecamatan}-${idx}`}
                        type="button"
                        onClick={() => handleSelectWilayah(w)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50 border-b border-slate-100 last:border-0 text-xs cursor-pointer"
                      >
                        <span className="font-bold text-slate-900">
                          {normalizeTitleCaseFinal(w.Kelurahan)}
                        </span>
                        , Kec. {normalizeTitleCaseFinal(w.Kecamatan)},{' '}
                        {normalizeTitleCaseFinal(w.Kabupaten)}, {normalizeTitleCaseFinal(w.Provinsi)}{' '}
                        (<span className="tabular-nums text-emerald-700">{w['Kode Pos']}</span>)
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="desa_input" className="block font-semibold text-slate-600 mb-1">
                    Desa / Kelurahan *
                  </label>
                  <input
                    id="desa_input"
                    type="text"
                    autoCapitalize="words"
                    value={desa}
                    onChange={(e) => setDesa(toTitleCase(e.target.value))}
                    onBlur={() => setDesa((prev) => normalizeTitleCaseFinal(prev))}
                    placeholder="Desa/Kelurahan"
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="kec_input" className="block font-semibold text-slate-600 mb-1">
                    Kecamatan *
                  </label>
                  <input
                    id="kec_input"
                    type="text"
                    autoCapitalize="words"
                    value={kecamatan}
                    onChange={(e) => setKecamatan(toTitleCase(e.target.value))}
                    onBlur={() => setKecamatan((prev) => normalizeTitleCaseFinal(prev))}
                    placeholder="Kecamatan"
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="kab_input" className="block font-semibold text-slate-600 mb-1">
                    Kabupaten / Kota *
                  </label>
                  <input
                    id="kab_input"
                    type="text"
                    autoCapitalize="words"
                    value={kabupaten}
                    onChange={(e) => setKabupaten(toTitleCase(e.target.value))}
                    onBlur={() => setKabupaten((prev) => normalizeTitleCaseFinal(prev))}
                    placeholder="Kabupaten/Kota"
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="pos_input" className="block font-semibold text-slate-600 mb-1">
                    Kode Pos
                  </label>
                  <input
                    id="pos_input"
                    type="text"
                    inputMode="numeric"
                    value={kodePos}
                    onChange={(e) => setKodePos(e.target.value)}
                    placeholder="65171"
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="alamat_jalan" className="block font-semibold text-slate-700 mb-1">
                  Detail Jalan / Dusun / RT-RW (Opsional)
                </label>
                <input
                  id="alamat_jalan"
                  type="text"
                  autoCapitalize="words"
                  placeholder="Contoh: Dusun Krajan RT 02 RW 01 No. 15"
                  value={alamatJalan}
                  onChange={(e) => setAlamatJalan(toTitleCase(e.target.value))}
                  onBlur={() => setAlamatJalan((prev) => normalizeTitleCaseFinal(prev))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-between gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali
              </button>
              <button
                type="button"
                onClick={handleNextStep2}
                className="min-h-[44px] px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                Lanjut ke Pembayaran DP
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 3: TRANSFER DP & UPLOAD BUKTI */}
        {step === 3 && (
          <form
            noValidate
            onSubmit={handleSubmitPendaftaran}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xs"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-700" />
                Langkah 3: Transfer DP &amp; Unggah Bukti Pembayaran
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Transfer DP minimal {formatRupiah(MIN_DP_BOOKING)} ke rekening resmi pondok di bawah ini, lalu unggah foto/screenshot bukti transfernya.
              </p>
            </div>

            {/* Rekening Transfer Resmi */}
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Rekening Resmi Pendaftaran Pondok
                </p>
                <p className="text-sm font-bold text-slate-900">{pengaturan.rekening_bank}</p>
                <p className="text-xl font-black font-mono text-emerald-950 tracking-wide">
                  {pengaturan.rekening_nomor}
                </p>
                <p className="text-xs font-semibold text-slate-700">
                  a.n. {pengaturan.rekening_atas_nama}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('rek', pengaturan.rekening_nomor, 'Nomor rekening')}
                className="min-h-[40px] px-4 py-2 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-xl text-xs font-bold text-emerald-900 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedKey === 'rek' ? 'No. Rekening Tersalin!' : 'Salin No. Rekening'}
              </button>
            </div>

            {/* Pilihan Nominal Bayar */}
            <div className="space-y-2.5 text-xs">
              <p className="font-bold text-slate-800">Pilih Jumlah Transfer Sekarang:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setJenisBayar('dp');
                    setDpNominal(MIN_DP_BOOKING);
                  }}
                  className={`p-3.5 rounded-xl border-2 text-left cursor-pointer ${
                    jenisBayar === 'dp'
                      ? 'border-emerald-700 bg-emerald-50/50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <p className="font-bold text-slate-900">Booking DP (Minimal Rp 300.000)</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Sisa tagihan ({formatRupiah(Math.max(0, selectedBilling.totalEfektif - MIN_DP_BOOKING))}) dilunasi saat santri datang/sowan.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setJenisBayar('lunas');
                    setDpNominal(selectedBilling.totalEfektif);
                  }}
                  className={`p-3.5 rounded-xl border-2 text-left cursor-pointer ${
                    jenisBayar === 'lunas'
                      ? 'border-emerald-700 bg-emerald-50/50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <p className="font-bold text-slate-900">
                    Langsung Lunas ({formatRupiah(selectedBilling.totalEfektif)})
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Sudah termasuk rincian {selectedPaketNama}.
                  </p>
                </button>
              </div>

              {jenisBayar === 'dp' && (
                <div>
                  <label htmlFor="dp_nominal_input" className="block font-bold text-slate-700 mb-1">
                    Nominal yang Ditransfer (Rp, minimal 300.000)
                  </label>
                  <input
                    id="dp_nominal_input"
                    type="number"
                    min={MIN_DP_BOOKING}
                    step={10000}
                    value={dpNominal === 0 ? '' : dpNominal}
                    onChange={(e) => setDpNominal(e.target.value === '' ? 0 : Number(e.target.value))}
                    className={`w-full sm:w-64 px-3 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-sm ${
                      parsedDpInput < MIN_DP_BOOKING ? 'border-rose-400 text-rose-800' : 'border-slate-300'
                    }`}
                  />
                  {parsedDpInput < MIN_DP_BOOKING && (
                    <p className="text-[11px] font-bold text-rose-700 mt-1">
                      Nominal DP minimal Rp 300.000
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Upload Bukti Transfer */}
            <div className="space-y-2 text-xs">
              <label htmlFor="upload_bukti_dp" className="block font-bold text-slate-800">
                Unggah Foto Bukti Transfer *
              </label>
              <label
                htmlFor="upload_bukti_dp"
                className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-emerald-600 rounded-xl p-5 bg-slate-50 cursor-pointer transition-colors text-center"
              >
                <Upload className="w-6 h-6 text-emerald-700 mb-1.5" />
                <span className="font-bold text-slate-800">
                  {uploadingBukti
                    ? 'Mengunggah foto...'
                    : buktiFileLabel
                    ? `Terpilih: ${buktiFileLabel}`
                    : 'Unggah Foto / Pilih File'}
                </span>
                <input
                  id="upload_bukti_dp"
                  type="file"
                  accept="image/*"
                  onChange={handleUploadBukti}
                  className="sr-only"
                />
              </label>

              {buktiUrl && (
                <div className="border border-slate-200 rounded-xl p-3 bg-white flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={buktiUrl}
                    alt="Pratinjau Bukti Transfer"
                    className="w-20 h-20 object-cover rounded-lg border border-slate-200 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="text-xs">
                    <p className="font-bold text-emerald-800">Bukti transfer siap dikirim</p>
                    <p className="text-[11px] text-slate-500">
                      Pastikan tanggal &amp; nominal transfer terbaca jelas oleh Bendahara.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="catatan_wali" className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Tambahan untuk Pengurus (Opsional)
              </label>
              <input
                id="catatan_wali"
                type="text"
                placeholder="Misal: Akan mengantar hari Ahad pagi / pengajuan keringanan dsb."
                value={catatanWali}
                onChange={(e) => setCatatanWali(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm"
              />
            </div>

            {/* Ringkasan Final (1 Baris = 1 Data) */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2">
              <p className="font-bold text-slate-900">Ringkasan Pendaftaran</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 whitespace-nowrap shrink-0">Calon Santri</span>
                  <span className="font-bold text-slate-900 text-right truncate">
                    {normalizeTitleCaseFinal(namaLengkap) || '-'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 whitespace-nowrap shrink-0">Paket</span>
                  <span className="font-semibold text-slate-800 text-right truncate">
                    {selectedPaketNama}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 whitespace-nowrap shrink-0">Asal Daerah</span>
                  <span className="font-semibold text-slate-800 text-right truncate">
                    {[normalizeTitleCaseFinal(desa), normalizeTitleCaseFinal(kabupaten)]
                      .filter(Boolean)
                      .join(', ') || '-'}
                  </span>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-2 space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 whitespace-nowrap shrink-0">Total Biaya</span>
                  <span className="font-semibold tabular-nums text-slate-900 text-right whitespace-nowrap">
                    {formatRupiah(selectedBilling.totalEfektif)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-700 font-semibold whitespace-nowrap shrink-0">
                    {jenisBayar === 'lunas' ? 'Transfer Sekarang (Lunas)' : 'Transfer Sekarang (DP)'}
                  </span>
                  <span className="font-bold tabular-nums text-emerald-700 text-right whitespace-nowrap">
                    {formatRupiah(effectiveBayarNominal)}
                  </span>
                </div>
                {jenisBayar === 'dp' && (
                  <div className="pt-0.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 whitespace-nowrap shrink-0">Sisa Pelunasan</span>
                      <span className="font-semibold tabular-nums text-slate-900 text-right whitespace-nowrap">
                        {formatRupiah(Math.max(0, selectedBilling.totalEfektif - effectiveBayarNominal))}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 text-right">
                      Dilunasi saat sowan / kedatangan ke pondok.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-3 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-between gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali
              </button>
              <button
                type="submit"
                disabled={submitting || uploadingBukti}
                className="min-h-[44px] px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? 'Mengirim Pendaftaran...' : 'Kirim Pendaftaran Sekarang'}
              </button>
            </div>
          </form>
        )}

        {/* Footer link cek daftar */}
        <div className="text-center text-xs text-slate-500">
          Sudah pernah mendaftar?{' '}
          <Link href="/cek-daftar" className="font-bold text-emerald-700 hover:underline inline-flex items-center gap-1">
            <FileSearch className="w-3.5 h-3.5" />
            Cek Status &amp; Sisa Tagihan di sini
          </Link>
        </div>
      </main>
      <ToastNotification
        open={toast.open}
        variant={toast.variant}
        message={toast.message}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}

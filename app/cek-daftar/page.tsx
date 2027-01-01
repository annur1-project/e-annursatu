'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BedDouble,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileSearch,
  Info,
  MessageCircle,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { ToastNotification } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { formatRupiah } from '@/lib/laporan';
import {
  compressBuktiTransfer,
  computePsbSisaTagihan,
  downloadPsbCicilanNotaPng,
  fetchPsbCicilanForGuardian,
  fetchPsbRecords,
  groupCicilanByPsbId,
  matchPsbRecordsForGuardian,
  PSB_CICILAN_STATUS_META,
  PSB_PROFIL_PONDOK,
  PSB_STATUS_META,
  submitPsbCicilanViaRpc,
  toTitleCase,
  toWaMeDigits,
  type PsbCicilanRecord,
  type PsbPendaftaranRecord,
} from '@/lib/psb';
import { getDynamicTahunPsbInfo } from '@/lib/pengaturan';
import { getUnitDisplayName } from '@/lib/unit';
import { PsbPublicHeader } from '@/components/PsbPondokInfo';

interface UnitPengaturanInfo {
  kode_unit: string;
  nama_pesantren: string;
  alamat_lengkap: string;
  no_telepon: string;
  email: string;
  logo_url: string;
  logo_watermark_url: string;
  stempel_url: string;
  nama_bendahara: string;
  ttd_bendahara_url: string;
  rekening_bank: string;
  rekening_nomor: string;
  rekening_atas_nama: string;
}

function mapUnitPengaturanRow(kodeUnit: string, row: Record<string, unknown>): UnitPengaturanInfo {
  const rekNo = String(row.rekening_nomor || '').trim();
  return {
    kode_unit: kodeUnit,
    nama_pesantren: String(row.nama_pesantren || getUnitDisplayName(kodeUnit)),
    alamat_lengkap: String(row.alamat_lengkap || PSB_PROFIL_PONDOK.alamat),
    no_telepon: String(row.no_telepon || PSB_PROFIL_PONDOK.waAdminDefault),
    email: String(row.email || ''),
    logo_url: String(row.logo_url || ''),
    logo_watermark_url: String(row.logo_watermark_url || ''),
    stempel_url: String(row.stempel_url || ''),
    nama_bendahara: String(row.nama_bendahara || 'Bendahara PSB'),
    ttd_bendahara_url: String(row.ttd_bendahara_url || ''),
    rekening_bank: String(row.rekening_bank || '').trim(),
    rekening_nomor: rekNo,
    rekening_atas_nama: String(row.rekening_atas_nama || '').trim(),
  };
}

function CekDaftarInner() {
  const searchParams = useSearchParams();
  const initialWa = searchParams.get('wa') || '';
  const initialReg = searchParams.get('reg') || '';

  const [noWa, setNoWa] = useState(initialWa);
  const [noReg, setNoReg] = useState(initialReg);
  const [allRecords, setAllRecords] = useState<PsbPendaftaranRecord[]>([]);
  const [results, setResults] = useState<PsbPendaftaranRecord[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(true);
  const [exampleNoReg, setExampleNoReg] = useState('PSB-XX-001');
  const [pengaturan, setPengaturan] = useState({
    nama_pesantren: PSB_PROFIL_PONDOK.namaResmi,
    alamat_lengkap: PSB_PROFIL_PONDOK.alamat,
    no_telepon: PSB_PROFIL_PONDOK.waAdminDefault,
    logo_url: '',
  });
  const [unitPengaturanMap, setUnitPengaturanMap] = useState<Record<string, UnitPengaturanInfo>>({});
  const [cicilanByPsbId, setCicilanByPsbId] = useState<Record<string, PsbCicilanRecord[]>>({});
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // State form cicilan / pelunasan aktif
  const [activeCicilanPsbId, setActiveCicilanPsbId] = useState<string | null>(null);
  const [cicilanMode, setCicilanMode] = useState<'lunas' | 'sebagian'>('lunas');
  const [cicilanNominal, setCicilanNominal] = useState<string>('');
  const [cicilanBuktiUrl, setCicilanBuktiUrl] = useState('');
  const [cicilanBuktiName, setCicilanBuktiName] = useState('');
  const [cicilanCatatan, setCicilanCatatan] = useState('');
  const [uploadingBukti, setUploadingBukti] = useState(false);
  const [submittingCicilan, setSubmittingCicilan] = useState(false);
  const [downloadingNotaId, setDownloadingNotaId] = useState<string | null>(null);

  const loadUnitMetaAndCicilan = async (
    matched: PsbPendaftaranRecord[],
    waQuery: string,
    regQuery: string
  ) => {
    const uniqueUnits = Array.from(
      new Set(matched.map((r) => String(r.kode_unit || '').trim()).filter(Boolean))
    );
    const psbIds = matched.map((r) => r.id);

    const [unitSetRes, cicilanRes] = await Promise.all([
      uniqueUnits.length > 0
        ? supabase.from('pengaturan_aplikasi').select('*').in('kode_unit', uniqueUnits)
        : Promise.resolve({ data: [], error: null }),
      matched.length > 0
        ? fetchPsbCicilanForGuardian(waQuery, regQuery, psbIds)
        : Promise.resolve({ records: [], tableMissing: false }),
    ]);

    const nextMap: Record<string, UnitPengaturanInfo> = {};
    const rows = Array.isArray(unitSetRes.data) ? (unitSetRes.data as Array<Record<string, unknown>>) : [];
    for (const row of rows) {
      const unitKey = String(row.kode_unit || '').trim();
      if (!unitKey) continue;
      nextMap[unitKey] = mapUnitPengaturanRow(unitKey, row);
    }
    setUnitPengaturanMap(nextMap);
    setCicilanByPsbId(groupCicilanByPsbId(cicilanRes.records));
  };

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      const [setRes, psbRes] = await Promise.all([
        supabase
          .from('pengaturan_aplikasi')
          .select('*')
          .eq('kode_unit', 'induk_putra')
          .limit(1)
          .maybeSingle(),
        fetchPsbRecords(),
      ]);
      if (!active) return;

      const row = (setRes.data || {}) as Record<string, unknown>;
      setPengaturan({
        nama_pesantren: String(row.nama_pesantren || PSB_PROFIL_PONDOK.namaResmi),
        alamat_lengkap: String(row.alamat_lengkap || PSB_PROFIL_PONDOK.alamat),
        no_telepon: String(row.no_telepon || PSB_PROFIL_PONDOK.waAdminDefault),
        logo_url: String(row.logo_url || ''),
      });
      setAllRecords(psbRes.records);

      if (initialWa) {
        const matched = matchPsbRecordsForGuardian(psbRes.records, initialWa, initialReg);
        setResults(matched);
        setHasSearched(true);
        await loadUnitMetaAndCicilan(matched, initialWa, initialReg);
      }
      if (active) setLoading(false);
    };

    const timer = setTimeout(() => {
      const psbInfo = getDynamicTahunPsbInfo();
      setExampleNoReg(`PSB-${String(psbInfo.tahunPsb).slice(-2)}-001`);
      void loadData();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [initialWa, initialReg]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setActiveCicilanPsbId(null);
    const { records } = await fetchPsbRecords();
    setAllRecords(records);
    const matched = matchPsbRecordsForGuardian(records, noWa, noReg);
    setResults(matched);
    await loadUnitMetaAndCicilan(matched, noWa, noReg);
    setHasSearched(true);
    setLoading(false);
  };

  const openCicilanForm = (rec: PsbPendaftaranRecord, sisaTagihan: number) => {
    if (activeCicilanPsbId === rec.id) {
      setActiveCicilanPsbId(null);
      return;
    }
    setActiveCicilanPsbId(rec.id);
    setCicilanMode('lunas');
    setCicilanNominal(String(sisaTagihan));
    setCicilanBuktiUrl('');
    setCicilanBuktiName('');
    setCicilanCatatan('');
  };

  const handleUploadBuktiCicilan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBukti(true);
    try {
      const { blob, dataUrl } = await compressBuktiTransfer(file);
      const fileName = `psb_cicilan_${Date.now()}.jpg`;
      let finalUrl = dataUrl;
      const { error } = await supabase.storage
        .from('kegiatan-foto')
        .upload(fileName, blob, { contentType: 'image/jpeg', upsert: true });
      if (!error) {
        const { data } = supabase.storage.from('kegiatan-foto').getPublicUrl(fileName);
        if (data?.publicUrl) finalUrl = data.publicUrl;
      }
      setCicilanBuktiUrl(finalUrl);
      setCicilanBuktiName(file.name);
      setToast({ type: 'success', msg: 'Foto bukti transfer berhasil diunggah.' });
    } catch (err) {
      setToast({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memproses foto bukti transfer.',
      });
    } finally {
      setUploadingBukti(false);
    }
  };

  const handleSubmitCicilan = async (
    e: React.FormEvent,
    rec: PsbPendaftaranRecord,
    sisaTagihan: number
  ) => {
    e.preventDefault();
    const numericNominal = Math.round(Number(cicilanNominal.replace(/[^0-9]/g, '')));
    if (!Number.isFinite(numericNominal) || numericNominal <= 0) {
      setToast({ type: 'error', msg: 'Nominal cicilan harus lebih besar dari Rp 0.' });
      return;
    }
    if (numericNominal > sisaTagihan) {
      setToast({
        type: 'error',
        msg: `Nominal cicilan tidak boleh melebihi sisa tagihan (${formatRupiah(sisaTagihan)}).`,
      });
      return;
    }
    if (!cicilanBuktiUrl) {
      setToast({ type: 'error', msg: 'Silakan unggah foto / screenshot bukti transfer terlebih dahulu.' });
      return;
    }
    if (!rec.kode_unit) {
      setToast({ type: 'error', msg: 'Kode unit pendaftaran tidak valid. Hubungi admin.' });
      return;
    }

    setSubmittingCicilan(true);
    const { record, error } = await submitPsbCicilanViaRpc({
      psb_id: rec.id,
      kode_unit: rec.kode_unit,
      no_registrasi: rec.no_registrasi,
      no_wa_wali: noWa || rec.no_wa_wali,
      nominal: numericNominal,
      bukti_url: cicilanBuktiUrl,
      catatan_wali: cicilanCatatan,
    });
    setSubmittingCicilan(false);

    if (error || !record) {
      setToast({ type: 'error', msg: error || 'Gagal mengirim bukti cicilan.' });
      return;
    }

    setCicilanByPsbId((prev) => ({
      ...prev,
      [rec.id]: [record, ...(prev[rec.id] || []).filter((c) => c.id !== record.id)],
    }));
    setActiveCicilanPsbId(null);
    setCicilanBuktiUrl('');
    setCicilanBuktiName('');
    setCicilanCatatan('');
    setToast({
      type: 'success',
      msg: 'Bukti cicilan berhasil dikirim! Menunggu verifikasi admin unit.',
    });
  };

  const handleCopyRekening = (nomor: string) => {
    if (!nomor) return;
    navigator.clipboard?.writeText(nomor);
    setToast({ type: 'success', msg: 'Nomor rekening unit berhasil disalin.' });
  };

  const handleDownloadNota = async (
    cicilan: PsbCicilanRecord,
    rec: PsbPendaftaranRecord,
    unitInfo?: UnitPengaturanInfo
  ) => {
    setDownloadingNotaId(cicilan.id);
    try {
      await downloadPsbCicilanNotaPng({
        cicilan,
        record: rec,
        pengaturan: {
          nama_pesantren: unitInfo?.nama_pesantren || getUnitDisplayName(rec.kode_unit || ''),
          alamat_lengkap: unitInfo?.alamat_lengkap || PSB_PROFIL_PONDOK.alamat,
          no_telepon: unitInfo?.no_telepon || PSB_PROFIL_PONDOK.waAdminDefault,
          email: unitInfo?.email,
          logo_url: unitInfo?.logo_url,
          logo_watermark_url: unitInfo?.logo_watermark_url,
          stempel_url: unitInfo?.stempel_url,
          nama_bendahara: unitInfo?.nama_bendahara,
          ttd_bendahara_url: unitInfo?.ttd_bendahara_url,
        },
      });
      setToast({ type: 'success', msg: 'Nota kuitansi cicilan berhasil diunduh.' });
    } catch (err) {
      setToast({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal membuat nota kuitansi.',
      });
    } finally {
      setDownloadingNotaId(null);
    }
  };

  const waAdminDigits = toWaMeDigits(pengaturan.no_telepon || PSB_PROFIL_PONDOK.waAdminDefault);

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PsbPublicHeader
        activePage="cek-daftar"
        logoUrl={pengaturan.logo_url}
        namaPesantren={pengaturan.nama_pesantren}
        alamat={pengaturan.alamat_lengkap}
      />

      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSearch className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Cek Status Pendaftaran Santri Baru
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Masukkan No. HP/WA Wali untuk memantau verifikasi DP, status aktif santri, dan rincian biaya. Kosongkan Nomor Registrasi bila ingin menampilkan seluruh pendaftar dengan No. WA yang sama.
              </p>
            </div>
          </div>

          <form onSubmit={handleSearch} className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
            <div className="sm:col-span-5">
              <label htmlFor="cek_wa" className="block font-bold text-slate-700 mb-1">
                No. HP / WhatsApp Wali *
              </label>
              <input
                id="cek_wa"
                type="tel"
                required
                placeholder="Contoh: 081234567890"
                value={noWa}
                onChange={(e) => setNoWa(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="cek_reg" className="block font-bold text-slate-700 mb-1">
                Nomor Registrasi (Opsional)
              </label>
              <input
                id="cek_reg"
                type="text"
                placeholder={`Misal: ${exampleNoReg}`}
                value={noReg}
                onChange={(e) => setNoReg(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono uppercase"
              />
            </div>

            <div className="sm:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[42px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                {loading ? 'Mencari...' : 'Cek Status'}
              </button>
            </div>
          </form>
        </section>

        {hasSearched && results.length === 0 && (
          <div className="bg-white border border-amber-200 rounded-2xl p-6 text-center space-y-2.5">
            <Clock className="w-8 h-8 text-amber-600 mx-auto" />
            <p className="text-sm font-bold text-slate-900">Data Pendaftaran Tidak Ditemukan</p>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Pastikan No. HP/WA Wali sama persis dengan yang diisikan saat mendaftar (terdata {allRecords.length} antrean tersimpan di perangkat/sistem). Jika baru mengirim bukti transfer, Anda dapat menghubungi Admin Pondok.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-2">
              <Link
                href="/daftar"
                className="px-4 py-2 bg-emerald-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Daftar Santri Baru
              </Link>
              <a
                href={`https://wa.me/${waAdminDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-slate-100 text-slate-800 text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                Hubungi Admin
              </a>
            </div>
          </div>
        )}

        {hasSearched && results.length > 1 && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-emerald-950">
            <div>
              <strong className="block text-sm font-extrabold">
                Ditemukan {results.length} Calon Santri dengan Nomor WA Wali yang Sama
              </strong>
              <p className="text-emerald-800 mt-0.5">
                Menampilkan seluruh status pendaftaran anak Anda secara terpisah berdasarkan Nomor Registrasi masing-masing.
              </p>
            </div>
            <span className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 font-bold text-emerald-800 shrink-0 self-start sm:self-center">
              {results.length} Pendaftar
            </span>
          </div>
        )}

        {results.map((rec) => {
          const meta = PSB_STATUS_META[rec.status];
          const billing = computePsbSisaTagihan(rec);
          const unitKey = String(rec.kode_unit || '');
          const unitInfo = unitKey ? unitPengaturanMap[unitKey] : undefined;
          const unitNama = unitInfo?.nama_pesantren || (unitKey ? getUnitDisplayName(unitKey) : pengaturan.nama_pesantren);
          const unitWaDigits = toWaMeDigits(unitInfo?.no_telepon || pengaturan.no_telepon || PSB_PROFIL_PONDOK.waAdminDefault);
          const cicilanList = cicilanByPsbId[rec.id] || [];
          const isFormOpen = activeCicilanPsbId === rec.id;
          const canPayCicilan = rec.status === 'dp_terverifikasi' && billing.sisaTagihan > 0;
          const isSantriAktif = rec.status === 'diterima_aktif';

          const waInquiry = encodeURIComponent(
            `Assalamu'alaikum Admin PSB ${unitNama}.\nSaya wali dari ${toTitleCase(rec.nama_lengkap)} (${rec.no_registrasi}) ingin menanyakan status pendaftaran.`
          );

          return (
            <article
              key={rec.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-700">
                      {rec.no_registrasi}
                    </span>
                    {unitKey && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {unitNama}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">
                    {toTitleCase(rec.nama_lengkap)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Wali: {toTitleCase(rec.nama_wali)} ({rec.no_wa_wali}) · Paket{' '}
                    <strong className="uppercase text-slate-800">{rec.paket}</strong>
                  </p>
                </div>
                <span
                  className={`self-start sm:self-center px-3 py-1.5 rounded-xl text-xs font-bold border ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
              </div>

              {/* Timeline 3 Tahap PSB */}
              {rec.status !== 'ditolak' && (
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  {[
                    { idx: 1, title: '1. Kirim DP' },
                    { idx: 2, title: '2. Verifikasi DP' },
                    { idx: 3, title: '3. Santri Aktif' },
                  ].map((st) => {
                    const passed = meta.stepIndex >= st.idx;
                    return (
                      <div
                        key={st.idx}
                        className={`p-2 rounded-lg border text-center font-semibold ${
                          passed
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                        }`}
                      >
                        {st.title}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Ringkasan Pembayaran Bersih: Total Biaya, DP Terbayar, Total Cicilan Masuk, Sisa Tagihan */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/70">
                  <span className="text-[11px] text-slate-500 block">Total Biaya</span>
                  <span className="font-bold text-slate-900 tabular-nums text-sm">
                    {formatRupiah(billing.totalBiaya)}
                  </span>
                </div>
                <div className="border border-slate-200 rounded-xl p-3 bg-emerald-50/50">
                  <span className="text-[11px] text-emerald-800 block">DP Terbayar</span>
                  <span className="font-bold text-emerald-700 tabular-nums text-sm">
                    {formatRupiah(billing.dpTerbayar)}
                  </span>
                </div>
                <div className="border border-slate-200 rounded-xl p-3 bg-sky-50/50">
                  <span className="text-[11px] text-sky-800 block">Total Cicilan Masuk</span>
                  <span className="font-bold text-sky-700 tabular-nums text-sm">
                    {formatRupiah(billing.cicilanMasuk)}
                  </span>
                </div>
                <div className="border border-amber-200 rounded-xl p-3 bg-amber-50/60">
                  <span className="text-[11px] text-amber-900 block">Sisa Tagihan</span>
                  <span className="font-extrabold text-amber-800 tabular-nums text-sm">
                    {billing.sisaTagihan > 0 ? formatRupiah(billing.sisaTagihan) : 'LUNAS'}
                  </span>
                </div>
              </div>

              {/* Rincian Tambahan & Info Kamar/NIS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                  <p className="font-bold text-slate-900 mb-1">Rincian Pembiayaan</p>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Promo Pendaftar</span>
                    <span className="font-bold text-emerald-700">
                      {rec.dapat_promo_pangkal ? 'Free Uang Pangkal' : 'Tarif Reguler/Normal'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Biaya Paket Awal</span>
                    <span className="font-semibold tabular-nums">{formatRupiah(rec.total_biaya_awal)}</span>
                  </div>
                  {rec.nominal_keringanan > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Keringanan ({rec.catatan_keringanan || 'Pengurus'})</span>
                      <span className="font-bold tabular-nums">- {formatRupiah(rec.nominal_keringanan)}</span>
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                  <p className="font-bold text-slate-900 mb-1">Status Pendaftaran &amp; Kamar</p>
                  <div className="flex justify-between">
                    <span className="text-slate-500">DP Diajukan</span>
                    <span className="font-semibold tabular-nums">{formatRupiah(rec.dp_nominal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Total Sudah Diverifikasi</span>
                    <span className="font-bold text-emerald-700 tabular-nums">
                      {formatRupiah(billing.totalDibayar)}
                    </span>
                  </div>
                  {(rec.kamar_rencana || rec.nis_terbit) && (
                    <div className="flex items-center justify-between pt-1 text-emerald-800 font-bold">
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="w-3.5 h-3.5" />
                        Kamar / NIS
                      </span>
                      <span className="tabular-nums">
                        {rec.kamar_rencana || 'Menunggu Penempatan'}
                        {rec.nis_terbit ? ` · NIS ${rec.nis_terbit}` : ''}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Keterangan khusus jika sudah resmi Santri Aktif */}
              {isSantriAktif && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-emerald-950">
                  <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block">Santri Sudah Resmi Aktif</strong>
                    <p className="text-emerald-900 mt-0.5">
                      {billing.sisaTagihan > 0
                        ? `Sisa tagihan sebesar ${formatRupiah(billing.sisaTagihan)} dibayarkan melalui Loket / Tunggakan Aplikasi Keuangan.`
                        : 'Seluruh biaya pendaftaran telah lunas. Pembayaran syahriyah dan tagihan selanjutnya melalui Loket / Aplikasi Keuangan.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Tombol & Form Cicilan / Pelunasan PSB (khusus status dp_terverifikasi) */}
              {canPayCicilan && (
                <div className="border border-sky-200 bg-sky-50/40 rounded-xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 flex items-center gap-1.5">
                        <CreditCard className="w-4 h-4 text-sky-700" />
                        Cicilan / Pelunasan Biaya Pendaftaran
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        Anda dapat mencicil atau melunasi sisa tagihan{' '}
                        <strong className="text-amber-800 tabular-nums">
                          {formatRupiah(billing.sisaTagihan)}
                        </strong>{' '}
                        sebelum peresmian santri aktif.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCicilanForm(rec, billing.sisaTagihan)}
                      className={`min-h-[38px] px-4 py-2 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                        isFormOpen
                          ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                          : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      }`}
                    >
                      {isFormOpen ? (
                        <>
                          <X className="w-3.5 h-3.5" />
                          Tutup Form
                        </>
                      ) : (
                        <>
                          <CreditCard className="w-3.5 h-3.5" />
                          Bayar Cicilan / Pelunasan
                        </>
                      )}
                    </button>
                  </div>

                  {isFormOpen && (
                    <form
                      onSubmit={(e) => void handleSubmitCicilan(e, rec, billing.sisaTagihan)}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 text-xs"
                    >
                      {/* Rekening Resmi Unit Pendaftar */}
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                        <p className="text-[11px] font-bold text-slate-600 uppercase">
                          Rekening Resmi {unitNama}
                        </p>
                        {unitInfo?.rekening_nomor ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-slate-900">
                                {unitInfo.rekening_bank || 'Bank Resmi'} ·{' '}
                                <span className="tabular-nums text-sm">{unitInfo.rekening_nomor}</span>
                              </p>
                              <p className="text-slate-600">
                                a.n. {unitInfo.rekening_atas_nama || unitNama}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyRekening(unitInfo.rekening_nomor)}
                              className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              Salin
                            </button>
                          </div>
                        ) : (
                          <p className="text-amber-800">
                            Nomor rekening unit belum diatur. Mohon konfirmasi nomor rekening tujuan ke Admin {unitNama} via WhatsApp sebelum transfer.
                          </p>
                        )}
                      </div>

                      {/* Pilihan Cepat Nominal */}
                      <div className="space-y-2">
                        <label className="block font-bold text-slate-800">
                          Pilih Nominal Pembayaran
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCicilanMode('lunas');
                              setCicilanNominal(String(billing.sisaTagihan));
                            }}
                            className={`p-3 rounded-xl border text-left cursor-pointer ${
                              cicilanMode === 'lunas'
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="font-bold block">Pelunasan Penuh</span>
                            <span className="text-[11px] tabular-nums">
                              {formatRupiah(billing.sisaTagihan)}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCicilanMode('sebagian');
                              setCicilanNominal('');
                            }}
                            className={`p-3 rounded-xl border text-left cursor-pointer ${
                              cicilanMode === 'sebagian'
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="font-bold block">Cicilan Sebagian</span>
                            <span className="text-[11px] text-slate-500">
                              Isi nominal manual (maks. sisa)
                            </span>
                          </button>
                        </div>

                        {cicilanMode === 'sebagian' && (
                          <div>
                            <label htmlFor={`nom-${rec.id}`} className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Nominal Cicilan (Rp) — Maks. {formatRupiah(billing.sisaTagihan)}
                            </label>
                            <input
                              id={`nom-${rec.id}`}
                              type="number"
                              min={1000}
                              max={billing.sisaTagihan}
                              required
                              placeholder={`Maksimal ${billing.sisaTagihan}`}
                              value={cicilanNominal}
                              onChange={(e) => setCicilanNominal(e.target.value)}
                              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold tabular-nums"
                            />
                          </div>
                        )}
                      </div>

                      {/* Upload Bukti Transfer */}
                      <div className="space-y-1.5">
                        <label className="block font-bold text-slate-800">
                          Foto / Screenshot Bukti Transfer *
                        </label>
                        <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-xl bg-slate-50 hover:bg-emerald-50/40 cursor-pointer text-slate-700 font-semibold">
                          <Upload className="w-4 h-4 text-emerald-700" />
                          <span>
                            {uploadingBukti
                              ? 'Mengunggah foto...'
                              : cicilanBuktiName
                              ? `Terunggah: ${cicilanBuktiName}`
                              : 'Pilih Foto / Screenshot Bukti Transfer'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleUploadBuktiCicilan}
                            disabled={uploadingBukti}
                            className="sr-only"
                          />
                        </label>
                        {cicilanBuktiUrl && (
                          <div className="flex items-center gap-3 pt-1">
                            <img
                              src={cicilanBuktiUrl}
                              alt="Preview bukti cicilan"
                              className="w-16 h-16 object-cover rounded-lg border border-slate-200"
                            />
                            <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Siap dikirim ke admin unit
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Catatan Opsional */}
                      <div>
                        <label htmlFor={`cat-${rec.id}`} className="block font-bold text-slate-800 mb-1">
                          Catatan (Opsional)
                        </label>
                        <input
                          id={`cat-${rec.id}`}
                          type="text"
                          placeholder="Contoh: Transfer dari rekening a.n. H. Ahmad"
                          value={cicilanCatatan}
                          onChange={(e) => setCicilanCatatan(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                        />
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveCicilanPsbId(null)}
                          className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={submittingCicilan || uploadingBukti}
                          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold disabled:opacity-60 cursor-pointer"
                        >
                          {submittingCicilan ? 'Mengirim...' : 'Kirim Bukti Cicilan'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Riwayat Cicilan / Pelunasan */}
              {cicilanList.length > 0 && (
                <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
                  <p className="font-bold text-slate-900">Riwayat Cicilan / Pelunasan</p>
                  <div className="divide-y divide-slate-100">
                    {cicilanList.map((c) => {
                      const cMeta = PSB_CICILAN_STATUS_META[c.status];
                      return (
                        <div
                          key={c.id}
                          className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900 tabular-nums">
                                {formatRupiah(c.nominal)}
                              </span>
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${cMeta.badgeClass}`}>
                                {cMeta.label}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              Tanggal: {(c.created_at || '').slice(0, 10)}
                              {c.no_kuitansi ? ` · Nota: ${c.no_kuitansi}` : ''}
                            </p>
                            {c.catatan_wali && (
                              <p className="text-[11px] text-slate-600">Catatan: {c.catatan_wali}</p>
                            )}
                            {c.status === 'ditolak' && c.catatan_admin && (
                              <p className="text-[11px] text-rose-700 font-semibold">
                                Alasan penolakan: {c.catatan_admin}
                              </p>
                            )}
                          </div>
                          {c.status === 'terverifikasi' && (
                            <button
                              type="button"
                              disabled={downloadingNotaId === c.id}
                              onClick={() => void handleDownloadNota(c, rec, unitInfo)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              {downloadingNotaId === c.id ? 'Menyiapkan...' : 'Unduh Nota'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {rec.catatan_pengurus && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-950">
                  <strong>Catatan Pengurus:</strong> {rec.catatan_pengurus}
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2 text-slate-700">
                  <ClipboardCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    Tanggal Pendaftaran: <strong className="tabular-nums">{(rec.created_at || rec.rencana_tgl_masuk || '-').slice(0, 10)}</strong> · Siapkan berkas fisik (FC KK, KTP Ortu, Akta, Ijazah/SKL &amp; Foto 3×4 masing-masing 2 lembar) saat datang ke pondok.
                  </span>
                </div>
                <a
                  href={`https://wa.me/${unitWaDigits}?text=${waInquiry}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Tanya Admin
                </a>
              </div>
            </article>
          );
        })}
      </main>
      <ToastNotification
        open={Boolean(toast)}
        variant={toast?.type || 'success'}
        message={toast?.msg || ''}
        onClose={() => setToast(null)}
      />
    </div>
  );
}

export default function CekDaftarPublicPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-6 max-w-3xl mx-auto">
          <div className="h-40 rounded-2xl bg-slate-200 animate-pulse" />
        </div>
      }
    >
      <CekDaftarInner />
    </Suspense>
  );
}

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Banknote,
  Calculator,
  CheckCircle2,
  Coins,
  Landmark,
  Plus,
  RefreshCw,
  Save,
  ShoppingBag,
  Store,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { TransparencyBanner, useAuth } from '@/lib/auth';
import { getTahunAjaranForDate } from '@/lib/pengaturan';
import { insertKeuanganTransaksiResilient } from '@/lib/keuangan';
import { getWibTodayDateStr } from '@/lib/kebersihan';
import {
  computeTutupKasMetrics,
  formatRupiahKoperasi,
  type KoperasiKulaan,
  type KoperasiPengaturan,
  type KoperasiSetoranPondok,
  type KoperasiTutupKas,
  type MetodeSetoranPondok,
  type SumberDanaKulaan,
} from '@/lib/koperasi';
import { ConfirmModal, CustomDatePicker, ToastNotification } from '@/components/ui';

type KoperasiTab = 'kulaan' | 'tutup_kas' | 'setor' | 'riwayat';
type RiwayatView = 'tutup_kas' | 'kulaan_setoran';

function formatRibuanInput(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function parseRibuanInput(val: string): number {
  return parseInt(String(val || '').replace(/\D/g, ''), 10) || 0;
}

export default function KoperasiPage() {
  const { canEditModule, pengurus, activeUnit } = useAuth();
  const canEdit = canEditModule('koperasi');
  const isReadOnly = !canEdit;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [pengaturan, setPengaturan] = useState<KoperasiPengaturan>({
    id: 1,
    modal_receh_tetap: 200000,
    saldo_kas_koperasi: 0,
  });
  const [kulaanList, setKulaanList] = useState<KoperasiKulaan[]>([]);
  const [tutupKasList, setTutupKasList] = useState<KoperasiTutupKas[]>([]);
  const [setoranList, setSetoranList] = useState<KoperasiSetoranPondok[]>([]);

  const [activeTab, setActiveTab] = useState<KoperasiTab>('kulaan');
  const [riwayatView, setRiwayatView] = useState<RiwayatView>('tutup_kas');
  const [deleteKulaanTarget, setDeleteKulaanTarget] = useState<KoperasiKulaan | null>(null);

  // Modal Receh Laci Edit
  const [modalRecehInput, setModalRecehInput] = useState('200.000');

  // Form Kulaan
  const [kulaanTanggal, setKulaanTanggal] = useState('');
  const [kulaanToko, setKulaanToko] = useState('');
  const [kulaanRincian, setKulaanRincian] = useState('');
  const [kulaanNominal, setKulaanNominal] = useState('');
  const [kulaanSumber, setKulaanSumber] = useState<SumberDanaKulaan>('uang_laci');

  // Form Tutup Kas Malam (1x/hari)
  const [tutupTanggal, setTutupTanggal] = useState('');
  const [tutupTunaiBersih, setTutupTunaiBersih] = useState('');
  const [tutupNonTunai, setTutupNonTunai] = useState('0');
  const [tutupCatatan, setTutupCatatan] = useState('');

  // Form Setor ke Kas Pondok
  const [setoranTanggal, setSetoranTanggal] = useState('');
  const [setoranNominal, setSetoranNominal] = useState('2.000.000');
  const [setoranMetode, setSetoranMetode] = useState<MetodeSetoranPondok>('tunai');
  const [setoranKeterangan, setSetoranKeterangan] = useState('Setoran Bulanan Koperasi Pondok');

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchAll = useCallback(async () => {
    if (!activeUnit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [cfgRes, kulaanRes, tutupRes, setoranRes] = await Promise.all([
        supabase
          .from('koperasi_pengaturan')
          .select('*')
          .eq('kode_unit', activeUnit)
          .maybeSingle(),
        supabase
          .from('koperasi_kulaan')
          .select('*')
          .eq('kode_unit', activeUnit)
          .order('tanggal', { ascending: false })
          .limit(200),
        supabase
          .from('koperasi_tutup_kas')
          .select('*')
          .eq('kode_unit', activeUnit)
          .order('tanggal', { ascending: false })
          .limit(200),
        supabase
          .from('koperasi_setoran_pondok')
          .select('*')
          .eq('kode_unit', activeUnit)
          .order('tanggal', { ascending: false })
          .limit(200),
      ]);

      if (cfgRes.data) {
        const cfg = cfgRes.data as KoperasiPengaturan;
        setPengaturan(cfg);
        setModalRecehInput(formatRibuanInput(String(cfg.modal_receh_tetap ?? 200000)));
      } else {
        setPengaturan({
          id: 1,
          modal_receh_tetap: 200000,
          saldo_kas_koperasi: 0,
        });
        setModalRecehInput('200.000');
      }
      setKulaanList((kulaanRes.data || []) as KoperasiKulaan[]);
      setTutupKasList((tutupRes.data || []) as KoperasiTutupKas[]);
      setSetoranList((setoranRes.data || []) as KoperasiSetoranPondok[]);
    } finally {
      setLoading(false);
    }
  }, [activeUnit]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const today = getWibTodayDateStr();
      setKulaanTanggal((prev) => prev || today);
      setTutupTanggal((prev) => prev || today);
      setSetoranTanggal((prev) => prev || today);
      void fetchAll();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchAll]);

  // Hitung total kulaan pakai uang laci pada tanggal Tutup Kas terpilih
  const kulaanLaciOnTutupDate = useMemo(() => {
    return kulaanList
      .filter((k) => k.tanggal === tutupTanggal && k.sumber_dana === 'uang_laci')
      .reduce((sum, k) => sum + Number(k.nominal || 0), 0);
  }, [kulaanList, tutupTanggal]);

  const alreadyClosedOnDate = useMemo(() => {
    return tutupKasList.some((t) => t.tanggal === tutupTanggal);
  }, [tutupKasList, tutupTanggal]);

  const tutupKasPreview = useMemo(() => {
    return computeTutupKasMetrics({
      uangTunaiBersihLaci: parseRibuanInput(tutupTunaiBersih),
      omzetNonTunai: parseRibuanInput(tutupNonTunai),
      totalKulaanLaciHariIni: kulaanLaciOnTutupDate,
    });
  }, [kulaanLaciOnTutupDate, tutupNonTunai, tutupTunaiBersih]);

  // Saldo terhitung dari histori apabila pengaturan belum sinkron
  const computedSaldoKas = useMemo(() => {
    return Number(pengaturan.saldo_kas_koperasi || 0);
  }, [pengaturan.saldo_kas_koperasi]);

  const handleSaveModalReceh = async () => {
    if (!canEdit) return;
    const nom = Math.max(0, parseRibuanInput(modalRecehInput));
    setSaving(true);
    try {
      const { error } = await supabase
        .from('koperasi_pengaturan')
        .upsert(
          {
            kode_unit: activeUnit,
            modal_receh_tetap: nom,
            saldo_kas_koperasi: computedSaldoKas,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'kode_unit' }
        );
      if (error) throw error;
      setPengaturan((p) => ({ ...p, modal_receh_tetap: nom }));
      showToast('success', `Modal receh laci tetap diperbarui menjadi ${formatRupiahKoperasi(nom)}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan modal receh.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddKulaan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const nominal = parseRibuanInput(kulaanNominal);
    if (nominal <= 0 || !kulaanToko.trim() || !kulaanRincian.trim()) {
      showToast('error', 'Lengkapi toko, rincian belanja, dan nominal valid.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('koperasi_kulaan').insert({
        tanggal: kulaanTanggal,
        nama_toko: kulaanToko.trim(),
        rincian: kulaanRincian.trim(),
        nominal,
        sumber_dana: kulaanSumber,
        dicatat_oleh: pengurus?.nama_lengkap || '',
        kode_unit: activeUnit,
      });
      if (error) throw error;

      if (kulaanSumber === 'kas_koperasi') {
        const nextSaldo = computedSaldoKas - nominal;
        await supabase
          .from('koperasi_pengaturan')
          .upsert(
            {
              kode_unit: activeUnit,
              modal_receh_tetap: pengaturan.modal_receh_tetap,
              saldo_kas_koperasi: nextSaldo,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'kode_unit' }
          );
      }

      setKulaanToko('');
      setKulaanRincian('');
      setKulaanNominal('');
      showToast('success', 'Catatan kulaan / belanja stok berhasil disimpan.');
      await fetchAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan kulaan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteKulaan = async (item: KoperasiKulaan) => {
    if (!canEdit) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('koperasi_kulaan').delete().eq('id', item.id);
      if (error) throw error;
      if (item.sumber_dana === 'kas_koperasi') {
        await supabase
          .from('koperasi_pengaturan')
          .upsert(
            {
              kode_unit: activeUnit,
              modal_receh_tetap: pengaturan.modal_receh_tetap,
              saldo_kas_koperasi: computedSaldoKas + Number(item.nominal || 0),
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'kode_unit' }
          );
      }
      setDeleteKulaanTarget(null);
      showToast('success', 'Catatan kulaan berhasil dihapus.');
      await fetchAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menghapus kulaan.');
    } finally {
      setSaving(false);
    }
  };

  const handleTutupKasMalam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (alreadyClosedOnDate) {
      showToast('error', `Tutup kas tanggal ${tutupTanggal} sudah dicatat (cukup 1x per hari).`);
      return;
    }

    const tunaiBersih = Math.max(0, parseRibuanInput(tutupTunaiBersih));
    const nonTunai = Math.max(0, parseRibuanInput(tutupNonTunai));
    const { omzetHariIni, surplusMasukKas } = computeTutupKasMetrics({
      uangTunaiBersihLaci: tunaiBersih,
      omzetNonTunai: nonTunai,
      totalKulaanLaciHariIni: kulaanLaciOnTutupDate,
    });

    setSaving(true);
    try {
      const { error } = await supabase.from('koperasi_tutup_kas').insert({
        tanggal: tutupTanggal,
        uang_tunai_laci_bersih: tunaiBersih,
        omzet_non_tunai: nonTunai,
        total_kulaan_laci: kulaanLaciOnTutupDate,
        omzet_total: omzetHariIni,
        surplus_kas: surplusMasukKas,
        catatan: tutupCatatan.trim(),
        dicatat_oleh: pengurus?.nama_lengkap || '',
        kode_unit: activeUnit,
      });
      if (error) throw error;

      const nextSaldo = computedSaldoKas + surplusMasukKas;
      await supabase
        .from('koperasi_pengaturan')
        .upsert(
          {
            kode_unit: activeUnit,
            modal_receh_tetap: pengaturan.modal_receh_tetap,
            saldo_kas_koperasi: nextSaldo,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'kode_unit' }
        );

      setTutupTunaiBersih('');
      setTutupNonTunai('0');
      setTutupCatatan('');
      showToast(
        'success',
        `Tutup kas disimpan! Omzet ${formatRupiahKoperasi(omzetHariIni)}, surplus masuk kas ${formatRupiahKoperasi(surplusMasukKas)}.`
      );
      await fetchAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan tutup kas.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetorKeKasPondok = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const nominal = parseRibuanInput(setoranNominal);
    if (nominal <= 0) {
      showToast('error', 'Nominal setoran harus lebih dari Rp 0.');
      return;
    }

    setSaving(true);
    try {
      const tahunAjaran = getTahunAjaranForDate(setoranTanggal);

      // 1. Otomatis catat pemasukan ke Dompet Kas (Lain-lain) pada Modul Keuangan Bendahara
      const { insertedIds, error: txErr } = await insertKeuanganTransaksiResilient([
        {
          tgl_transaksi: setoranTanggal,
          tahun_ajaran: tahunAjaran,
          dompet: 'kas_pondok',
          tipe: 'masuk',
          kategori: 'Setoran Koperasi Pondok',
          nominal,
          metode_pembayaran: setoranMetode,
          keterangan: `${setoranKeterangan.trim() || 'Setoran Bulanan Koperasi Pondok'} (Otomatis dari Modul Koperasi)`,
          petugas_nama: pengurus?.nama_lengkap || 'Sie Koperasi',
          kode_unit: activeUnit,
        },
      ]);
      if (txErr) throw txErr;

      const txId = insertedIds[0] || null;

      // 2. Catat riwayat setoran koperasi
      const { error: setErr } = await supabase.from('koperasi_setoran_pondok').insert({
        tanggal: setoranTanggal,
        nominal,
        metode: setoranMetode,
        keterangan: setoranKeterangan.trim(),
        keuangan_transaksi_id: txId,
        dicatat_oleh: pengurus?.nama_lengkap || '',
        kode_unit: activeUnit,
      });
      if (setErr) throw setErr;

      // 3. Potong Saldo Kas Koperasi
      const nextSaldo = computedSaldoKas - nominal;
      await supabase
        .from('koperasi_pengaturan')
        .upsert(
          {
            kode_unit: activeUnit,
            modal_receh_tetap: pengaturan.modal_receh_tetap,
            saldo_kas_koperasi: nextSaldo,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'kode_unit' }
        );

      showToast(
        'success',
        `Setoran ${formatRupiahKoperasi(nominal)} berhasil dicatat & masuk otomatis ke Dompet Kas (Lain-lain) Bendahara!`
      );
      await fetchAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mencatat setoran.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <TransparencyBanner moduleLabel="Koperasi Pondok" isReadOnly={isReadOnly} />

      <ToastNotification
        open={Boolean(toast)}
        message={toast?.text ?? ''}
        variant={toast?.type === 'error' ? 'error' : 'success'}
        onClose={() => setToast(null)}
      />

      <ConfirmModal
        open={Boolean(deleteKulaanTarget)}
        variant="danger"
        title="Hapus Catatan Kulaan?"
        description={`Belanja di "${deleteKulaanTarget?.nama_toko || ''}" (${formatRupiahKoperasi(deleteKulaanTarget?.nominal || 0)}) akan dihapus.`}
        confirmLabel="Hapus"
        loading={saving}
        onConfirm={() => {
          if (deleteKulaanTarget) void handleDeleteKulaan(deleteKulaanTarget);
        }}
        onCancel={() => setDeleteKulaanTarget(null)}
      />

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Store className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
              Koperasi Pondok
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Kulaan stok, tutup kas malam &amp; setoran pondok
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchAll()}
          disabled={loading}
          title="Muat Ulang"
          aria-label="Muat Ulang"
          className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* 1 Kartu Ringkas Saldo Kas Utama Koperasi */}
      <div className="rounded-2xl siap-hero text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-white/85">
            <Landmark className="w-4 h-4 shrink-0" />
            <span>Saldo Kas Utama Koperasi</span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums">
            {loading ? '...' : formatRupiahKoperasi(computedSaldoKas)}
          </p>
        </div>
        <div className="rounded-xl bg-white/15 border border-white/20 px-3.5 py-2 text-xs shrink-0">
          <span className="text-white/80 block">Kulaan Uang Laci ({tutupTanggal || '-'})</span>
          <strong className="text-sm font-bold text-white tabular-nums">
            {formatRupiahKoperasi(kulaanLaciOnTutupDate)}
          </strong>
        </div>
      </div>

      {/* 4 Tab Navigasi (grid-cols-4) */}
      <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-2xl border border-slate-200 w-full">
        {(
          [
            { id: 'kulaan', label: 'Kulaan', icon: ShoppingBag },
            { id: 'tutup_kas', label: 'Tutup Kas', icon: Calculator },
            { id: 'setor', label: 'Setor', icon: ArrowRightLeft },
            { id: 'riwayat', label: 'Riwayat', icon: Coins },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] px-1.5 sm:px-3 py-2 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors truncate ${
                active
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: KULAAN */}
      {activeTab === 'kulaan' && (
        <section className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4 max-w-2xl">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 siap-text-accent" />
            Catat Kulaan / Belanja Stok
          </h2>

          <form onSubmit={handleAddKulaan} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CustomDatePicker
                label="Tanggal"
                size="sm"
                disabled={isReadOnly}
                value={kulaanTanggal}
                onChange={setKulaanTanggal}
              />
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nominal (Rp)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    disabled={isReadOnly}
                    value={kulaanNominal}
                    onChange={(e) => setKulaanNominal(formatRibuanInput(e.target.value))}
                    placeholder="150.000"
                    className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm font-semibold tabular-nums min-h-[38px]"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Toko / Supplier
              </label>
              <input
                type="text"
                required
                disabled={isReadOnly}
                value={kulaanToko}
                onChange={(e) => setKulaanToko(e.target.value)}
                placeholder="Contoh: Toko Grosir Jaya"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm min-h-[40px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rincian Belanja
              </label>
              <input
                type="text"
                required
                disabled={isReadOnly}
                value={kulaanRincian}
                onChange={(e) => setKulaanRincian(e.target.value)}
                placeholder="Mie instan 2 dus, air mineral, buku tulis"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm min-h-[40px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sumber Dana</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label
                  className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs font-medium cursor-pointer transition-colors ${
                    kulaanSumber === 'uang_laci' ? 'siap-soft-box' : 'border-slate-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="sumber_kulaan"
                    disabled={isReadOnly}
                    checked={kulaanSumber === 'uang_laci'}
                    onChange={() => setKulaanSumber('uang_laci')}
                    className="siap-accent-control"
                  />
                  <span>
                    <strong>Uang Laci Harian</strong>
                  </span>
                </label>
                <label
                  className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs font-medium cursor-pointer transition-colors ${
                    kulaanSumber === 'kas_koperasi' ? 'siap-soft-box' : 'border-slate-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="sumber_kulaan"
                    disabled={isReadOnly}
                    checked={kulaanSumber === 'kas_koperasi'}
                    onChange={() => setKulaanSumber('kas_koperasi')}
                    className="siap-accent-control"
                  />
                  <span>
                    <strong>Saldo Kas Koperasi</strong>
                  </span>
                </label>
              </div>
            </div>

            {canEdit && (
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl siap-btn-primary py-2.5 text-sm font-semibold min-h-[42px] disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                Simpan Kulaan Stok
              </button>
            )}
          </form>
        </section>
      )}

      {/* TAB 2: TUTUP KAS MALAM + MODAL RECEH LACI */}
      {activeTab === 'tutup_kas' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <section className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 siap-text-accent" />
              Tutup Kas Malam (1&times; / Hari)
            </h2>

            <form onSubmit={handleTutupKasMalam} className="space-y-3">
              <CustomDatePicker
                label="Tanggal Tutup Kas"
                size="sm"
                disabled={isReadOnly}
                value={tutupTanggal}
                onChange={setTutupTanggal}
              />

              {alreadyClosedOnDate && (
                <div className="rounded-xl border siap-soft-box px-3 py-2 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 siap-text-accent shrink-0" />
                  <span>Tutup kas untuk tanggal {tutupTanggal} sudah selesai dicatat.</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tunai Bersih Laci (Rp)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      disabled={isReadOnly || alreadyClosedOnDate}
                      value={tutupTunaiBersih}
                      onChange={(e) => setTutupTunaiBersih(formatRibuanInput(e.target.value))}
                      placeholder="450.000"
                      className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm font-semibold tabular-nums min-h-[40px]"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    Di luar Modal Receh {formatRupiahKoperasi(pengaturan.modal_receh_tetap)}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Non-Tunai / QRIS (Rp)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={isReadOnly || alreadyClosedOnDate}
                      value={tutupNonTunai}
                      onChange={(e) => setTutupNonTunai(formatRibuanInput(e.target.value))}
                      placeholder="0"
                      className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm font-semibold tabular-nums min-h-[40px]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  disabled={isReadOnly || alreadyClosedOnDate}
                  value={tutupCatatan}
                  onChange={(e) => setTutupCatatan(e.target.value)}
                  placeholder="Keterangan tutup kas malam"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm min-h-[40px]"
                />
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Kulaan Uang Laci Hari Ini</span>
                  <span className="font-semibold">
                    {formatRupiahKoperasi(kulaanLaciOnTutupDate)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-900 font-bold border-t border-slate-200 pt-1.5">
                  <span>Omzet Hari Ini (Otomatis)</span>
                  <span className="siap-text-accent">
                    {formatRupiahKoperasi(tutupKasPreview.omzetHariIni)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-900 font-bold">
                  <span>Surplus Masuk Kas Koperasi</span>
                  <span className="siap-text-accent">
                    +{formatRupiahKoperasi(tutupKasPreview.surplusMasukKas)}
                  </span>
                </div>
              </div>

              {canEdit && (
                <button
                  type="submit"
                  disabled={saving || alreadyClosedOnDate}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl siap-btn-primary py-2.5 text-sm font-semibold min-h-[42px] disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Simpan Tutup Kas Malam
                </button>
              )}
            </form>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Modal Receh Laci (Tetap)</span>
              <Coins className="w-4 h-4 text-amber-600" />
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                disabled={isReadOnly}
                value={modalRecehInput}
                onChange={(e) => setModalRecehInput(formatRibuanInput(e.target.value))}
                className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm font-bold tabular-nums text-slate-900 disabled:bg-slate-50 min-h-[40px]"
              />
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => void handleSaveModalReceh()}
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-2 text-xs font-semibold min-h-[38px]"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Modal Receh
              </button>
            )}
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Mengendap di laci kasir sebagai kembalian (tidak masuk hitungan omzet harian).
            </p>
          </section>
        </div>
      )}

      {/* TAB 3: SETOR KE KAS PONDOK */}
      {activeTab === 'setor' && (
        <section className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4 max-w-2xl">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 siap-text-accent" />
              Setor ke Kas Pondok (Bendahara)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Otomatis memotong Saldo Kas Koperasi dan masuk ke <strong>Dompet Kas (Lain-lain)</strong> Bendahara.
            </p>
          </div>

          <form onSubmit={handleSetorKeKasPondok} className="space-y-3">
            <CustomDatePicker
              label="Tanggal Setor"
              size="sm"
              disabled={isReadOnly}
              value={setoranTanggal}
              onChange={setSetoranTanggal}
            />

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nominal Setoran (Rp)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  disabled={isReadOnly}
                  value={setoranNominal}
                  onChange={(e) => setSetoranNominal(formatRibuanInput(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm font-bold tabular-nums min-h-[40px]"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[1500000, 2000000, 2500000, 3000000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => setSetoranNominal(formatRibuanInput(String(preset)))}
                    className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-xs tabular-nums font-semibold text-slate-700 disabled:opacity-50"
                  >
                    {formatRupiahKoperasi(preset)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Metode Setor</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => setSetoranMetode('tunai')}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold min-h-[40px] ${
                    setoranMetode === 'tunai'
                      ? 'siap-btn-primary border-transparent'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Tunai
                </button>
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => setSetoranMetode('transfer')}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold min-h-[40px] ${
                    setoranMetode === 'transfer'
                      ? 'siap-btn-primary border-transparent'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Transfer
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
              <input
                type="text"
                disabled={isReadOnly}
                value={setoranKeterangan}
                onChange={(e) => setSetoranKeterangan(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm min-h-[40px]"
              />
            </div>

            {canEdit && (
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white py-2.5 text-sm font-semibold min-h-[42px] disabled:opacity-50"
              >
                <Banknote className="w-4 h-4" />
                Setor ke Kas Pondok
              </button>
            )}
          </form>
        </section>
      )}

      {/* TAB 4: RIWAYAT */}
      {activeTab === 'riwayat' && (
        <section className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setRiwayatView('tutup_kas')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                riwayatView === 'tutup_kas'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tutup Kas Malam ({tutupKasList.length})
            </button>
            <button
              type="button"
              onClick={() => setRiwayatView('kulaan_setoran')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                riwayatView === 'kulaan_setoran'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kulaan &amp; Setoran ({kulaanList.length + setoranList.length})
            </button>
          </div>

          {riwayatView === 'tutup_kas' ? (
            tutupKasList.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">Belum ada riwayat tutup kas.</p>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {tutupKasList.map((t) => (
                    <div key={t.id} className="py-3 space-y-1 text-xs tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{t.tanggal}</span>
                        <span className="font-bold siap-text-accent">
                          {formatRupiahKoperasi(t.omzet_total)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                        <span>Tunai {formatRupiahKoperasi(t.uang_tunai_laci_bersih)}</span>
                        <span>&middot;</span>
                        <span>Kulaan {formatRupiahKoperasi(t.total_kulaan_laci)}</span>
                        <span>&middot;</span>
                        <span>Non-Tunai {formatRupiahKoperasi(t.omzet_non_tunai)}</span>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-2">Tanggal</th>
                        <th className="py-2 pr-2 text-right">Tunai Laci</th>
                        <th className="py-2 pr-2 text-right">Kulaan Laci</th>
                        <th className="py-2 pr-2 text-right">Non-Tunai</th>
                        <th className="py-2 text-right">Omzet Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {tutupKasList.map((t) => (
                        <tr key={t.id}>
                          <td className="py-2.5 pr-2 whitespace-nowrap font-medium">{t.tanggal}</td>
                          <td className="py-2.5 pr-2 text-right">
                            {formatRupiahKoperasi(t.uang_tunai_laci_bersih)}
                          </td>
                          <td className="py-2.5 pr-2 text-right">
                            {formatRupiahKoperasi(t.total_kulaan_laci)}
                          </td>
                          <td className="py-2.5 pr-2 text-right">
                            {formatRupiahKoperasi(t.omzet_non_tunai)}
                          </td>
                          <td className="py-2.5 text-right font-bold siap-text-accent">
                            {formatRupiahKoperasi(t.omzet_total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700">Riwayat Kulaan</p>
                {kulaanList.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">Belum ada riwayat kulaan.</p>
                ) : (
                  kulaanList.map((k) => (
                    <div
                      key={k.id}
                      className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {k.nama_toko} &middot; {k.rincian}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {k.tanggal} &middot;{' '}
                          {k.sumber_dana === 'uang_laci' ? 'Uang Laci' : 'Kas Koperasi'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold tabular-nums text-rose-700">
                          -{formatRupiahKoperasi(k.nominal)}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setDeleteKulaanTarget(k)}
                            className="p-1 text-slate-400 hover:text-rose-700"
                            title="Hapus kulaan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {setoranList.length > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <p className="text-xs font-bold text-slate-700">Setoran ke Bendahara Pondok</p>
                  {setoranList.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 py-1.5 text-xs border-b border-slate-100"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {s.keterangan || 'Setoran Koperasi'}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {s.tanggal} &middot; {s.metode.toUpperCase()}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-amber-700 shrink-0">
                        {formatRupiahKoperasi(s.nominal)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  Edit3,
  History,
  Landmark,
  Layers,
  Lock,
  Plus,
  Save,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useUnitConfig } from '@/components/UnitConfigProvider';
import {
  ACTIVE_UNIT_KODE,
  buildDefaultDivisiSeed,
  buildDefaultDompetSeed,
  buildDefaultPosPembayaranSeed,
  dispatchUnitConfigUpdated,
  getUnitDisplayName,
  isMissingTableError,
  JENIS_TAGIHAN_OPTIONS,
  KELOMPOK_DIVISI_OPTIONS,
  KODE_MODUL_AKSES_OPTIONS,
  mapDompetToLegacyKey,
  MODUL_AKTIF_META,
  normalizeModulAktif,
  SINKRON_AKADEMIK_OPTIONS,
  slugifyKode,
  type JenisDompet,
  type JenisTagihanPos,
  type KelompokDivisi,
  type KodeSinkronAkademik,
  type MasterDivisiItem,
  type MasterDompetItem,
  type MasterPosPembayaranItem,
  type ModulAktifKey,
  type ModulAktifMap,
} from '@/lib/unit';
import {
  getTarifAktifFromRiwayat,
  type MasterPembayaranItem,
  type TarifRiwayatItem,
} from '@/lib/pengaturan';

interface ToastFn {
  (type: 'success' | 'error', message: string): void;
}

function formatRp(val: number): string {
  return `Rp ${Number(val || 0).toLocaleString('id-ID')}`;
}

function formatKelompokLabel(kelompok: string): string {
  return KELOMPOK_DIVISI_OPTIONS.find((k) => k.value === kelompok)?.label || kelompok;
}

function formatJenisTagihanLabel(jenis: string): string {
  return JENIS_TAGIHAN_OPTIONS.find((j) => j.value === jenis)?.label || jenis;
}

function formatModulAksesLabel(kode: string | null | undefined): string {
  if (!kode) return '—';
  return KODE_MODUL_AKSES_OPTIONS.find((o) => o.value === kode)?.label || kode;
}

/* ========================================================================== */
/* TAB: MODUL AKTIF UNIT (master_unit_asrama.modul_aktif)                     */
/* ========================================================================== */
interface ModulAktifUnitTabProps {
  isSuperAdmin: boolean;
  onToast: ToastFn;
}

export function ModulAktifUnitTab({ isSuperAdmin, onToast }: ModulAktifUnitTabProps) {
  const { kodeUnit, namaUnit, modulAktif, unitError, setModulAktifLocal, refreshUnitConfig } =
    useUnitConfig();

  const [draft, setDraft] = useState<ModulAktifMap>(modulAktif);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDraft(normalizeModulAktif(modulAktif));
    }, 0);
    return () => clearTimeout(timer);
  }, [modulAktif]);

  const activeCount = useMemo(
    () => MODUL_AKTIF_META.filter((m) => draft[m.key]).length,
    [draft]
  );

  const hasChanges = useMemo(
    () => MODUL_AKTIF_META.some((m) => Boolean(draft[m.key]) !== Boolean(modulAktif[m.key])),
    [draft, modulAktif]
  );

  const handleToggle = (key: ModulAktifKey) => {
    if (!isSuperAdmin) return;
    setDraft((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSetAll = (value: boolean) => {
    if (!isSuperAdmin) return;
    const next = { ...draft };
    MODUL_AKTIF_META.forEach((m) => {
      next[m.key] = value;
    });
    setDraft(next);
  };

  const handleSave = async () => {
    if (!isSuperAdmin) return;
    setSaving(true);
    try {
      const updatedAt = new Date().toISOString();
      const { data: updatedRows, error: updateError } = await supabase
        .from('master_unit_asrama')
        .update({
          modul_aktif: draft,
          updated_at: updatedAt,
        })
        .eq('kode_unit', ACTIVE_UNIT_KODE)
        .select('kode_unit, nama_asrama, jenjang, gender, aktif, modul_aktif, created_at, updated_at');

      if (updateError) {
        onToast(
          'error',
          `Gagal menyimpan saklar modul unit (${updateError.code || 'NO_CODE'}): ${updateError.message}`
        );
        return;
      }

      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        const { error: upsertError } = await supabase
          .from('master_unit_asrama')
          .upsert(
            {
              kode_unit: ACTIVE_UNIT_KODE,
              nama_asrama: namaUnit || getUnitDisplayName(ACTIVE_UNIT_KODE),
              aktif: true,
              modul_aktif: draft,
              updated_at: updatedAt,
            },
            { onConflict: 'kode_unit' }
          );

        if (upsertError) {
          onToast(
            'error',
            `Gagal menyimpan saklar modul unit (${upsertError.code || 'NO_CODE'}): ${upsertError.message}`
          );
          return;
        }
      }

      setModulAktifLocal(draft);
      dispatchUnitConfigUpdated(draft);
      await refreshUnitConfig();
      onToast(
        'success',
        `Modul aktif unit ${namaUnit} berhasil disimpan! Sidebar & form hak akses diperbarui.`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {!isSuperAdmin && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 flex items-center gap-2 font-semibold">
          <Lock className="w-4 h-4 shrink-0" />
          Mode Baca Saja: Hanya Admin Utama (Super Admin) yang dapat mengubah saklar modul aktif unit.
        </div>
      )}

      {unitError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 space-y-1">
          <div className="font-bold">
            Gagal membaca <span className="font-mono">master_unit_asrama</span>
            {unitError.code ? ` (Kode: ${unitError.code})` : ''}
          </div>
          <div className="font-mono text-[11px] break-words">{unitError.message}</div>
        </div>
      )}

      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 siap-text-accent shrink-0" />
              Modul Aktif Unit: {namaUnit}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kode unit aktif: <span className="font-mono font-semibold text-slate-700">{kodeUnit}</span> &middot;{' '}
              <span className="font-semibold siap-text-accent">
                {activeCount}/{MODUL_AKTIF_META.length} modul aktif
              </span>
              . Modul yang dinonaktifkan otomatis disembunyikan dari sidebar navigasi &amp; pilihan hak akses akun.
            </p>
          </div>

          {isSuperAdmin && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSetAll(true)}
                className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Aktifkan Semua
              </button>
              <button
                type="button"
                onClick={() => handleSetAll(false)}
                className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Nonaktifkan Semua
              </button>
              <button
                type="button"
                disabled={saving || !hasChanges}
                onClick={() => void handleSave()}
                className="min-h-[36px] px-4 py-1.5 siap-btn-primary disabled:opacity-50 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Saklar Modul'}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {MODUL_AKTIF_META.map((mod) => {
            const enabled = Boolean(draft[mod.key]);
            return (
              <button
                key={mod.key}
                type="button"
                disabled={!isSuperAdmin}
                onClick={() => handleToggle(mod.key)}
                className={`text-left p-4 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                  enabled
                    ? 'bg-emerald-50/40 border-emerald-200 hover:border-emerald-300'
                    : 'bg-slate-50 border-slate-200 opacity-75 hover:opacity-100'
                } ${isSuperAdmin ? 'cursor-pointer' : 'cursor-not-allowed'}`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900">{mod.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                    {mod.description}
                  </div>
                  <div className="mt-1.5 text-[10px] font-mono text-slate-400">
                    key: {mod.key}
                  </div>
                </div>
                <span className="shrink-0 mt-0.5 flex flex-col items-end gap-1">
                  {enabled ? (
                    <ToggleRight className="w-7 h-7 siap-text-accent" />
                  ) : (
                    <ToggleLeft className="w-7 h-7 text-slate-400" />
                  )}
                  <span
                    className={`text-[10px] font-bold ${
                      enabled ? 'siap-text-accent' : 'text-slate-400'
                    }`}
                  >
                    {enabled ? 'Aktif' : 'Off'}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {isSuperAdmin && hasChanges && (
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
            <span className="font-semibold text-amber-900">
              Ada perubahan saklar modul yang belum disimpan ke database unit.
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="min-h-[36px] px-4 py-1.5 siap-btn-primary rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Sekarang'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

/* ========================================================================== */
/* TAB: SUSUNAN DIVISI (master_divisi)                                        */
/* ========================================================================== */
interface SusunanDivisiTabProps {
  isSuperAdmin: boolean;
  onToast: ToastFn;
}

export function SusunanDivisiTab({ isSuperAdmin, onToast }: SusunanDivisiTabProps) {
  const { namaUnit } = useUnitConfig();
  const [rows, setRows] = useState<MasterDivisiItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MasterDivisiItem | null>(null);
  const [form, setForm] = useState({
    nama_divisi: '',
    kelompok: 'divisi' as KelompokDivisi,
    kode_modul_akses: '',
    urutan_tampil: 1,
    hitung_pengurus_aktif: true,
    aktif: true,
  });

  const loadDivisi = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('master_divisi')
        .select('*')
        .eq('kode_unit', ACTIVE_UNIT_KODE)
        .order('urutan_tampil', { ascending: true });

      if (error) {
        if (isMissingTableError(error)) {
          setTableMissing(true);
          setRows(buildDefaultDivisiSeed(ACTIVE_UNIT_KODE));
        } else {
          onToast('error', 'Gagal memuat susunan divisi: ' + error.message);
        }
        return;
      }

      setTableMissing(false);
      setRows((data as MasterDivisiItem[]) || []);
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDivisi();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDivisi]);

  const openAddModal = () => {
    setEditingItem(null);
    const nextOrder =
      rows.length > 0 ? Math.max(...rows.map((r) => Number(r.urutan_tampil || 0))) + 1 : 1;
    setForm({
      nama_divisi: '',
      kelompok: 'divisi',
      kode_modul_akses: '',
      urutan_tampil: nextOrder,
      hitung_pengurus_aktif: true,
      aktif: true,
    });
    setShowModal(true);
  };

  const openEditModal = (item: MasterDivisiItem) => {
    setEditingItem(item);
    setForm({
      nama_divisi: item.nama_divisi || '',
      kelompok: (item.kelompok as KelompokDivisi) || 'divisi',
      kode_modul_akses: item.kode_modul_akses || '',
      urutan_tampil: Number(item.urutan_tampil || 1),
      hitung_pengurus_aktif: Boolean(item.hitung_pengurus_aktif),
      aktif: Boolean(item.aktif),
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !form.nama_divisi.trim()) return;
    setSaving(true);
    try {
      const payload = {
        kode_unit: ACTIVE_UNIT_KODE,
        nama_divisi: form.nama_divisi.trim(),
        kelompok: form.kelompok,
        kode_modul_akses: form.kode_modul_akses || null,
        urutan_tampil: Number(form.urutan_tampil || 1),
        hitung_pengurus_aktif: form.hitung_pengurus_aktif,
        aktif: form.aktif,
        updated_at: new Date().toISOString(),
      };

      const { error } = editingItem
        ? await supabase.from('master_divisi').update(payload).eq('id', editingItem.id)
        : await supabase.from('master_divisi').insert([payload]);

      if (error) {
        onToast('error', 'Gagal menyimpan divisi: ' + error.message);
        return;
      }

      setShowModal(false);
      onToast(
        'success',
        editingItem
          ? `Divisi "${payload.nama_divisi}" diperbarui.`
          : `Divisi "${payload.nama_divisi}" ditambahkan.`
      );
      await loadDivisi();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAktif = async (item: MasterDivisiItem) => {
    if (!isSuperAdmin || tableMissing) return;
    setTogglingId(item.id);
    const nextAktif = !item.aktif;
    const { error } = await supabase
      .from('master_divisi')
      .update({ aktif: nextAktif, updated_at: new Date().toISOString() })
      .eq('id', item.id);
    setTogglingId(null);
    if (error) {
      onToast('error', 'Gagal mengubah status divisi: ' + error.message);
      return;
    }
    setRows((prev) => prev.map((r) => (r.id === item.id ? { ...r, aktif: nextAktif } : r)));
    onToast('success', `Divisi "${item.nama_divisi}" sekarang ${nextAktif ? 'Aktif' : 'Nonaktif'}.`);
  };

  const handleDelete = async (item: MasterDivisiItem) => {
    if (!isSuperAdmin || tableMissing) return;
    const { error } = await supabase.from('master_divisi').delete().eq('id', item.id);
    if (error) {
      onToast('error', 'Gagal menghapus divisi: ' + error.message);
      return;
    }
    setRows((prev) => prev.filter((r) => r.id !== item.id));
    onToast('success', `Divisi "${item.nama_divisi}" dihapus.`);
  };

  return (
    <div className="space-y-6">
      {!isSuperAdmin && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 flex items-center gap-2 font-semibold">
          <Lock className="w-4 h-4 shrink-0" />
          Mode Baca Saja: Pengelolaan susunan divisi khusus untuk Admin Utama (Super Admin).
        </div>
      )}

      {tableMissing && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900">
          Tabel <span className="font-mono font-bold">master_divisi</span> belum tersedia di Supabase. Menampilkan susunan divisi default sebagai pratinjau.
        </div>
      )}

      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 siap-text-accent shrink-0" />
              Susunan Divisi &amp; Struktur Pengurus ({namaUnit})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unit aktif: <span className="font-mono font-semibold text-slate-700">{ACTIVE_UNIT_KODE}</span> &middot; Atur nama divisi, kelompok struktur, kaitan modul akses, urutan tampil, dan perhitungan pengurus aktif.
            </p>
          </div>
          {isSuperAdmin && !tableMissing && (
            <button
              type="button"
              onClick={openAddModal}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 siap-btn-primary text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Divisi
            </button>
          )}
        </div>

        {loading ? (
          <div className="h-40 rounded-xl bg-slate-100 animate-pulse" />
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Belum ada divisi terdaftar untuk unit {namaUnit}.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {rows.map((item) => (
                <div
                  key={item.id}
                  className={`p-3.5 space-y-2 text-xs ${item.aktif ? 'bg-white' : 'bg-slate-50/70 opacity-75'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">
                        {item.urutan_tampil}. {item.nama_divisi}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatKelompokLabel(item.kelompok)} &middot; Modul: {formatModulAksesLabel(item.kode_modul_akses)}
                      </div>
                    </div>
                    <span className={`text-[11px] font-bold shrink-0 ${item.aktif ? 'siap-text-accent' : 'text-slate-400'}`}>
                      {item.aktif ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Hitung pengurus aktif:{' '}
                    <span className="font-semibold text-slate-700">
                      {item.hitung_pengurus_aktif ? 'Ya' : 'Tidak'}
                    </span>
                  </div>
                  {isSuperAdmin && !tableMissing && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="flex-1 min-h-[36px] px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={togglingId === item.id}
                        onClick={() => void handleToggleAktif(item)}
                        className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {item.aktif ? <ToggleRight className="w-4 h-4 siap-text-accent" /> : <ToggleLeft className="w-4 h-4 text-slate-400" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        aria-label={`Hapus ${item.nama_divisi}`}
                        className="min-h-[36px] px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600 text-[11px]">
                  <tr>
                    <th className="py-3 px-3 w-16 text-center">Urut</th>
                    <th className="py-3 px-4">Nama Divisi</th>
                    <th className="py-3 px-3">Kelompok</th>
                    <th className="py-3 px-3">Modul Akses</th>
                    <th className="py-3 px-3 whitespace-nowrap">Hitung Aktif</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((item) => (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/70 ${item.aktif ? 'bg-white' : 'bg-slate-50/50 text-slate-400'}`}
                    >
                      <td className="py-3 px-3 text-center font-mono font-bold tabular-nums">
                        {item.urutan_tampil}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">{item.nama_divisi}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {formatKelompokLabel(item.kelompok)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-[11px] text-slate-600">
                        {formatModulAksesLabel(item.kode_modul_akses)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={item.hitung_pengurus_aktif ? 'font-semibold siap-text-accent' : 'text-slate-400'}>
                          {item.hitung_pengurus_aktif ? 'Ya' : 'Tidak'}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isSuperAdmin && !tableMissing ? (
                          <button
                            type="button"
                            disabled={togglingId === item.id}
                            onClick={() => void handleToggleAktif(item)}
                            className="inline-flex items-center gap-1.5 font-semibold cursor-pointer hover:underline"
                          >
                            {item.aktif ? (
                              <>
                                <ToggleRight className="w-4 h-4 siap-text-accent" />
                                <span className="siap-text-accent">Aktif</span>
                              </>
                            ) : (
                              <>
                                <ToggleLeft className="w-4 h-4 text-slate-400" />
                                <span className="text-slate-500">Nonaktif</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span className={item.aktif ? 'siap-text-accent font-semibold' : 'text-slate-400'}>
                            {item.aktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isSuperAdmin && !tableMissing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(item)}
                              aria-label={`Hapus ${item.nama_divisi}`}
                              className="px-2 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Terkunci</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-900 text-white px-6 py-4 flex justify-between items-center">
              <h3 className="font-bold text-sm">
                {editingItem ? 'Edit Divisi Pengurus' : 'Tambah Divisi Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Tutup modal divisi"
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 text-xs">
              <div>
                <label htmlFor="divisi_nama" className="font-bold text-slate-700 block mb-1">
                  Nama Divisi *
                </label>
                <input
                  id="divisi_nama"
                  type="text"
                  required
                  placeholder="Contoh: Sie Pendidikan / Musyrif Gedung A"
                  value={form.nama_divisi}
                  onChange={(e) => setForm({ ...form, nama_divisi: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="divisi_kelompok" className="font-bold text-slate-700 block mb-1">
                    Kelompok *
                  </label>
                  <select
                    id="divisi_kelompok"
                    value={form.kelompok}
                    onChange={(e) =>
                      setForm({ ...form, kelompok: e.target.value as KelompokDivisi })
                    }
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    {KELOMPOK_DIVISI_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="divisi_urutan" className="font-bold text-slate-700 block mb-1">
                    Urutan Tampil *
                  </label>
                  <input
                    id="divisi_urutan"
                    type="number"
                    min={1}
                    required
                    value={form.urutan_tampil}
                    onChange={(e) =>
                      setForm({ ...form, urutan_tampil: Number(e.target.value || 1) })
                    }
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="divisi_modul" className="font-bold text-slate-700 block mb-1">
                  Hubungkan ke Modul Akses
                </label>
                <select
                  id="divisi_modul"
                  value={form.kode_modul_akses}
                  onChange={(e) => setForm({ ...form, kode_modul_akses: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                >
                  {KODE_MODUL_AKSES_OPTIONS.map((opt) => (
                    <option key={opt.value || 'none'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.hitung_pengurus_aktif}
                    onChange={(e) =>
                      setForm({ ...form, hitung_pengurus_aktif: e.target.checked })
                    }
                    className="accent-emerald-700"
                  />
                  <span className="font-semibold text-slate-700">
                    Hitung dalam statistik pengurus aktif
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.aktif}
                    onChange={(e) => setForm({ ...form, aktif: e.target.checked })}
                    className="accent-emerald-700"
                  />
                  <span className="font-semibold text-slate-700">Divisi aktif</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Divisi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================================================================== */
/* TAB: DOMPET & POS PEMBAYARAN CUSTOM (master_dompet & master_pos_pembayaran)*/
/* ========================================================================== */
interface DompetPosPembayaranTabProps {
  canManage: boolean;
  todayStr: string;
  masterItems: MasterPembayaranItem[];
  riwayatMap: Record<string, TarifRiwayatItem[]>;
  onRefreshLegacyMaster: () => Promise<void>;
  onToast: ToastFn;
}

export function DompetPosPembayaranTab({
  canManage,
  todayStr,
  masterItems,
  riwayatMap,
  onRefreshLegacyMaster,
  onToast,
}: DompetPosPembayaranTabProps) {
  const { namaUnit } = useUnitConfig();
  const [dompetList, setDompetList] = useState<MasterDompetItem[]>([]);
  const [posList, setPosList] = useState<MasterPosPembayaranItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dompetTableMissing, setDompetTableMissing] = useState(false);
  const [dompetError, setDompetError] = useState<{ code?: string; message: string } | null>(null);
  const [posTableMissing, setPosTableMissing] = useState(false);
  const [posError, setPosError] = useState<{ code?: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingPosId, setTogglingPosId] = useState<string | null>(null);

  // Modal Dompet
  const [showDompetModal, setShowDompetModal] = useState(false);
  const [editingDompet, setEditingDompet] = useState<MasterDompetItem | null>(null);
  const [dompetForm, setDompetForm] = useState({
    nama_dompet: '',
    jenis: 'tunai' as JenisDompet,
    nama_bank: '',
    nomor_rekening: '',
    atas_nama: '',
    aktif: true,
  });

  // Modal Tambah Pos Pembayaran Custom Baru
  const [showPosModal, setShowPosModal] = useState(false);
  const [posForm, setPosForm] = useState({
    nama_item: '',
    jenis_tagihan: 'tahunan' as JenisTagihanPos,
    dompet_id: '',
    nominal_default: 0,
    wajib_ndalem: false,
    kode_sinkron_akademik: '' as KodeSinkronAkademik,
    berlaku_mulai: todayStr || new Date().toISOString().split('T')[0],
  });

  // Modal Edit Nominal (dengan riwayat tanggal berlaku)
  const [editingPos, setEditingPos] = useState<MasterPosPembayaranItem | null>(null);
  const [editPosNominal, setEditPosNominal] = useState<number>(0);
  const [editPosBerlakuMulai, setEditPosBerlakuMulai] = useState<string>(todayStr);
  const [editPosCatatan, setEditPosCatatan] = useState<string>('');
  const [editPosDompetId, setEditPosDompetId] = useState<string>('');
  const [editPosWajibNdalem, setEditPosWajibNdalem] = useState<boolean>(false);
  const [editPosSinkron, setEditPosSinkron] = useState<KodeSinkronAkademik>('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dompetRes, posRes] = await Promise.all([
        supabase
          .from('master_dompet')
          .select('*')
          .eq('kode_unit', ACTIVE_UNIT_KODE)
          .order('urutan_tampil', { ascending: true }),
        supabase
          .from('master_pos_pembayaran')
          .select(
            'id, kode_unit, dompet_id, nama_item, jenis_tagihan, nominal_default, wajib_ndalem, kode_sinkron_akademik, aktif, created_at, updated_at'
          )
          .eq('kode_unit', ACTIVE_UNIT_KODE)
          .order('created_at', { ascending: true }),
      ]);

      if (dompetRes.error) {
        setDompetError({
          code: dompetRes.error.code ? String(dompetRes.error.code) : undefined,
          message: String(dompetRes.error.message || 'Unknown Supabase error'),
        });
        setDompetTableMissing(true);
        setDompetList(buildDefaultDompetSeed(ACTIVE_UNIT_KODE));
      } else {
        setDompetError(null);
        setDompetTableMissing(false);
        setDompetList((dompetRes.data as MasterDompetItem[]) || []);
      }

      if (posRes.error) {
        setPosError({
          code: posRes.error.code ? String(posRes.error.code) : undefined,
          message: String(posRes.error.message || 'Unknown Supabase error'),
        });
        setPosTableMissing(true);
        setPosList(buildDefaultPosPembayaranSeed(ACTIVE_UNIT_KODE));
      } else {
        setPosError(null);
        setPosTableMissing(false);
        setPosList((posRes.data as MasterPosPembayaranItem[]) || []);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setPosError({ message: msg });
      setPosTableMissing(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const dompetById = useMemo(() => {
    const map = new Map<string, MasterDompetItem>();
    dompetList.forEach((d) => map.set(d.id, d));
    return map;
  }, [dompetList]);

  const findLegacyItemForPos = useCallback(
    (pos: MasterPosPembayaranItem): MasterPembayaranItem | undefined => {
      const sinkronMatch = (pos.kode_sinkron_akademik || '').trim().toLowerCase();
      const nameMatch = pos.nama_item.trim().toLowerCase();
      return masterItems.find((m) => {
        const mk = m.kode.trim().toLowerCase();
        const mn = m.nama_item.trim().toLowerCase();
        if (sinkronMatch && mk === sinkronMatch) return true;
        return mn === nameMatch;
      });
    },
    [masterItems]
  );

  /* --- Dompet CRUD --- */
  const openAddDompet = () => {
    setEditingDompet(null);
    setDompetForm({
      nama_dompet: '',
      jenis: 'tunai',
      nama_bank: '',
      nomor_rekening: '',
      atas_nama: '',
      aktif: true,
    });
    setShowDompetModal(true);
  };

  const openEditDompet = (item: MasterDompetItem) => {
    setEditingDompet(item);
    setDompetForm({
      nama_dompet: item.nama_dompet || '',
      jenis: (item.jenis as JenisDompet) || 'tunai',
      nama_bank: item.nama_bank || '',
      nomor_rekening: item.nomor_rekening || '',
      atas_nama: item.atas_nama || '',
      aktif: Boolean(item.aktif),
    });
    setShowDompetModal(true);
  };

  const handleSaveDompet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !dompetForm.nama_dompet.trim()) return;
    setSaving(true);
    try {
      const payload = {
        kode_unit: ACTIVE_UNIT_KODE,
        kode_dompet: editingDompet?.kode_dompet || slugifyKode(dompetForm.nama_dompet, 'dompet'),
        nama_dompet: dompetForm.nama_dompet.trim(),
        jenis: dompetForm.jenis,
        nama_bank: dompetForm.jenis === 'bank' ? dompetForm.nama_bank.trim() : '',
        nomor_rekening: dompetForm.jenis === 'bank' ? dompetForm.nomor_rekening.trim() : '',
        atas_nama: dompetForm.jenis === 'bank' ? dompetForm.atas_nama.trim() : '',
        urutan_tampil: editingDompet?.urutan_tampil || dompetList.length + 1,
        aktif: dompetForm.aktif,
        updated_at: new Date().toISOString(),
      };

      const { error } = editingDompet
        ? await supabase.from('master_dompet').update(payload).eq('id', editingDompet.id)
        : await supabase.from('master_dompet').insert([payload]);

      if (error) {
        onToast('error', 'Gagal menyimpan dompet: ' + error.message);
        return;
      }

      setShowDompetModal(false);
      dispatchUnitConfigUpdated();
      onToast(
        'success',
        editingDompet
          ? `Dompet "${payload.nama_dompet}" diperbarui.`
          : `Dompet "${payload.nama_dompet}" ditambahkan.`
      );
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  /* --- Pos Pembayaran CRUD --- */
  const openAddPosModal = () => {
    const firstActiveDompet = dompetList.find((d) => d.aktif) || dompetList[0];
    setPosForm({
      nama_item: '',
      jenis_tagihan: 'tahunan',
      dompet_id: firstActiveDompet?.id || '',
      nominal_default: 0,
      wajib_ndalem: false,
      kode_sinkron_akademik: '',
      berlaku_mulai: todayStr || new Date().toISOString().split('T')[0],
    });
    setShowPosModal(true);
  };

  const handleCreatePos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !posForm.nama_item.trim()) return;
    setSaving(true);
    try {
      const selectedDompet = dompetById.get(posForm.dompet_id) || null;
      const legacyDompetKey = mapDompetToLegacyKey(selectedDompet);
      const effectiveDate = posForm.berlaku_mulai || todayStr || new Date().toISOString().split('T')[0];
      const generatedKode =
        posForm.kode_sinkron_akademik ||
        `custom_${slugifyKode(posForm.nama_item)}_${Date.now().toString().slice(-4)}`;

      const { error: posErr } = await supabase.from('master_pos_pembayaran').insert([
        {
          kode_unit: ACTIVE_UNIT_KODE,
          dompet_id: posForm.dompet_id || null,
          nama_item: posForm.nama_item.trim(),
          jenis_tagihan: posForm.jenis_tagihan,
          nominal_default: Number(posForm.nominal_default || 0),
          wajib_ndalem: posForm.wajib_ndalem,
          kode_sinkron_akademik: posForm.kode_sinkron_akademik || null,
          aktif: true,
          updated_at: new Date().toISOString(),
        },
      ]);

      if (posErr) {
        onToast(
          'error',
          `Gagal menambah item pembayaran (${posErr.code || 'NO_CODE'}): ${posErr.message}`
        );
        return;
      }

      // Sinkronkan juga ke master_pembayaran & master_pembayaran_riwayat agar riwayat tanggal berlaku tetap utuh
      const legacyPeriode: 'bulanan' | 'tahunan' =
        posForm.jenis_tagihan === 'bulanan' ? 'bulanan' : 'tahunan';

      const { data: legacyCreated } = await supabase
        .from('master_pembayaran')
        .upsert(
          [
            {
              kode: generatedKode,
              nama_item: posForm.nama_item.trim(),
              tipe_periode: legacyPeriode,
              kategori_santri: 'semua',
              dompet_tujuan: legacyDompetKey,
              wajib_ndalem: posForm.wajib_ndalem,
              aktif: true,
              urutan: masterItems.length + 1,
            },
          ],
          { onConflict: 'kode' }
        )
        .select('id')
        .maybeSingle();

      if (legacyCreated && (legacyCreated as { id?: string }).id) {
        await supabase.from('master_pembayaran_riwayat').insert([
          {
            item_id: String((legacyCreated as { id: string }).id),
            nominal: Number(posForm.nominal_default || 0),
            berlaku_mulai: effectiveDate,
            catatan: `Tarif awal pos custom (${namaUnit})`,
          },
        ]);
      }

      setShowPosModal(false);
      dispatchUnitConfigUpdated();
      await Promise.all([loadData(), onRefreshLegacyMaster()]);
      onToast(
        'success',
        `Pembayaran "${posForm.nama_item.trim()}" berhasil ditambahkan & langsung tersedia di Keuangan!`
      );
    } finally {
      setSaving(false);
    }
  };

  const openEditPosModal = (pos: MasterPosPembayaranItem, currentNominal: number) => {
    setEditingPos(pos);
    setEditPosNominal(currentNominal);
    setEditPosBerlakuMulai(todayStr || new Date().toISOString().split('T')[0]);
    setEditPosCatatan('');
    setEditPosDompetId(pos.dompet_id || '');
    setEditPosWajibNdalem(Boolean(pos.wajib_ndalem));
    setEditPosSinkron((pos.kode_sinkron_akademik as KodeSinkronAkademik) || '');
  };

  const handleSaveEditPos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !editingPos) return;
    setSaving(true);
    try {
      const effectiveDate = editPosBerlakuMulai || todayStr || new Date().toISOString().split('T')[0];
      const nextNominal = Number(editPosNominal || 0);
      const selectedDompet = dompetById.get(editPosDompetId) || null;
      const legacyDompetKey = mapDompetToLegacyKey(selectedDompet);

      const { error: updErr } = await supabase
        .from('master_pos_pembayaran')
        .update({
          dompet_id: editPosDompetId || null,
          nominal_default: nextNominal,
          wajib_ndalem: editPosWajibNdalem,
          kode_sinkron_akademik: editPosSinkron || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', editingPos.id);

      if (updErr) {
        onToast(
          'error',
          `Gagal memperbarui pos pembayaran (${updErr.code || 'NO_CODE'}): ${updErr.message}`
        );
        return;
      }

      // Pastikan riwayat tanggal berlaku tercatat di master_pembayaran_riwayat
      const legacyItem = findLegacyItemForPos(editingPos);
      let targetItemId = legacyItem && !legacyItem.id.startsWith('seed-') ? legacyItem.id : '';

      if (!targetItemId) {
        const kodeSync = editPosSinkron || `custom_${slugifyKode(editingPos.nama_item)}`;
        const { data: ensured } = await supabase
          .from('master_pembayaran')
          .upsert(
            [
              {
                kode: kodeSync,
                nama_item: editingPos.nama_item,
                tipe_periode: editingPos.jenis_tagihan === 'bulanan' ? 'bulanan' : 'tahunan',
                kategori_santri: 'semua',
                dompet_tujuan: legacyDompetKey,
                wajib_ndalem: editPosWajibNdalem,
                aktif: editingPos.aktif,
                urutan: masterItems.length + 1,
              },
            ],
            { onConflict: 'kode' }
          )
          .select('id')
          .maybeSingle();
        if (ensured && (ensured as { id?: string }).id) {
          targetItemId = String((ensured as { id: string }).id);
        }
      } else {
        await supabase
          .from('master_pembayaran')
          .update({
            dompet_tujuan: legacyDompetKey,
            wajib_ndalem: editPosWajibNdalem,
          })
          .eq('id', targetItemId);
      }

      if (targetItemId) {
        await supabase.from('master_pembayaran_riwayat').insert([
          {
            item_id: targetItemId,
            nominal: nextNominal,
            berlaku_mulai: effectiveDate,
            catatan: editPosCatatan.trim() || `Penyesuaian tarif per ${effectiveDate}`,
          },
        ]);
      }

      setEditingPos(null);
      dispatchUnitConfigUpdated();
      await Promise.all([loadData(), onRefreshLegacyMaster()]);
      onToast(
        'success',
        `Tarif "${editingPos.nama_item}" diperbarui mulai ${effectiveDate} (tagihan bulan sebelumnya aman).`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePosAktif = async (pos: MasterPosPembayaranItem) => {
    if (!canManage || posTableMissing) return;
    setTogglingPosId(pos.id);
    const nextAktif = !pos.aktif;
    const { error } = await supabase
      .from('master_pos_pembayaran')
      .update({ aktif: nextAktif, updated_at: new Date().toISOString() })
      .eq('id', pos.id);

    const legacyItem = findLegacyItemForPos(pos);
    if (!error && legacyItem && !legacyItem.id.startsWith('seed-')) {
      await supabase.from('master_pembayaran').update({ aktif: nextAktif }).eq('id', legacyItem.id);
    }

    setTogglingPosId(null);
    if (error) {
      onToast(
        'error',
        `Gagal mengubah status pos pembayaran (${error.code || 'NO_CODE'}): ${error.message}`
      );
      return;
    }
    setPosList((prev) => prev.map((p) => (p.id === pos.id ? { ...p, aktif: nextAktif } : p)));
    dispatchUnitConfigUpdated();
    await onRefreshLegacyMaster();
    onToast(
      'success',
      `"${pos.nama_item}" sekarang ${nextAktif ? 'Aktif' : 'Nonaktif'}.`
    );
  };

  return (
    <div className="space-y-6">
      {!canManage && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 flex items-center gap-2 font-semibold">
          <Lock className="w-4 h-4 shrink-0" />
          Mode Baca Saja: Pengelolaan dompet &amp; pos pembayaran khusus untuk Admin Utama &amp; Pengurus Keuangan.
        </div>
      )}

      {(dompetError || posError) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 space-y-2">
          {dompetError && (
            <div>
              <div className="font-bold">
                Gagal membaca <span className="font-mono">master_dompet</span>
                {dompetError.code ? ` (Kode: ${dompetError.code})` : ''}
              </div>
              <div className="font-mono text-[11px] break-words">{dompetError.message}</div>
            </div>
          )}
          {posError && (
            <div>
              <div className="font-bold">
                Gagal membaca <span className="font-mono">master_pos_pembayaran</span>
                {posError.code ? ` (Kode: ${posError.code})` : ''}
              </div>
              <div className="font-mono text-[11px] break-words">{posError.message}</div>
            </div>
          )}
        </div>
      )}

      {/* BAGIAN A: KELOLA DOMPET (master_dompet) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Landmark className="w-4 h-4 siap-text-accent shrink-0" />
              a. Kelola Dompet ({namaUnit})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur kas tunai dan rekening bank tujuan penerimaan unit <span className="font-mono font-semibold">{ACTIVE_UNIT_KODE}</span>.
            </p>
          </div>
          {canManage && !dompetTableMissing && (
            <button
              type="button"
              onClick={openAddDompet}
              className="w-full sm:w-auto min-h-[38px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Dompet
            </button>
          )}
        </div>

        {loading ? (
          <div className="h-28 rounded-xl bg-slate-100 animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {dompetList.map((d) => (
              <div
                key={d.id}
                className={`p-4 rounded-xl border flex items-start justify-between gap-3 ${
                  d.aktif ? 'bg-slate-50/60 border-slate-200' : 'bg-slate-50 border-slate-200 opacity-65'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    {d.jenis === 'bank' ? (
                      <Landmark className="w-4 h-4 text-sky-700 shrink-0" />
                    ) : (
                      <Banknote className="w-4 h-4 siap-text-accent shrink-0" />
                    )}
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {d.nama_dompet}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Jenis: <span className="font-semibold text-slate-700 uppercase">{d.jenis}</span>
                    {!d.aktif && <span className="ml-2 text-rose-600 font-semibold">(Nonaktif)</span>}
                  </div>
                  {d.jenis === 'bank' && (
                    <div className="text-[11px] text-slate-600 space-y-0.5 pt-1">
                      <div>
                        Bank: <span className="font-semibold">{d.nama_bank || '-'}</span>
                      </div>
                      <div className="font-mono tabular-nums">
                        No. Rek: <span className="font-semibold">{d.nomor_rekening || '-'}</span>
                      </div>
                      <div>
                        Atas Nama: <span className="font-semibold">{d.atas_nama || '-'}</span>
                      </div>
                    </div>
                  )}
                </div>

                {canManage && !dompetTableMissing && (
                  <button
                    type="button"
                    onClick={() => openEditDompet(d)}
                    className="px-2.5 py-1.5 bg-white hover:bg-amber-50 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* BAGIAN B: POS PEMBAYARAN CUSTOM (master_pos_pembayaran) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Wallet className="w-4 h-4 siap-text-accent shrink-0" />
              b. Pos Pembayaran Custom ({namaUnit})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tambahkan item pembayaran bebas (mis. Ujian Praktik, Seragam, Ziarah) dan hubungkan ke dompet tujuan. Perubahan tarif tetap mencatat tanggal berlaku di riwayat agar tagihan bulan sebelumnya aman.
            </p>
          </div>
          {canManage && !posTableMissing && (
            <button
              type="button"
              onClick={openAddPosModal}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 siap-btn-primary text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              + Tambah Pembayaran Baru
            </button>
          )}
        </div>

        {loading ? (
          <div className="h-44 rounded-xl bg-slate-100 animate-pulse" />
        ) : posList.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Belum ada pos pembayaran custom untuk unit {namaUnit}.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {posList.map((pos) => {
                const legacy = findLegacyItemForPos(pos);
                const riwayat = legacy ? riwayatMap[legacy.id] || [] : [];
                const activeNominal =
                  riwayat.length > 0
                    ? getTarifAktifFromRiwayat(riwayat, todayStr).nominal
                    : Number(pos.nominal_default || 0);
                const dompet = pos.dompet_id ? dompetById.get(pos.dompet_id) : undefined;
                return (
                  <div
                    key={pos.id}
                    className={`p-3.5 space-y-2 text-xs ${pos.aktif ? 'bg-white' : 'bg-slate-50/70 opacity-75'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">{pos.nama_item}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {formatJenisTagihanLabel(pos.jenis_tagihan)} &middot;{' '}
                          {dompet?.nama_dompet || 'Belum dipilih'} &middot;{' '}
                          {pos.wajib_ndalem ? 'Ndalem Wajib' : 'Ndalem Opsional'}
                        </div>
                        {pos.kode_sinkron_akademik && (
                          <div className="text-[10px] font-mono text-indigo-700 mt-0.5">
                            Sinkron: {pos.kode_sinkron_akademik}
                          </div>
                        )}
                      </div>
                      <span className={`text-[11px] font-bold shrink-0 ${pos.aktif ? 'siap-text-accent' : 'text-slate-400'}`}>
                        {pos.aktif ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <div className="font-mono font-extrabold siap-text-accent text-sm tabular-nums">
                      {formatRp(activeNominal)}
                    </div>
                    {riwayat.length > 0 && (
                      <div className="text-[10px] text-slate-400 flex items-center gap-1">
                        <History className="w-3 h-3 shrink-0" />
                        {formatRp(riwayat[0].nominal)} (mulai {riwayat[0].berlaku_mulai})
                      </div>
                    )}
                    {canManage && !posTableMissing && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditPosModal(pos, activeNominal)}
                          className="flex-1 min-h-[36px] px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit Nominal
                        </button>
                        <button
                          type="button"
                          disabled={togglingPosId === pos.id}
                          onClick={() => void handleTogglePosAktif(pos)}
                          className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {pos.aktif ? (
                            <ToggleRight className="w-4 h-4 siap-text-accent" />
                          ) : (
                            <ToggleLeft className="w-4 h-4 text-slate-400" />
                          )}
                          {pos.aktif ? 'Nonaktif' : 'Aktifkan'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600 text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Nama Item Pembayaran</th>
                    <th className="py-3 px-3 whitespace-nowrap">Jenis Tagihan</th>
                    <th className="py-3 px-3 whitespace-nowrap">Dompet Tujuan</th>
                    <th className="py-3 px-3 whitespace-nowrap">Wajib Ndalem</th>
                    <th className="py-3 px-3 whitespace-nowrap">Sinkron Akademik</th>
                    <th className="py-3 px-3 whitespace-nowrap">Nominal &amp; Riwayat</th>
                    <th className="py-3 px-3 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {posList.map((pos) => {
                    const legacy = findLegacyItemForPos(pos);
                    const riwayat = legacy ? riwayatMap[legacy.id] || [] : [];
                    const activeNominal =
                      riwayat.length > 0
                        ? getTarifAktifFromRiwayat(riwayat, todayStr).nominal
                        : Number(pos.nominal_default || 0);
                    const dompet = pos.dompet_id ? dompetById.get(pos.dompet_id) : undefined;
                    return (
                      <tr
                        key={pos.id}
                        className={`hover:bg-slate-50/70 ${pos.aktif ? 'bg-white' : 'bg-slate-50/50 text-slate-400'}`}
                      >
                        <td className="py-3 px-4 font-bold text-slate-900">{pos.nama_item}</td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {formatJenisTagihanLabel(pos.jenis_tagihan)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-[11px] text-slate-600">
                          {dompet?.nama_dompet || '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={pos.wajib_ndalem ? 'font-semibold siap-text-accent' : 'text-slate-500'}>
                            {pos.wajib_ndalem ? 'Ya' : 'Tidak'}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-mono text-[11px] text-slate-600">
                          {pos.kode_sinkron_akademik || '—'}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono font-extrabold siap-text-accent tabular-nums whitespace-nowrap">
                            {formatRp(activeNominal)}
                          </div>
                          {riwayat.length > 0 && (
                            <div className="text-[10px] text-slate-400 flex items-center gap-1 whitespace-nowrap tabular-nums mt-0.5">
                              <History className="w-2.5 h-2.5 shrink-0" />
                              {formatRp(riwayat[0].nominal)} (mulai {riwayat[0].berlaku_mulai})
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {canManage && !posTableMissing ? (
                            <button
                              type="button"
                              disabled={togglingPosId === pos.id}
                              onClick={() => void handleTogglePosAktif(pos)}
                              className="inline-flex items-center gap-1.5 font-semibold cursor-pointer hover:underline"
                            >
                              {pos.aktif ? (
                                <>
                                  <ToggleRight className="w-4 h-4 siap-text-accent" />
                                  <span className="siap-text-accent">Aktif</span>
                                </>
                              ) : (
                                <>
                                  <ToggleLeft className="w-4 h-4 text-slate-400" />
                                  <span className="text-slate-500">Nonaktif</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <span className={pos.aktif ? 'siap-text-accent font-semibold' : 'text-slate-400'}>
                              {pos.aktif ? 'Aktif' : 'Nonaktif'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {canManage && !posTableMissing ? (
                            <button
                              type="button"
                              onClick={() => openEditPosModal(pos, activeNominal)}
                              className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Edit Nominal
                            </button>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Terkunci</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* MODAL TAMBAH / EDIT DOMPET */}
      {showDompetModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-900 text-white px-6 py-4 flex justify-between items-center">
              <h3 className="font-bold text-sm">
                {editingDompet ? 'Edit Dompet' : 'Tambah Dompet Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowDompetModal(false)}
                aria-label="Tutup modal dompet"
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDompet} className="p-6 space-y-4 text-xs">
              <div>
                <label htmlFor="dompet_nama" className="font-bold text-slate-700 block mb-1">
                  Nama Dompet *
                </label>
                <input
                  id="dompet_nama"
                  type="text"
                  required
                  placeholder="Contoh: Dompet Operasional / BSI Pondok"
                  value={dompetForm.nama_dompet}
                  onChange={(e) => setDompetForm({ ...dompetForm, nama_dompet: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label htmlFor="dompet_jenis" className="font-bold text-slate-700 block mb-1">
                  Jenis Dompet *
                </label>
                <select
                  id="dompet_jenis"
                  value={dompetForm.jenis}
                  onChange={(e) =>
                    setDompetForm({ ...dompetForm, jenis: e.target.value as JenisDompet })
                  }
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                >
                  <option value="tunai">Tunai (Kas)</option>
                  <option value="bank">Bank (Rekening Transfer)</option>
                </select>
              </div>

              {dompetForm.jenis === 'bank' && (
                <div className="space-y-3 p-3 rounded-xl bg-sky-50/70 border border-sky-200">
                  <div>
                    <label htmlFor="dompet_bank" className="font-bold text-slate-700 block mb-1">
                      Nama Bank
                    </label>
                    <input
                      id="dompet_bank"
                      type="text"
                      placeholder="Contoh: BSI / BRI / Mandiri"
                      value={dompetForm.nama_bank}
                      onChange={(e) => setDompetForm({ ...dompetForm, nama_bank: e.target.value })}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label htmlFor="dompet_norek" className="font-bold text-slate-700 block mb-1">
                      Nomor Rekening
                    </label>
                    <input
                      id="dompet_norek"
                      type="text"
                      placeholder="Contoh: 7123456789"
                      value={dompetForm.nomor_rekening}
                      onChange={(e) =>
                        setDompetForm({ ...dompetForm, nomor_rekening: e.target.value })
                      }
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="dompet_an" className="font-bold text-slate-700 block mb-1">
                      Atas Nama
                    </label>
                    <input
                      id="dompet_an"
                      type="text"
                      placeholder="Contoh: PP An-Nur 1 Bululawang"
                      value={dompetForm.atas_nama}
                      onChange={(e) => setDompetForm({ ...dompetForm, atas_nama: e.target.value })}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl"
                    />
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={dompetForm.aktif}
                  onChange={(e) => setDompetForm({ ...dompetForm, aktif: e.target.checked })}
                  className="accent-emerald-700"
                />
                <span className="font-semibold text-slate-700">Dompet aktif</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDompetModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Dompet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH PEMBAYARAN BARU (master_pos_pembayaran) */}
      {showPosModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-900 text-white px-6 py-4 flex justify-between items-center">
              <h3 className="font-bold text-sm">Tambah Pembayaran Baru</h3>
              <button
                type="button"
                onClick={() => setShowPosModal(false)}
                aria-label="Tutup modal tambah pembayaran"
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePos} className="p-6 space-y-4 text-xs">
              <div>
                <label htmlFor="pos_nama_item" className="font-bold text-slate-700 block mb-1">
                  Nama Item Pembayaran *
                </label>
                <input
                  id="pos_nama_item"
                  type="text"
                  required
                  placeholder="Contoh: Ujian Praktik, Seragam, Ziarah"
                  value={posForm.nama_item}
                  onChange={(e) => setPosForm({ ...posForm, nama_item: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pos_jenis" className="font-bold text-slate-700 block mb-1">
                    Jenis Tagihan *
                  </label>
                  <select
                    id="pos_jenis"
                    value={posForm.jenis_tagihan}
                    onChange={(e) =>
                      setPosForm({
                        ...posForm,
                        jenis_tagihan: e.target.value as JenisTagihanPos,
                      })
                    }
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    {JENIS_TAGIHAN_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pos_dompet" className="font-bold text-slate-700 block mb-1">
                    Dompet Tujuan *
                  </label>
                  <select
                    id="pos_dompet"
                    required
                    value={posForm.dompet_id}
                    onChange={(e) => setPosForm({ ...posForm, dompet_id: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    <option value="">— Pilih Dompet —</option>
                    {dompetList
                      .filter((d) => d.aktif)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nama_dompet} ({d.jenis === 'bank' ? 'Bank' : 'Tunai'})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pos_nominal" className="font-bold text-slate-700 block mb-1">
                    Nominal Default (Rp) *
                  </label>
                  <input
                    id="pos_nominal"
                    type="number"
                    required
                    min={0}
                    value={posForm.nominal_default}
                    onChange={(e) =>
                      setPosForm({ ...posForm, nominal_default: Number(e.target.value || 0) })
                    }
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="pos_berlaku" className="font-bold text-slate-700 block mb-1">
                    Berlaku Mulai *
                  </label>
                  <input
                    id="pos_berlaku"
                    type="date"
                    required
                    value={posForm.berlaku_mulai}
                    onChange={(e) => setPosForm({ ...posForm, berlaku_mulai: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="pos_ndalem" className="font-bold text-slate-700 block mb-1">
                  Status Wajib untuk Santri Ndalem
                </label>
                <select
                  id="pos_ndalem"
                  value={posForm.wajib_ndalem ? 'ya' : 'tidak'}
                  onChange={(e) =>
                    setPosForm({ ...posForm, wajib_ndalem: e.target.value === 'ya' })
                  }
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                >
                  <option value="tidak">Tidak (Opsional bagi Santri Ndalem)</option>
                  <option value="ya">Ya (Wajib bagi Santri Ndalem)</option>
                </select>
              </div>

              <div>
                <label htmlFor="pos_sinkron" className="font-bold text-slate-700 block mb-1">
                  Sinkron Akademik (Opsional)
                </label>
                <select
                  id="pos_sinkron"
                  value={posForm.kode_sinkron_akademik}
                  onChange={(e) =>
                    setPosForm({
                      ...posForm,
                      kode_sinkron_akademik: e.target.value as KodeSinkronAkademik,
                    })
                  }
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                >
                  {SINKRON_AKADEMIK_OPTIONS.map((opt) => (
                    <option key={opt.value || 'empty'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPosModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pembayaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDIT NOMINAL POS (dengan riwayat tanggal berlaku) */}
      {editingPos && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-900 text-white px-6 py-4 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-sm">Edit Nominal Pos Pembayaran</h3>
                <span className="text-[11px] text-emerald-200">{editingPos.nama_item}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditingPos(null)}
                aria-label="Tutup modal edit nominal"
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditPos} className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
                <strong>Aturan Riwayat Tarif Aman:</strong> Perubahan nominal dicatat pada{' '}
                <span className="font-mono">master_pembayaran_riwayat</span> mulai tanggal berlaku agar tagihan bulan sebelumnya tidak ikut berubah.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit_pos_nominal" className="font-bold text-slate-700 block mb-1">
                    Nominal Baru (Rp) *
                  </label>
                  <input
                    id="edit_pos_nominal"
                    type="number"
                    required
                    min={0}
                    value={editPosNominal}
                    onChange={(e) => setEditPosNominal(Number(e.target.value || 0))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="edit_pos_berlaku" className="font-bold text-slate-700 block mb-1">
                    Berlaku Mulai *
                  </label>
                  <input
                    id="edit_pos_berlaku"
                    type="date"
                    required
                    value={editPosBerlakuMulai}
                    onChange={(e) => setEditPosBerlakuMulai(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit_pos_dompet" className="font-bold text-slate-700 block mb-1">
                  Dompet Tujuan
                </label>
                <select
                  id="edit_pos_dompet"
                  value={editPosDompetId}
                  onChange={(e) => setEditPosDompetId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                >
                  <option value="">— Pilih Dompet —</option>
                  {dompetList.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nama_dompet} ({d.jenis === 'bank' ? 'Bank' : 'Tunai'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit_pos_ndalem" className="font-bold text-slate-700 block mb-1">
                    Wajib Santri Ndalem
                  </label>
                  <select
                    id="edit_pos_ndalem"
                    value={editPosWajibNdalem ? 'ya' : 'tidak'}
                    onChange={(e) => setEditPosWajibNdalem(e.target.value === 'ya')}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    <option value="tidak">Tidak</option>
                    <option value="ya">Ya</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit_pos_sinkron" className="font-bold text-slate-700 block mb-1">
                    Sinkron Akademik
                  </label>
                  <select
                    id="edit_pos_sinkron"
                    value={editPosSinkron}
                    onChange={(e) => setEditPosSinkron(e.target.value as KodeSinkronAkademik)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    {SINKRON_AKADEMIK_OPTIONS.map((opt) => (
                      <option key={opt.value || 'empty'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="edit_pos_catatan" className="font-semibold text-slate-700 block mb-1">
                  Catatan Perubahan (Opsional)
                </label>
                <input
                  id="edit_pos_catatan"
                  type="text"
                  placeholder="Contoh: Penyesuaian rapat pengurus"
                  value={editPosCatatan}
                  onChange={(e) => setEditPosCatatan(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPos(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Perubahan Tarif'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

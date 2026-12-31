'use client';

import React, { useCallback, useEffect, useState, useMemo } from 'react';
import {
  AlertCircle,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  Edit3,
  GraduationCap,
  History,
  Landmark,
  Layers,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { ConfirmModal, CustomDatePicker, CustomDropdown } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import {
  applyThemeToDocument,
  computeTotalSaldoAwal,
  DEFAULT_PENGATURAN_FORM,
  DEFAULT_SKEMA_PENDAFTARAN,
  extractExtendedPayload,
  getDynamicTahunAjaranAktif,
  getDynamicTahunPsbInfo,
  getTarifAktifFromRiwayat,
  isKeamananThresholdValid,
  isMissingColumnError,
  mergeAturanOperasional,
  NAMA_DOMPET_MAP,
  readExtendedLocal,
  readTemaLocal,
  sanitizeCorePayload,
  writeExtendedLocal,
  writeTemaLocal,
  writeTemaModeOverride,
  type MasterPembayaranItem,
  type PengaturanFormState,
  type PengaturanTabKey,
  type TarifRiwayatItem,
} from '@/lib/pengaturan';
import {
  AturanDivisiTab,
  IdentitasRekeningTab,
  LogoLegalitasTab,
  TemaAplikasiTab,
} from '@/components/PengaturanTabs';
import {
  NEW_MASTER_PEMBAYARAN_SEEDS,
  resolveCanonicalDompetForItem,
} from '@/lib/keuangan';
import { ModulAktifUnitTab } from '@/components/UnitSettingsTabs';
import { useUnitConfig } from '@/components/UnitConfigProvider';
import {
  GroupedMenuBackButton,
  GroupedMenuList,
  type GroupedMenuItem,
} from '@/components/GroupedMenuList';
import {
  ACTIVE_UNIT_KODE,
  buildDefaultDivisiSeed,
  buildDefaultDompetSeed,
  dispatchUnitConfigUpdated,
  isMissingTableError,
  KELOMPOK_DIVISI_OPTIONS,
  KODE_MODUL_AKSES_OPTIONS,
  MODUL_AKTIF_META,
  slugifyKode,
  type JenisDompet,
  type KelompokDivisi,
  type MasterDivisiItem,
  type MasterDompetItem,
} from '@/lib/unit';

function formatRp(val: number): string {
  return `Rp ${Number(val || 0).toLocaleString('id-ID')}`;
}

function formatKelompokLabel(kelompok: string): string {
  return KELOMPOK_DIVISI_OPTIONS.find((k) => k.value === kelompok)?.label || kelompok;
}

function formatModulAksesLabel(kode: string | null | undefined): string {
  if (!kode) return '—';
  return KODE_MODUL_AKSES_OPTIONS.find((o) => o.value === kode)?.label || kode;
}

interface ToastFn {
  (type: 'success' | 'error', message: string): void;
}

/* ========================================================================== */
/* STRUKTUR & HELPER PAKET PENDAFTARAN PSB DINAMIS (psb_paket_list)           */
/* ========================================================================== */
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

const PSB_PAKET_LOCAL_KEY = 'siap_psb_paket_list_v1';

function buildDefaultPsbPaketList(
  skema: Pick<
    PengaturanFormState['aturan_operasional']['pendaftaran'],
    'uang_pangkal' | 'dipan_vip' | 'formulir' | 'kotak_almari' | 'syahriyah_reguler' | 'syahriyah_vip'
  > = DEFAULT_SKEMA_PENDAFTARAN
): PsbPaketCustom[] {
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

function normalizePsbPaketList(
  raw: unknown,
  fallbackSkema: Pick<
    PengaturanFormState['aturan_operasional']['pendaftaran'],
    'uang_pangkal' | 'dipan_vip' | 'formulir' | 'kotak_almari' | 'syahriyah_reguler' | 'syahriyah_vip'
  >
): PsbPaketCustom[] {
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

function computePsbPaketTotals(paket: PsbPaketCustom): { totalNormal: number; totalPromo: number } {
  let totalNormal = 0;
  let totalPromo = 0;
  paket.items.forEach((it) => {
    const nom = Math.max(0, Number(it.nominal || 0));
    totalNormal += nom;
    if (!it.ikut_promo_gratis) totalPromo += nom;
  });
  return { totalNormal, totalPromo };
}

function readPsbPaketLocal(): PsbPaketCustom[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PSB_PAKET_LOCAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writePsbPaketLocal(list: PsbPaketCustom[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PSB_PAKET_LOCAL_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/* ========================================================================== */
/* BAGIAN KELOLA DOMPET (dipindahkan ke Tab 3: Keuangan & Tarif)              */
/* ========================================================================== */
function KelolaDompetSection({
  canManage,
  onToast,
}: {
  canManage: boolean;
  onToast: ToastFn;
}) {
  const { namaUnit } = useUnitConfig();
  const [dompetList, setDompetList] = useState<MasterDompetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dompetTableMissing, setDompetTableMissing] = useState(false);
  const [dompetError, setDompetError] = useState<{ code?: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteDompet, setConfirmDeleteDompet] = useState<MasterDompetItem | null>(null);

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

  const loadDompet = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('master_dompet')
        .select('*')
        .eq('kode_unit', ACTIVE_UNIT_KODE)
        .order('urutan_tampil', { ascending: true });

      if (error) {
        setDompetError({
          code: error.code ? String(error.code) : undefined,
          message: String(error.message || 'Unknown Supabase error'),
        });
        setDompetTableMissing(true);
        setDompetList(buildDefaultDompetSeed(ACTIVE_UNIT_KODE));
      } else {
        setDompetError(null);
        setDompetTableMissing(false);
        setDompetList((data as MasterDompetItem[]) || []);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setDompetError({ message: msg });
      setDompetTableMissing(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDompet();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDompet]);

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
        onToast(
          'error',
          `Gagal menyimpan dompet${error.code ? ` (${error.code})` : ''}: ${error.message}`
        );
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
      await loadDompet();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDompet = (item: MasterDompetItem) => {
    if (!canManage || dompetTableMissing) return;
    setConfirmDeleteDompet(item);
  };

  const executeDeleteDompet = async (item: MasterDompetItem) => {
    setConfirmDeleteDompet(null);
    setDeletingId(item.id);
    const { error } = await supabase.from('master_dompet').delete().eq('id', item.id);
    setDeletingId(null);
    if (error) {
      onToast(
        'error',
        `Gagal menghapus dompet${error.code ? ` (${error.code})` : ''}: ${error.message}`
      );
      return;
    }
    setDompetList((prev) => prev.filter((d) => d.id !== item.id));
    dispatchUnitConfigUpdated();
    onToast('success', `Dompet "${item.nama_dompet}" dihapus.`);
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Landmark className="w-4 h-4 siap-text-accent shrink-0" />
            Kelola Dompet ({namaUnit})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur kas tunai dan rekening bank tujuan penerimaan unit {namaUnit}.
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

      {dompetError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 space-y-1">
          <div className="font-bold">
            Gagal membaca <span className="font-mono">master_dompet</span>
            {dompetError.code ? ` (Kode: ${dompetError.code})` : ''}
          </div>
          <div className="font-mono text-[11px] break-words">{dompetError.message}</div>
        </div>
      )}

      {loading ? (
        <div className="h-28 rounded-xl bg-slate-100 animate-pulse" />
      ) : dompetList.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
          Belum ada dompet terdaftar untuk unit {namaUnit}.
        </div>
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
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditDompet(d)}
                    className="px-2.5 py-1.5 bg-white hover:bg-amber-50 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === d.id}
                    onClick={() => void handleDeleteDompet(d)}
                    aria-label={`Hapus dompet ${d.nama_dompet}`}
                    title={`Hapus dompet ${d.nama_dompet}`}
                    className="px-2 py-1.5 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-600 border border-rose-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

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
                <CustomDropdown
                  size="sm"
                  label="Jenis Dompet *"
                  value={dompetForm.jenis}
                  onChange={(val) =>
                    setDompetForm({ ...dompetForm, jenis: val as JenisDompet })
                  }
                  options={[
                    { value: 'tunai', label: 'Tunai (Kas)' },
                    { value: 'bank', label: 'Bank (Rekening Transfer)' },
                  ]}
                />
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
      <ConfirmModal
        open={Boolean(confirmDeleteDompet)}
        variant="danger"
        title="Hapus Dompet?"
        description={
          confirmDeleteDompet
            ? `Hapus dompet "${confirmDeleteDompet.nama_dompet}" secara permanen?`
            : ''
        }
        confirmLabel="Hapus"
        cancelLabel="Batal"
        onCancel={() => setConfirmDeleteDompet(null)}
        onConfirm={() => {
          if (confirmDeleteDompet) void executeDeleteDompet(confirmDeleteDompet);
        }}
      />
    </section>
  );
}

/* ========================================================================== */
/* TAB 6: SUSUNAN DIVISI (tanpa kode teknis induk_putra pada subjudul)        */
/* ========================================================================== */
function LocalSusunanDivisiTab({
  isSuperAdmin,
  onToast,
}: {
  isSuperAdmin: boolean;
  onToast: ToastFn;
}) {
  const { namaUnit } = useUnitConfig();
  const [rows, setRows] = useState<MasterDivisiItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteDivisi, setConfirmDeleteDivisi] = useState<MasterDivisiItem | null>(null);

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

  const handleDelete = (item: MasterDivisiItem) => {
    if (!isSuperAdmin || tableMissing) return;
    setConfirmDeleteDivisi(item);
  };

  const executeDeleteDivisi = async (item: MasterDivisiItem) => {
    setConfirmDeleteDivisi(null);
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
              Atur nama divisi, kelompok struktur, kaitan modul akses, urutan tampil, dan perhitungan pengurus aktif.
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
                  <CustomDropdown
                    size="sm"
                    label="Kelompok *"
                    value={form.kelompok}
                    onChange={(val) =>
                      setForm({ ...form, kelompok: val as KelompokDivisi })
                    }
                    options={KELOMPOK_DIVISI_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                  />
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
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>
              </div>

              <div>
                <CustomDropdown
                  size="sm"
                  label="Hubungkan ke Modul Akses"
                  value={form.kode_modul_akses}
                  onChange={(val) => setForm({ ...form, kode_modul_akses: val })}
                  options={KODE_MODUL_AKSES_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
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
      <ConfirmModal
        open={Boolean(confirmDeleteDivisi)}
        variant="danger"
        title="Hapus Divisi?"
        description={
          confirmDeleteDivisi
            ? `Hapus divisi "${confirmDeleteDivisi.nama_divisi}" secara permanen?`
            : ''
        }
        confirmLabel="Hapus"
        cancelLabel="Batal"
        onCancel={() => setConfirmDeleteDivisi(null)}
        onConfirm={() => {
          if (confirmDeleteDivisi) void executeDeleteDivisi(confirmDeleteDivisi);
        }}
      />
    </div>
  );
}

const MODULE_DISPLAY_LABELS: Record<string, string> = {
  beranda: 'Beranda Utama',
  pendaftaran: 'Pendaftaran Santri Baru (PSB)',
  santri: 'Data Santri & EMIS',
  pengurus: 'Data Pengurus',
  keuangan: 'Keuangan & Syahriyah',
  bisyaroh: 'Akses Lihat & Kelola Bisyaroh',
  koperasi: 'Koperasi Pondok',
  kebersihan: 'Kebersihan & Piket',
  'absen-jamaah': 'Absen Sholat Jamaah',
  perizinan: 'Perizinan Pulang',
  keamanan: 'Keamanan & Poin Pelanggaran',
  kesehatan: 'Poskestren & Kesehatan',
  dapur: 'Dapur & Konsumsi',
  sarpras: 'Sarpras & Inventaris',
  kegiatan: 'Kegiatan Pondok',
  kalender: 'Kalender Pondok',
  laundry: 'Sie Laundry',
  laporan: 'Pusat Laporan',
};

const TEMA_MODE_LABELS: Record<string, string> = {
  light: 'Terang',
  warm: 'Hangat',
  dark: 'Gelap',
  system: 'Sistem',
};

const TAB_ITEMS: Array<{
  key: PengaturanTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowKeuangan?: boolean;
}> = [
  { key: 'identitas', label: 'Identitas', icon: Building2 },
  { key: 'legalitas', label: 'Logo & Kop', icon: Landmark },
  { key: 'keuangan', label: 'Keuangan', icon: Wallet, allowKeuangan: true },
  { key: 'operasional', label: 'Aturan & Kalender', icon: SlidersHorizontal },
  { key: 'modul', label: 'Modul Unit', icon: ToggleRight },
  { key: 'divisi', label: 'Divisi', icon: Layers },
  { key: 'tema', label: 'Tema', icon: Palette, allowKeuangan: true },
];

export default function PengaturanPage() {
  const {
    pengurus,
    isSuperAdmin,
    isBendahara,
    canManageSettings,
    canEditModule,
    jabatanLabels,
    editableModules,
  } = useAuth();
  const { modulAktif } = useUnitConfig();
  const canAccessSettings = isSuperAdmin || canManageSettings || canEditModule('pengaturan');
  const canEdit = canAccessSettings;
  const canManageFinance = canAccessSettings;
  const canManageDompetPos = canAccessSettings || isBendahara || canEditModule('keuangan');
  const visibleTabs = useMemo(
    () =>
      canAccessSettings
        ? TAB_ITEMS
        : canManageDompetPos
        ? TAB_ITEMS.filter((t) => t.allowKeuangan)
        : [],
    [canAccessSettings, canManageDompetPos]
  );

  const [activeTab, setActiveTab] = useState<PengaturanTabKey>('tema');
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [togglingItemId, setTogglingItemId] = useState<string | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'danger' | 'warning';
    onConfirm: () => void;
  } | null>(null);
  const [todayStr, setTodayStr] = useState('');

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  const [formData, setFormData] = useState<PengaturanFormState>(DEFAULT_PENGATURAN_FORM);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(JSON.stringify(DEFAULT_PENGATURAN_FORM));
  const [psbPaketList, setPsbPaketList] = useState<PsbPaketCustom[]>(() =>
    buildDefaultPsbPaketList(DEFAULT_SKEMA_PENDAFTARAN)
  );
  const [savedPaketSnapshot, setSavedPaketSnapshot] = useState<string>(() =>
    JSON.stringify(buildDefaultPsbPaketList(DEFAULT_SKEMA_PENDAFTARAN))
  );

  // Master Pembayaran & Riwayat Tarif
  const [masterItems, setMasterItems] = useState<MasterPembayaranItem[]>([]);
  const [riwayatMap, setRiwayatMap] = useState<Record<string, TarifRiwayatItem[]>>({});

  // Modal Edit Nominal + Tanggal Berlaku
  const [editTarifItem, setEditTarifItem] = useState<MasterPembayaranItem | null>(null);
  const [newNominal, setNewNominal] = useState<number>(0);
  const [berlakuMulai, setBerlakuMulai] = useState<string>('');
  const [catatanPerubahan, setCatatanPerubahan] = useState<string>('');

  // Modal Tambah Kategori Pembayaran Baru
  const [showModalBaru, setShowModalBaru] = useState(false);
  const [newItemForm, setNewItemForm] = useState({
    nama_item: '',
    tipe_periode: 'tahunan' as 'bulanan' | 'tahunan',
    dompet_tujuan: 'operasional',
    nominal_awal: 0,
    berlaku_mulai: '',
    wajib_ndalem: false,
  });

  const hasUnsavedChanges = useMemo(
    () =>
      JSON.stringify(formData) !== savedSnapshot ||
      JSON.stringify(psbPaketList) !== savedPaketSnapshot,
    [formData, savedSnapshot, psbPaketList, savedPaketSnapshot]
  );

  const loadAllData = async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    const [{ data: setRow }, { data: items }, { data: riwayat }] =
      await Promise.all([
        supabase.from('pengaturan_aplikasi').select('*').eq('id', 1).maybeSingle(),
        supabase.from('master_pembayaran').select('*').order('urutan', { ascending: true }),
        supabase
          .from('master_pembayaran_riwayat')
          .select('*')
          .order('berlaku_mulai', { ascending: false }),
      ]);

    const localExt = readExtendedLocal();
    const localPersonalTema = readTemaLocal();
    const rowObj = (setRow || {}) as Record<string, unknown>;
    const dynTaAktif = getDynamicTahunAjaranAktif();
    const dynPsb = getDynamicTahunPsbInfo();
    const mergedAturan = mergeAturanOperasional(
      rowObj.aturan_operasional ?? localExt?.aturan_operasional
    );
    if (!mergedAturan.tahun_ajaran_aktif) {
      mergedAturan.tahun_ajaran_aktif = dynTaAktif;
    }
    if (!mergedAturan.pendaftaran.tahun_psb || mergedAturan.pendaftaran.tahun_psb <= 0) {
      mergedAturan.pendaftaran.tahun_psb = dynPsb.tahunPsb;
    }
    if (!mergedAturan.pendaftaran.tahun_ajaran_psb) {
      mergedAturan.pendaftaran.tahun_ajaran_psb = dynPsb.tahunAjaranPsb;
    }
    if (!canAccessSettings && localPersonalTema) {
      mergedAturan.tema = {
        ...mergedAturan.tema,
        preset: localPersonalTema.preset,
        primaryColor: localPersonalTema.primaryColor,
        sidebarColor: localPersonalTema.sidebarColor,
        mode: localPersonalTema.mode,
        fontFamily: localPersonalTema.fontFamily,
        radius: localPersonalTema.radius,
        density: localPersonalTema.density,
      };
    }

    const nextForm: PengaturanFormState = {
      ...DEFAULT_PENGATURAN_FORM,
      nama_pesantren: String(rowObj.nama_pesantren ?? DEFAULT_PENGATURAN_FORM.nama_pesantren),
      alamat_lengkap: String(rowObj.alamat_lengkap ?? DEFAULT_PENGATURAN_FORM.alamat_lengkap),
      no_telepon: String(rowObj.no_telepon ?? DEFAULT_PENGATURAN_FORM.no_telepon),
      email_resmi: String(rowObj.email_resmi ?? DEFAULT_PENGATURAN_FORM.email_resmi),
      slogan: String(rowObj.slogan ?? DEFAULT_PENGATURAN_FORM.slogan),
      logo_url: String(rowObj.logo_url ?? ''),
      logo_watermark_url: String(rowObj.logo_watermark_url ?? ''),
      stempel_url: String(rowObj.stempel_url ?? ''),
      nama_pengasuh: String(rowObj.nama_pengasuh ?? DEFAULT_PENGATURAN_FORM.nama_pengasuh),
      ttd_pengasuh_url: String(rowObj.ttd_pengasuh_url ?? ''),
      nama_kepala_pondok: String(
        rowObj.nama_kepala_pondok ?? DEFAULT_PENGATURAN_FORM.nama_kepala_pondok
      ),
      ttd_kepala_pondok_url: String(rowObj.ttd_kepala_pondok_url ?? ''),
      nama_sekretaris: String(rowObj.nama_sekretaris ?? DEFAULT_PENGATURAN_FORM.nama_sekretaris),
      ttd_sekretaris_url: String(rowObj.ttd_sekretaris_url ?? ''),
      nama_bendahara: String(rowObj.nama_bendahara ?? DEFAULT_PENGATURAN_FORM.nama_bendahara),
      ttd_bendahara_url: String(rowObj.ttd_bendahara_url ?? ''),
      jatuh_tempo_tanggal: Number(rowObj.jatuh_tempo_tanggal ?? 10),
      saldo_awal_pendaftaran: Number(rowObj.saldo_awal_pendaftaran ?? 0),
      saldo_awal_operasional: Number(rowObj.saldo_awal_operasional ?? 0),
      saldo_awal_kas_pondok: Number(rowObj.saldo_awal_kas_pondok ?? 0),
      saldo_awal_mda: Number(rowObj.saldo_awal_mda ?? 0),
      kota_surat: String(
        rowObj.kota_surat ?? localExt?.kota_surat ?? DEFAULT_PENGATURAN_FORM.kota_surat
      ),
      rekening_bank: String(
        rowObj.rekening_bank ?? localExt?.rekening_bank ?? DEFAULT_PENGATURAN_FORM.rekening_bank
      ),
      rekening_nomor: String(
        rowObj.rekening_nomor ?? localExt?.rekening_nomor ?? DEFAULT_PENGATURAN_FORM.rekening_nomor
      ),
      rekening_atas_nama: String(
        rowObj.rekening_atas_nama ??
          localExt?.rekening_atas_nama ??
          DEFAULT_PENGATURAN_FORM.rekening_atas_nama
      ),
      kop_surat_url: String(
        rowObj.kop_surat_url ?? localExt?.kop_surat_url ?? ''
      ),
      aturan_operasional: mergedAturan,
    };

    const hasDbPaketCol = Object.prototype.hasOwnProperty.call(rowObj, 'psb_paket_list');
    const rawPaketList = hasDbPaketCol ? rowObj.psb_paket_list : readPsbPaketLocal();
    const resolvedPaketList = normalizePsbPaketList(rawPaketList, nextForm.aturan_operasional.pendaftaran);

    setFormData(nextForm);
    setSavedSnapshot(JSON.stringify(nextForm));
    setPsbPaketList(resolvedPaketList);
    setSavedPaketSnapshot(JSON.stringify(resolvedPaketList));
    applyThemeToDocument(nextForm.aturan_operasional.tema, { logoUrl: nextForm.logo_url });

    const today = new Date().toISOString().split('T')[0];
    setTodayStr(today);
    setBerlakuMulai((prev) => prev || today);
    setNewItemForm((prev) => (prev.berlaku_mulai ? prev : { ...prev, berlaku_mulai: today }));

    const rawItems = (items as MasterPembayaranItem[]) || [];
    const existingKodes = new Set(rawItems.map((m) => m.kode));
    const missingSeeds = NEW_MASTER_PEMBAYARAN_SEEDS.filter((seed) => !existingKodes.has(seed.kode));

    let effectiveItems = [...rawItems];
    const grouped: Record<string, TarifRiwayatItem[]> = {};
    ((riwayat as TarifRiwayatItem[]) || []).forEach((r) => {
      if (!grouped[r.item_id]) grouped[r.item_id] = [];
      grouped[r.item_id].push(r);
    });

    if (missingSeeds.length > 0) {
      let syncedFromDb = false;
      const defaultBerlakuMulai = `${dynTaAktif.split('/')[0]}-07-01`;

      if (canManageFinance) {
        const { data: upserted } = await supabase
          .from('master_pembayaran')
          .upsert(
            missingSeeds.map((seed) => ({
              kode: seed.kode,
              nama_item: seed.nama_item,
              tipe_periode: seed.tipe_periode,
              kategori_santri: seed.kategori_santri,
              dompet_tujuan: seed.dompet_tujuan,
              wajib_ndalem: seed.wajib_ndalem,
              aktif: true,
              urutan: seed.urutan,
            })),
            { onConflict: 'kode' }
          )
          .select('*');

        if (Array.isArray(upserted) && upserted.length > 0) {
          syncedFromDb = true;
          const upsertedItems = upserted as MasterPembayaranItem[];
          const riwayatSeeds = upsertedItems
            .filter((it) => !grouped[it.id] || grouped[it.id].length === 0)
            .map((it) => {
              const seedInfo = NEW_MASTER_PEMBAYARAN_SEEDS.find((s) => s.kode === it.kode);
              return {
                item_id: it.id,
                nominal: seedInfo?.defaultNominal ?? 50000,
                berlaku_mulai: defaultBerlakuMulai,
                catatan: 'Tarif awal pos pembayaran baru',
              };
            });

          if (riwayatSeeds.length > 0) {
            const { data: insertedRiwayat } = await supabase
              .from('master_pembayaran_riwayat')
              .insert(riwayatSeeds)
              .select('*');
            ((insertedRiwayat as TarifRiwayatItem[]) || []).forEach((r) => {
              if (!grouped[r.item_id]) grouped[r.item_id] = [];
              grouped[r.item_id].push(r);
            });
          }

          upsertedItems.forEach((it) => {
            if (!existingKodes.has(it.kode)) {
              effectiveItems.push(it);
              existingKodes.add(it.kode);
            }
          });
        }
      }

      if (!syncedFromDb) {
        missingSeeds.forEach((seed) => {
          const virtualId = `seed-${seed.kode}`;
          effectiveItems.push({
            id: virtualId,
            kode: seed.kode,
            nama_item: seed.nama_item,
            tipe_periode: seed.tipe_periode,
            kategori_santri: seed.kategori_santri,
            dompet_tujuan: seed.dompet_tujuan,
            wajib_ndalem: seed.wajib_ndalem,
            aktif: true,
            urutan: seed.urutan,
          });
          grouped[virtualId] = [
            {
              id: `seed-riwayat-${seed.kode}`,
              item_id: virtualId,
              nominal: seed.defaultNominal,
              berlaku_mulai: defaultBerlakuMulai,
              catatan: 'Tarif awal pos pembayaran baru',
            },
          ];
        });
      }
    }

    effectiveItems = effectiveItems
      .map((item) => ({
        ...item,
        dompet_tujuan: resolveCanonicalDompetForItem(item.kode, item.dompet_tujuan),
      }))
      .sort((a, b) => Number(a.urutan || 0) - Number(b.urutan || 0));

    setMasterItems(effectiveItems);
    setRiwayatMap(grouped);
    setLoading(false);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (canAccessSettings) {
        setActiveTab((prev) => (prev === 'tema' ? 'identitas' : prev));
      } else if (canManageDompetPos) {
        setActiveTab((prev) => (prev === 'keuangan' || prev === 'tema' ? prev : 'keuangan'));
      } else {
        setActiveTab('tema');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [canAccessSettings, canManageDompetPos]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAllData(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [canAccessSettings]);

  const handleUpdateField = <K extends keyof PengaturanFormState>(
    field: K,
    value: PengaturanFormState[K]
  ) => {
    if (!canEdit && !canManageFinance) return;
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    fieldName: keyof PengaturanFormState
  ) => {
    if (!canEdit) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(fieldName);
    const ext = file.name.split('.').pop();
    const fileName = `${fieldName}_${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('ttd-stempel')
      .upload(fileName, file, { upsert: true });
    setUploadingField(null);
    if (error) {
      showToast('error', 'Gagal unggah gambar: ' + error.message);
      return;
    }
    const { data } = supabase.storage.from('ttd-stempel').getPublicUrl(fileName);
    setFormData((prev) => ({ ...prev, [fieldName]: data.publicUrl }));
    showToast('success', 'Gambar terunggah. Tekan Simpan Pengaturan untuk menerapkan.');
  };

  const handleSavePengaturan = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canEdit && !(activeTab === 'keuangan' && canManageFinance)) return;
    if (!isKeamananThresholdValid(formData.aturan_operasional.keamanan)) {
      setActiveTab('operasional');
      setMobileShowDetail(true);
      showToast('error', 'Ambang poin keamanan harus menanjak: SP 1 < SP 2 < SP 3.');
      return;
    }

    setSaving(true);
    const core = sanitizeCorePayload(formData);
    const ext = extractExtendedPayload(formData);
    const updatedAt = new Date().toISOString();

    const { error: fullError } = await supabase.from('pengaturan_aplikasi').upsert({
      id: 1,
      ...core,
      ...ext,
      psb_paket_list: psbPaketList,
      updated_at: updatedAt,
    });

    if (fullError && isMissingColumnError(fullError)) {
      const { error: coreWithPaketError } = await supabase.from('pengaturan_aplikasi').upsert({
        id: 1,
        ...core,
        psb_paket_list: psbPaketList,
        updated_at: updatedAt,
      });

      if (!coreWithPaketError) {
        setSaving(false);
        writeExtendedLocal(ext);
        writePsbPaketLocal(psbPaketList);
        writeTemaLocal(formData.aturan_operasional.tema);
        writeTemaModeOverride(null);
        applyThemeToDocument(formData.aturan_operasional.tema, { logoUrl: formData.logo_url });
        setSavedSnapshot(JSON.stringify(formData));
        setSavedPaketSnapshot(JSON.stringify(psbPaketList));
        showToast(
          'success',
          'Pengaturan inti & paket PSB tersimpan ke database; aturan lanjutan tersimpan lokal.'
        );
        return;
      }

      const { error: coreError } = await supabase.from('pengaturan_aplikasi').upsert({
        id: 1,
        ...core,
        updated_at: updatedAt,
      });
      setSaving(false);
      if (coreError) {
        showToast('error', 'Gagal menyimpan pengaturan: ' + coreError.message);
        return;
      }
      writeExtendedLocal(ext);
      writePsbPaketLocal(psbPaketList);
      writeTemaLocal(formData.aturan_operasional.tema);
      writeTemaModeOverride(null);
      applyThemeToDocument(formData.aturan_operasional.tema, { logoUrl: formData.logo_url });
      setSavedSnapshot(JSON.stringify(formData));
      setSavedPaketSnapshot(JSON.stringify(psbPaketList));
      showToast(
        'success',
        'Pengaturan inti tersimpan ke database; aturan lanjutan & paket PSB tersimpan lokal.'
      );
      return;
    }

    setSaving(false);
    if (fullError) {
      showToast('error', 'Gagal menyimpan: ' + fullError.message);
      return;
    }

    writeExtendedLocal(ext);
    writePsbPaketLocal(psbPaketList);
    writeTemaLocal(formData.aturan_operasional.tema);
    writeTemaModeOverride(null);
    applyThemeToDocument(formData.aturan_operasional.tema, { logoUrl: formData.logo_url });
    setSavedSnapshot(JSON.stringify(formData));
    setSavedPaketSnapshot(JSON.stringify(psbPaketList));
    showToast('success', 'Seluruh pengaturan pondok, keuangan, legalitas, divisi & tema tersimpan!');
  };

  const handleSaveEditTarif = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarifItem || !canManageFinance) return;

    setSaving(true);
    let targetItemId = editTarifItem.id;

    if (targetItemId.startsWith('seed-')) {
      const { data: ensured, error: upsertErr } = await supabase
        .from('master_pembayaran')
        .upsert(
          [
            {
              kode: editTarifItem.kode,
              nama_item: editTarifItem.nama_item,
              tipe_periode: editTarifItem.tipe_periode,
              kategori_santri: editTarifItem.kategori_santri || 'semua',
              dompet_tujuan: resolveCanonicalDompetForItem(
                editTarifItem.kode,
                editTarifItem.dompet_tujuan
              ),
              wajib_ndalem: editTarifItem.wajib_ndalem,
              aktif: editTarifItem.aktif,
              urutan: editTarifItem.urutan,
            },
          ],
          { onConflict: 'kode' }
        )
        .select('id')
        .single();
      if (upsertErr || !ensured) {
        setSaving(false);
        showToast(
          'error',
          'Gagal menyinkronkan pos pembayaran: ' + (upsertErr?.message || 'Error DB')
        );
        return;
      }
      targetItemId = String((ensured as { id: string }).id);
    }

    const { error } = await supabase.from('master_pembayaran_riwayat').insert([
      {
        item_id: targetItemId,
        nominal: Number(newNominal),
        berlaku_mulai: berlakuMulai || todayStr,
        catatan: catatanPerubahan || `Penyesuaian tarif per ${berlakuMulai || todayStr}`,
      },
    ]);

    if (!error && editTarifItem.kode.startsWith('syahriyah_')) {
      const targetKategori = editTarifItem.kategori_santri;
      if (targetKategori === 'vip') {
        await supabase
          .from('santri')
          .update({ tarif_syahriyah: Number(newNominal) })
          .ilike('kamar', '%VIP%');
      } else if (targetKategori === 'ndalem') {
        await supabase
          .from('santri')
          .update({ tarif_syahriyah: Number(newNominal) })
          .eq('kamar', 'NDALEM');
      } else if (targetKategori === 'reguler') {
        await supabase
          .from('santri')
          .update({ tarif_syahriyah: Number(newNominal) })
          .not('kamar', 'ilike', '%VIP%')
          .neq('kamar', 'NDALEM');
      }
    }

    setSaving(false);
    if (error) {
      showToast('error', 'Gagal menyimpan penyesuaian tarif: ' + error.message);
    } else {
      setEditTarifItem(null);
      setCatatanPerubahan('');
      showToast('success', `Tarif ${editTarifItem.nama_item} diperbarui mulai ${berlakuMulai}!`);
      void loadAllData(false);
    }
  };

  const handleCreateItemBaru = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFinance || !newItemForm.nama_item.trim()) return;

    setSaving(true);
    const slugKode = `custom_${newItemForm.nama_item
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')}_${Date.now().toString().slice(-4)}`;

    const { data: created, error } = await supabase
      .from('master_pembayaran')
      .insert([
        {
          kode: slugKode,
          nama_item: newItemForm.nama_item.trim(),
          tipe_periode: newItemForm.tipe_periode,
          kategori_santri: 'semua',
          dompet_tujuan: newItemForm.dompet_tujuan,
          wajib_ndalem: newItemForm.wajib_ndalem,
          aktif: true,
          urutan: masterItems.length + 1,
        },
      ])
      .select()
      .single();

    if (error || !created) {
      setSaving(false);
      showToast('error', 'Gagal menambah kategori: ' + (error?.message || 'Unknown error'));
      return;
    }

    await supabase.from('master_pembayaran_riwayat').insert([
      {
        item_id: created.id,
        nominal: Number(newItemForm.nominal_awal),
        berlaku_mulai: newItemForm.berlaku_mulai || todayStr,
        catatan: 'Kategori pembayaran baru',
      },
    ]);

    setSaving(false);
    setShowModalBaru(false);
    setNewItemForm({
      nama_item: '',
      tipe_periode: 'tahunan',
      dompet_tujuan: 'operasional',
      nominal_awal: 0,
      berlaku_mulai: todayStr,
      wajib_ndalem: false,
    });
    showToast('success', `Kategori "${created.nama_item}" ditambahkan ke matriks Keuangan!`);
    void loadAllData(false);
  };

  const handleToggleItemAktif = async (item: MasterPembayaranItem) => {
    if (!canManageFinance) return;
    setTogglingItemId(item.id);
    const nextStatus = !item.aktif;

    if (item.id.startsWith('seed-')) {
      const { error } = await supabase.from('master_pembayaran').upsert(
        [
          {
            kode: item.kode,
            nama_item: item.nama_item,
            tipe_periode: item.tipe_periode,
            kategori_santri: item.kategori_santri || 'semua',
            dompet_tujuan: resolveCanonicalDompetForItem(item.kode, item.dompet_tujuan),
            wajib_ndalem: item.wajib_ndalem,
            aktif: nextStatus,
            urutan: item.urutan,
          },
        ],
        { onConflict: 'kode' }
      );
      setTogglingItemId(null);
      if (error) {
        showToast('error', 'Gagal mengubah status item: ' + error.message);
        return;
      }
      showToast(
        'success',
        `"${item.nama_item}" sekarang ${nextStatus ? 'Aktif' : 'Nonaktif'}.`
      );
      void loadAllData(false);
      return;
    }

    const { error } = await supabase
      .from('master_pembayaran')
      .update({ aktif: nextStatus })
      .eq('id', item.id);
    setTogglingItemId(null);
    if (error) {
      showToast('error', 'Gagal mengubah status item: ' + error.message);
      return;
    }
    setMasterItems((prev) =>
      prev.map((m) => (m.id === item.id ? { ...m, aktif: nextStatus } : m))
    );
    showToast(
      'success',
      `"${item.nama_item}" sekarang ${nextStatus ? 'Aktif' : 'Nonaktif'}.`
    );
  };

  const handleDeleteItemTarif = (item: MasterPembayaranItem) => {
    if (!canManageFinance) return;
    setConfirmState({
      title: 'Hapus Kategori Pembayaran?',
      description: `Hapus kategori pembayaran "${item.nama_item}" secara permanen?`,
      confirmLabel: 'Hapus',
      variant: 'danger',
      onConfirm: () => {
        setConfirmState(null);
        void executeDeleteItemTarif(item);
      },
    });
  };

  const executeDeleteItemTarif = async (item: MasterPembayaranItem) => {
    setDeletingItemId(item.id);
    if (item.id.startsWith('seed-')) {
      setMasterItems((prev) => prev.filter((m) => m.id !== item.id));
      setRiwayatMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setDeletingItemId(null);
      showToast('success', `"${item.nama_item}" dihapus dari daftar.`);
      return;
    }

    await supabase.from('master_pembayaran_riwayat').delete().eq('item_id', item.id);
    const { error } = await supabase.from('master_pembayaran').delete().eq('id', item.id);
    setDeletingItemId(null);

    if (error) {
      showToast(
        'error',
        `Gagal menghapus kategori pembayaran${error.code ? ` (${error.code})` : ''}: ${error.message}`
      );
      return;
    }

    setMasterItems((prev) => prev.filter((m) => m.id !== item.id));
    setRiwayatMap((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    showToast('success', `Kategori pembayaran "${item.nama_item}" berhasil dihapus.`);
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="h-20 rounded-2xl bg-slate-200/70 animate-pulse" />
        <div className="h-12 rounded-xl bg-slate-200/70 animate-pulse" />
        <div className="h-80 rounded-2xl bg-slate-200/70 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-24">
      {toast && (
        <div
          className={`fixed bottom-20 md:bottom-auto md:top-5 left-4 right-4 md:left-auto md:right-6 z-[110] md:max-w-sm px-3.5 py-2.5 rounded-xl shadow-md text-xs font-semibold flex items-center gap-2 border bg-white print:hidden ${
            toast.type === 'success'
              ? 'border-emerald-200 text-emerald-900'
              : 'border-rose-200 text-rose-800'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span className="truncate">{toast.message}</span>
        </div>
      )}

      {/* HEADER UTAMA */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Settings className="w-5 h-5 text-emerald-700 shrink-0" />
            {canAccessSettings ? 'Pengaturan Aplikasi Pondok' : 'Pengaturan Pribadi & Tampilan'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {canAccessSettings
              ? 'Pusat identitas resmi, kop surat JPG, legalitas TTD, tarif & tema'
              : 'Atur preferensi tema tampilan di perangkat Anda dan tinjau hak akses akun'}
            {' '}&middot; Jabatan:{' '}
            <span className="font-semibold text-slate-700">
              {jabatanLabels.length > 0 ? jabatanLabels.join(', ') : 'Pengurus Aktif'}
            </span>
          </p>
        </div>

        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 shrink-0">
          {canAccessSettings && (
            <>
              <Link
                href="/tools/pwa-icon"
                className="min-h-[40px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                Studio Ikon PWA
              </Link>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePengaturan()}
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </>
          )}
        </div>
      </div>

      {!canAccessSettings && pengurus && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Profil &amp; Hak Akses Modul Saya ({pengurus.nama_lengkap})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Username: <span className="font-mono font-semibold text-slate-700">@{pengurus.username}</span> &middot; Pengaturan pondok (Identitas, Kop, Keuangan, Aturan) hanya dikelola Admin Utama.
              </p>
            </div>
            <Link
              href="/profil"
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              Ubah Kata Sandi / Profil Saya
            </Link>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
            {Array.from(editableModules)
              .filter((m) => m !== 'pengaturan' && m !== 'pwa-tools')
              .map((mod) => (
                <span
                  key={mod}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
                >
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  {MODULE_DISPLAY_LABELS[mod] || mod}
                </span>
              ))}
          </div>
        </section>
      )}

      {/* NAVIGASI & KONTEN PENGATURAN: Mobile grouped list -> detail, Desktop 2 kolom */}
      {(() => {
        const activeModulCount = MODUL_AKTIF_META.filter((m) => modulAktif[m.key] !== false).length;
        const activeTarifCount = masterItems.filter((item) => item.aktif).length;
        const uploadedAssetCount = [
          formData.logo_url,
          formData.kop_surat_url,
          formData.stempel_url,
          formData.ttd_pengasuh_url,
        ].filter(Boolean).length;
        const activeTabMeta = visibleTabs.find((t) => t.key === activeTab);

        const menuItems: GroupedMenuItem<PengaturanTabKey>[] = visibleTabs.map((tab) => {
          let badge: string | undefined;
          if (tab.key === 'identitas') badge = formData.kota_surat || undefined;
          else if (tab.key === 'legalitas') badge = `${uploadedAssetCount}/4 file`;
          else if (tab.key === 'keuangan') badge = `${activeTarifCount} pos`;
          else if (tab.key === 'operasional')
            badge = `${formData.aturan_operasional.daftar_kamar.length} kamar`;
          else if (tab.key === 'modul') badge = `${activeModulCount}/${MODUL_AKTIF_META.length} aktif`;
          else if (tab.key === 'tema')
            badge = TEMA_MODE_LABELS[formData.aturan_operasional.tema.mode] || 'Terang';
          return {
            key: tab.key,
            label: tab.label,
            icon: tab.icon,
            badge,
          };
        });

        const hasMenu = menuItems.length > 0;

        return (
          <div
            className={
              hasMenu
                ? 'grid grid-cols-1 md:grid-cols-[270px_minmax(0,1fr)] gap-5 items-start'
                : 'space-y-5'
            }
          >
            {hasMenu && (
              <aside
                className={`${
                  mobileShowDetail ? 'hidden md:block' : 'block'
                } md:sticky md:top-5`}
              >
                <GroupedMenuList
                  items={menuItems}
                  activeKey={activeTab}
                  ariaLabel="Menu Pengaturan Aplikasi"
                  onSelect={(key) => {
                    setActiveTab(key);
                    setMobileShowDetail(true);
                  }}
                />
              </aside>
            )}

            <div
              className={`min-w-0 space-y-4 ${
                hasMenu && !mobileShowDetail ? 'hidden md:block' : 'block'
              }`}
            >
              {hasMenu && mobileShowDetail && (
                <div className="md:hidden flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-700/80">
                  <GroupedMenuBackButton
                    label="Kembali ke Pengaturan"
                    onClick={() => setMobileShowDetail(false)}
                  />
                  {activeTabMeta && (
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                      {activeTabMeta.label}
                    </span>
                  )}
                </div>
              )}

              {/* KONTEN TAB AKTIF */}
      {canAccessSettings && activeTab === 'identitas' && (
        <IdentitasRekeningTab formData={formData} onUpdateField={handleUpdateField} />
      )}

      {canAccessSettings && activeTab === 'legalitas' && (
        <LogoLegalitasTab
          formData={formData}
          onUpdateField={handleUpdateField}
          onUploadImage={handleUploadImage}
          uploadingField={uploadingField}
        />
      )}

      {canManageDompetPos && activeTab === 'keuangan' && (() => {
        const totalSaldoAwal = computeTotalSaldoAwal(formData);
        const psb = formData.aturan_operasional.pendaftaran;
        const updatePendaftaran = (
          updater: (prev: typeof psb) => typeof psb
        ) => {
          setFormData((prev) => ({
            ...prev,
            aturan_operasional: {
              ...prev.aturan_operasional,
              pendaftaran: updater(prev.aturan_operasional.pendaftaran),
            },
          }));
        };

        return (
          <div className="space-y-6">
            {!canManageFinance && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 flex items-center gap-2 font-semibold">
                <Lock className="w-4 h-4 shrink-0" />
                Mode Baca Saja: Perubahan tarif, saldo awal, dan jatuh tempo Syahriyah khusus Admin Utama. Anda tetap dapat mengelola daftar Dompet di bawah.
              </div>
            )}

            {/* Bagian A: Siklus & Saldo Awal 4 Dompet */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Calendar className="w-4 h-4 siap-text-accent shrink-0" />
                    Siklus Tahun Ajaran, Jatuh Tempo &amp; Saldo Awal 4 Dompet
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Saldo awal (Opening Balance) adalah sisa uang tunai/rekening riil saat mulai memakai aplikasi.
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <span className="text-[11px] text-slate-500 block">Total Saldo Awal 4 Dompet</span>
                  <span className="text-sm font-mono font-extrabold siap-text-accent tabular-nums">
                    {formatRp(totalSaldoAwal)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <label htmlFor="saldo_awal_pendaftaran" className="font-semibold text-slate-700 block mb-1.5">
                    1. Saldo Awal Pendaftaran
                  </label>
                  <input
                    id="saldo_awal_pendaftaran"
                    type="number"
                    min={0}
                    disabled={!canManageFinance}
                    value={formData.saldo_awal_pendaftaran}
                    onChange={(e) => handleUpdateField('saldo_awal_pendaftaran', Number(e.target.value || 0))}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-900 disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="saldo_awal_operasional" className="font-semibold text-slate-700 block mb-1.5">
                    2. Saldo Awal Syahriyah &amp; Tahunan
                  </label>
                  <input
                    id="saldo_awal_operasional"
                    type="number"
                    min={0}
                    disabled={!canManageFinance}
                    value={formData.saldo_awal_operasional}
                    onChange={(e) => handleUpdateField('saldo_awal_operasional', Number(e.target.value || 0))}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-900 disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="saldo_awal_kas_pondok" className="font-semibold text-slate-700 block mb-1.5">
                    3. Saldo Awal Dompet Kas
                  </label>
                  <input
                    id="saldo_awal_kas_pondok"
                    type="number"
                    min={0}
                    disabled={!canManageFinance}
                    value={formData.saldo_awal_kas_pondok}
                    onChange={(e) => handleUpdateField('saldo_awal_kas_pondok', Number(e.target.value || 0))}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-900 disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="saldo_awal_mda" className="font-semibold text-slate-700 block mb-1.5">
                    4. Saldo Awal Dompet MDA
                  </label>
                  <input
                    id="saldo_awal_mda"
                    type="number"
                    min={0}
                    disabled={!canManageFinance}
                    value={formData.saldo_awal_mda}
                    onChange={(e) => handleUpdateField('saldo_awal_mda', Number(e.target.value || 0))}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-900 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
                <div>
                  <label htmlFor="tahun_ajaran_aktif" className="font-semibold text-slate-700 block mb-1.5">
                    Tahun Ajaran Aktif Default
                  </label>
                  <input
                    id="tahun_ajaran_aktif"
                    type="text"
                    placeholder={getDynamicTahunAjaranAktif()}
                    disabled={!canManageFinance}
                    value={formData.aturan_operasional.tahun_ajaran_aktif}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData((prev) => ({
                        ...prev,
                        aturan_operasional: { ...prev.aturan_operasional, tahun_ajaran_aktif: val },
                      }));
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 disabled:opacity-60"
                  />
                  <span className="text-[11px] text-slate-400 mt-1 block">
                    Menjadi acuan awal modul Keuangan dan tagihan tahunan santri.
                  </span>
                </div>

                <div>
                  <label htmlFor="jatuh_tempo_tanggal" className="font-semibold text-slate-700 block mb-1.5">
                    Tanggal Jatuh Tempo Syahriyah Bulanan (1–28)
                  </label>
                  <input
                    id="jatuh_tempo_tanggal"
                    type="number"
                    min={1}
                    max={28}
                    disabled={!canManageFinance}
                    value={formData.jatuh_tempo_tanggal}
                    onChange={(e) => handleUpdateField('jatuh_tempo_tanggal', Number(e.target.value || 10))}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-900 disabled:opacity-60"
                  />
                  <span className="text-[11px] text-slate-400 mt-1 block">
                    Lewat tanggal ini setiap bulan, tagihan bulan berjalan otomatis dihitung menunggak.
                  </span>
                </div>
              </div>
            </section>

            {/* Bagian B: Kelola Dompet (master_dompet) */}
            <KelolaDompetSection canManage={canManageDompetPos} onToast={showToast} />

            {/* Bagian C: Master Tarif & Komponen Pembayaran Santri */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Wallet className="w-4 h-4 siap-text-accent shrink-0" />
                    Master Tarif &amp; Komponen Pembayaran Santri
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Perubahan nominal berlaku mulai tanggal yang ditetapkan; bulan sebelumnya tetap memakai tarif lama.
                  </p>
                </div>

                {canManageFinance && (
                  <button
                    type="button"
                    onClick={() => setShowModalBaru(true)}
                    className="w-full sm:w-auto min-h-[40px] px-4 py-2 siap-btn-primary text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah Pembayaran Baru
                  </button>
                )}
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {masterItems.map((item) => {
                  const riwayatList = riwayatMap[item.id] || [];
                  const tarifAktif = getTarifAktifFromRiwayat(riwayatList, todayStr);
                  const isToggling = togglingItemId === item.id;
                  const isDeleting = deletingItemId === item.id;
                  return (
                    <div key={item.id} className={`p-3.5 space-y-2.5 text-xs ${item.aktif ? 'bg-white' : 'bg-slate-50/70 opacity-80'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900">{item.nama_item}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.tipe_periode === 'bulanan' ? 'Bulanan' : 'Tahunan'} &middot;{' '}
                            {NAMA_DOMPET_MAP[item.dompet_tujuan] || item.dompet_tujuan} &middot;{' '}
                            {item.wajib_ndalem ? 'Ndalem Wajib' : 'Ndalem Opsional'}
                          </div>
                        </div>
                        <span className={`text-[11px] font-bold shrink-0 ${item.aktif ? 'siap-text-accent' : 'text-slate-400'}`}>
                          {item.aktif ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>

                      <div className="font-mono font-extrabold siap-text-accent text-sm tabular-nums">
                        {formatRp(tarifAktif.nominal)}
                      </div>

                      {riwayatList.length > 0 && (
                        <div className="space-y-0.5">
                          {riwayatList.slice(0, 2).map((r) => (
                            <div key={r.id} className="text-[11px] text-slate-400 flex items-center gap-1">
                              <History className="w-3 h-3 shrink-0" />
                              {formatRp(r.nominal)} (mulai {r.berlaku_mulai})
                            </div>
                          ))}
                        </div>
                      )}

                      {canManageFinance && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditTarifItem(item);
                              setNewNominal(tarifAktif.nominal);
                              setBerlakuMulai(todayStr);
                              setCatatanPerubahan('');
                            }}
                            className="flex-1 min-h-[38px] px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Ubah Tarif
                          </button>
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => handleToggleItemAktif(item)}
                            className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl font-semibold text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            {item.aktif ? <ToggleRight className="w-4 h-4 siap-text-accent" /> : <ToggleLeft className="w-4 h-4 text-slate-400" />}
                            {item.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteItemTarif(item)}
                            aria-label={`Hapus ${item.nama_item}`}
                            title={`Hapus ${item.nama_item}`}
                            className="min-h-[38px] px-2.5 py-1.5 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-600 border border-rose-200 rounded-xl inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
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
                      <th className="py-3 px-4">Nama Pembayaran</th>
                      <th className="py-3 px-3 whitespace-nowrap">Periode</th>
                      <th className="py-3 px-3 whitespace-nowrap">Dompet Tujuan</th>
                      <th className="py-3 px-3 whitespace-nowrap">Santri Ndalem</th>
                      <th className="py-3 px-3">Tarif Aktif &amp; Riwayat</th>
                      <th className="py-3 px-3 whitespace-nowrap">Status</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {masterItems.map((item) => {
                      const riwayatList = riwayatMap[item.id] || [];
                      const tarifAktif = getTarifAktifFromRiwayat(riwayatList, todayStr);
                      const isToggling = togglingItemId === item.id;
                      const isDeleting = deletingItemId === item.id;
                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-slate-50/70 ${item.aktif ? 'bg-white' : 'bg-slate-50/50 text-slate-400'}`}
                        >
                          <td className="py-3 px-4 font-bold text-slate-900">{item.nama_item}</td>
                          <td className="py-3 px-3 whitespace-nowrap font-medium">
                            {item.tipe_periode === 'bulanan' ? 'Bulanan' : 'Tahunan'}
                          </td>
                          <td className="py-3 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                            {NAMA_DOMPET_MAP[item.dompet_tujuan] || item.dompet_tujuan}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className={item.wajib_ndalem ? 'font-semibold siap-text-accent' : 'text-slate-500'}>
                              {item.wajib_ndalem ? 'Wajib' : 'Opsional'}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-mono font-extrabold siap-text-accent text-xs tabular-nums whitespace-nowrap">
                              {formatRp(tarifAktif.nominal)}
                            </div>
                            {riwayatList.length > 0 && (
                              <div className="mt-1 space-y-0.5">
                                {riwayatList.slice(0, 2).map((r) => (
                                  <div key={r.id} className="text-[10px] text-slate-400 flex items-center gap-1 whitespace-nowrap tabular-nums">
                                    <History className="w-2.5 h-2.5 shrink-0" />
                                    {formatRp(r.nominal)} (mulai {r.berlaku_mulai})
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {canManageFinance ? (
                              <button
                                type="button"
                                disabled={isToggling}
                                onClick={() => handleToggleItemAktif(item)}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer hover:underline"
                                aria-label={`Ubah status aktif ${item.nama_item}`}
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
                            {canManageFinance ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditTarifItem(item);
                                    setNewNominal(tarifAktif.nominal);
                                    setBerlakuMulai(todayStr);
                                    setCatatanPerubahan('');
                                  }}
                                  className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-bold text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" /> Ubah Tarif
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteItemTarif(item)}
                                  aria-label={`Hapus ${item.nama_item}`}
                                  title={`Hapus ${item.nama_item}`}
                                  className="px-2 py-1.5 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-600 border border-rose-200 rounded-lg inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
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
            </section>

            {/* Bagian D: Skema Biaya Pendaftaran Santri Baru (PSB) — Paket Dinamis */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 siap-text-accent shrink-0" />
                    Skema Biaya Pendaftaran Santri Baru (PSB)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Atur daftar paket pendaftaran dan rincian biayanya secara dinamis. Perubahan akan langsung tampil di halaman pendaftaran publik.
                  </p>
                </div>
                {canManageFinance && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'Reset Tarif PSB Standar?',
                          description: 'Kembalikan daftar paket PSB ke 2 paket standar (Reguler & VIP)?',
                          confirmLabel: 'Reset',
                          variant: 'warning',
                          onConfirm: () => {
                            setConfirmState(null);
                            updatePendaftaran(() => ({ ...DEFAULT_SKEMA_PENDAFTARAN }));
                            setPsbPaketList(buildDefaultPsbPaketList(DEFAULT_SKEMA_PENDAFTARAN));
                          },
                        })
                      }
                      className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Tarif PSB Standar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPsbPaketList((prev) => [
                          ...prev,
                          {
                            id: makeUid('paket'),
                            nama: `Paket Baru ${prev.length + 1}`,
                            deskripsi: 'Deskripsi fasilitas paket',
                            aktif: true,
                            items: [
                              {
                                id: makeUid('item'),
                                nama_item: 'Formulir Pendaftaran',
                                nominal: 0,
                                ikut_promo_gratis: false,
                              },
                            ],
                          },
                        ])
                      }
                      className="min-h-[36px] px-3.5 py-1.5 siap-btn-primary rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Paket
                    </button>
                  </div>
                )}
              </div>

              {/* Daftar Kartu Paket Pendaftaran Dinamis */}
              <div className="space-y-4">
                {psbPaketList.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    Belum ada paket pendaftaran. Klik <strong>+ Tambah Paket</strong> atau <strong>Reset Tarif PSB Standar</strong>.
                  </div>
                ) : (
                  psbPaketList.map((pkt, pktIdx) => {
                    const totals = computePsbPaketTotals(pkt);
                    const hasPromoItem = pkt.items.some((it) => it.ikut_promo_gratis);
                    return (
                      <div
                        key={pkt.id}
                        className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors ${
                          pkt.aktif
                            ? 'bg-slate-50/70 border-slate-200'
                            : 'bg-slate-50/40 border-slate-200/80 opacity-80'
                        }`}
                      >
                        {/* Header Paket */}
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 text-xs">
                            <div>
                              <label
                                htmlFor={`psb_pkt_nama_${pkt.id}`}
                                className="font-semibold text-slate-700 block mb-1"
                              >
                                Nama Paket #{pktIdx + 1}
                              </label>
                              <input
                                id={`psb_pkt_nama_${pkt.id}`}
                                type="text"
                                disabled={!canManageFinance}
                                value={pkt.nama}
                                placeholder="Contoh: Paket Reguler"
                                onChange={(e) =>
                                  setPsbPaketList((prev) =>
                                    prev.map((p) =>
                                      p.id === pkt.id ? { ...p, nama: e.target.value } : p
                                    )
                                  )
                                }
                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 disabled:opacity-60"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`psb_pkt_desk_${pkt.id}`}
                                className="font-semibold text-slate-700 block mb-1"
                              >
                                Deskripsi / Fasilitas
                              </label>
                              <input
                                id={`psb_pkt_desk_${pkt.id}`}
                                type="text"
                                disabled={!canManageFinance}
                                value={pkt.deskripsi}
                                placeholder="Contoh: Kamar Reguler Putra"
                                onChange={(e) =>
                                  setPsbPaketList((prev) =>
                                    prev.map((p) =>
                                      p.id === pkt.id ? { ...p, deskripsi: e.target.value } : p
                                    )
                                  )
                                }
                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 disabled:opacity-60"
                              />
                            </div>
                          </div>

                          {canManageFinance && (
                            <div className="flex items-center gap-2 shrink-0 sm:pt-5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPsbPaketList((prev) =>
                                    prev.map((p) =>
                                      p.id === pkt.id ? { ...p, aktif: !p.aktif } : p
                                    )
                                  )
                                }
                                className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                {pkt.aktif ? (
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
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    title: 'Hapus Paket PSB?',
                                    description: `Hapus paket "${pkt.nama || 'tanpa nama'}" dari daftar?`,
                                    confirmLabel: 'Hapus',
                                    variant: 'danger',
                                    onConfirm: () => {
                                      setConfirmState(null);
                                      setPsbPaketList((prev) => prev.filter((p) => p.id !== pkt.id));
                                    },
                                  })
                                }
                                aria-label={`Hapus paket ${pkt.nama}`}
                                title="Hapus Paket"
                                className="min-h-[36px] px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Hapus Paket</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Daftar Rincian Item Biaya */}
                        <div className="space-y-2 border-t border-slate-200/80 pt-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                              Rincian Item Biaya ({pkt.items.length})
                            </span>
                            {canManageFinance && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPsbPaketList((prev) =>
                                    prev.map((p) =>
                                      p.id === pkt.id
                                        ? {
                                            ...p,
                                            items: [
                                              ...p.items,
                                              {
                                                id: makeUid('item'),
                                                nama_item: '',
                                                nominal: 0,
                                                ikut_promo_gratis: false,
                                              },
                                            ],
                                          }
                                        : p
                                    )
                                  )
                                }
                                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-bold siap-text-accent inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Tambah Item
                              </button>
                            )}
                          </div>

                          {pkt.items.length === 0 ? (
                            <div className="text-[11px] text-slate-400 italic py-2">
                              Belum ada rincian item biaya pada paket ini.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {pkt.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_160px_auto_auto] gap-2 items-center bg-white border border-slate-200 rounded-xl p-2.5 text-xs"
                                >
                                  <input
                                    type="text"
                                    disabled={!canManageFinance}
                                    value={it.nama_item}
                                    placeholder="Nama item biaya (mis. Uang Pangkal Pondok)"
                                    onChange={(e) =>
                                      setPsbPaketList((prev) =>
                                        prev.map((p) =>
                                          p.id === pkt.id
                                            ? {
                                                ...p,
                                                items: p.items.map((row) =>
                                                  row.id === it.id
                                                    ? { ...row, nama_item: e.target.value }
                                                    : row
                                                ),
                                              }
                                            : p
                                        )
                                      )
                                    }
                                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 disabled:opacity-60"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    disabled={!canManageFinance}
                                    value={it.nominal}
                                    placeholder="Nominal Rp"
                                    onChange={(e) =>
                                      setPsbPaketList((prev) =>
                                        prev.map((p) =>
                                          p.id === pkt.id
                                            ? {
                                                ...p,
                                                items: p.items.map((row) =>
                                                  row.id === it.id
                                                    ? {
                                                        ...row,
                                                        nominal: Math.max(0, Number(e.target.value || 0)),
                                                      }
                                                    : row
                                                ),
                                              }
                                            : p
                                        )
                                      )
                                    }
                                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 disabled:opacity-60"
                                  />
                                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer whitespace-nowrap px-1">
                                    <input
                                      type="checkbox"
                                      disabled={!canManageFinance}
                                      checked={it.ikut_promo_gratis}
                                      onChange={(e) =>
                                        setPsbPaketList((prev) =>
                                          prev.map((p) =>
                                            p.id === pkt.id
                                              ? {
                                                  ...p,
                                                  items: p.items.map((row) =>
                                                    row.id === it.id
                                                      ? {
                                                          ...row,
                                                          ikut_promo_gratis: e.target.checked,
                                                        }
                                                      : row
                                                  ),
                                                }
                                              : p
                                          )
                                        )
                                      }
                                      className="w-3.5 h-3.5 siap-accent-control rounded"
                                    />
                                    Gratis saat Kuota Promo
                                  </label>
                                  {canManageFinance && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPsbPaketList((prev) =>
                                          prev.map((p) =>
                                            p.id === pkt.id
                                              ? {
                                                  ...p,
                                                  items: p.items.filter((row) => row.id !== it.id),
                                                }
                                              : p
                                          )
                                        )
                                      }
                                      aria-label={`Hapus item ${it.nama_item}`}
                                      title="Hapus Item"
                                      className="p-1.5 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg inline-flex items-center justify-center cursor-pointer justify-self-end"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Preview Otomatis Total Normal & Total Kuota Promo */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-200 text-xs">
                          <span className="text-[11px] text-slate-500">
                            {hasPromoItem
                              ? `Item bertanda promo digratiskan untuk ${psb.kuota_gratis_uang_pangkal} pendaftar pertama.`
                              : 'Tidak ada item bertanda gratis kuota promo pada paket ini.'}
                          </span>
                          <div className="flex flex-wrap items-center gap-3 font-mono font-bold tabular-nums">
                            <span className="text-slate-700">
                              Total Normal: <span className="text-slate-900">{formatRp(totals.totalNormal)}</span>
                            </span>
                            <span className="siap-text-accent">
                              Total Kuota Promo: {formatRp(totals.totalPromo)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pengaturan Umum PSB (Kuota, Tahun PSB, Tahun Ajaran Publik) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs pt-3 border-t border-slate-100">
                <div>
                  <label htmlFor="psb_kuota_promo" className="font-semibold text-slate-700 block mb-1.5">
                    Kuota Gratis Uang Pangkal
                  </label>
                  <input
                    id="psb_kuota_promo"
                    type="number"
                    min={0}
                    disabled={!canManageFinance}
                    value={psb.kuota_gratis_uang_pangkal}
                    onChange={(e) =>
                      updatePendaftaran((prev) => ({
                        ...prev,
                        kuota_gratis_uang_pangkal: Number(e.target.value || 0),
                      }))
                    }
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="psb_tahun_psb" className="font-semibold text-slate-700 block mb-1.5">
                    Tahun PSB (Prefix Reg &amp; NIS)
                  </label>
                  <input
                    id="psb_tahun_psb"
                    type="number"
                    min={2025}
                    max={2099}
                    disabled={!canManageFinance}
                    value={psb.tahun_psb || getDynamicTahunPsbInfo().tahunPsb}
                    onChange={(e) =>
                      updatePendaftaran((prev) => ({
                        ...prev,
                        tahun_psb: Number(e.target.value || getDynamicTahunPsbInfo().tahunPsb),
                      }))
                    }
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="psb_tahun_ajaran" className="font-semibold text-slate-700 block mb-1.5">
                    Tahun Ajaran PSB Publik
                  </label>
                  <input
                    id="psb_tahun_ajaran"
                    type="text"
                    disabled={!canManageFinance}
                    value={psb.tahun_ajaran_psb || getDynamicTahunPsbInfo().tahunAjaranPsb}
                    onChange={(e) =>
                      updatePendaftaran((prev) => ({
                        ...prev,
                        tahun_ajaran_psb: e.target.value,
                      }))
                    }
                    placeholder={getDynamicTahunPsbInfo().tahunAjaranPsb}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="psb_kuota_promo_tampil" className="font-semibold text-slate-700 block mb-1.5">
                    Tampilan Sisa Kuota Promo Awal
                  </label>
                  <input
                    id="psb_kuota_promo_tampil"
                    type="number"
                    min={1}
                    max={100}
                    disabled={!canManageFinance}
                    value={psb.kuota_promo_tampil_awal ?? 25}
                    onChange={(e) =>
                      updatePendaftaran((prev) => ({
                        ...prev,
                        kuota_promo_tampil_awal: Number(e.target.value || 25),
                      }))
                    }
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
                  />
                </div>

                <div className="flex items-end pb-1 sm:col-span-2 lg:col-span-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      disabled={!canManageFinance}
                      checked={psb.promo_aktif}
                      onChange={(e) =>
                        updatePendaftaran((prev) => ({ ...prev, promo_aktif: e.target.checked }))
                      }
                      className="w-4 h-4 siap-accent-control rounded"
                    />
                    Aktifkan Free Uang Pangkal
                  </label>
                </div>
              </div>
            </section>
          </div>
        );
      })()}

      {canAccessSettings && activeTab === 'operasional' && (
        <AturanDivisiTab
          formData={formData}
          onUpdateAturan={(updater) => {
            setFormData((prev) => ({
              ...prev,
              aturan_operasional: updater(prev.aturan_operasional),
            }));
          }}
        />
      )}

      {canAccessSettings && activeTab === 'modul' && (
        <ModulAktifUnitTab isSuperAdmin={canAccessSettings} onToast={showToast} />
      )}

      {canAccessSettings && activeTab === 'divisi' && (
        <LocalSusunanDivisiTab isSuperAdmin={canAccessSettings} onToast={showToast} />
      )}

      {((!canAccessSettings && !canManageDompetPos) || activeTab === 'tema') && (
        <TemaAplikasiTab
          tema={formData.aturan_operasional.tema}
          logoUrl={formData.logo_url}
          isSuperAdmin={canAccessSettings}
          onSaveLocalTheme={() => {
            writeTemaLocal(formData.aturan_operasional.tema);
            applyThemeToDocument(formData.aturan_operasional.tema, { logoUrl: formData.logo_url });
            setSavedSnapshot(JSON.stringify(formData));
            showToast('success', 'Preferensi tema pribadi tersimpan di perangkat ini!');
          }}
          onUpdateTema={(updater) => {
            const nextTema = updater(formData.aturan_operasional.tema);
            setFormData((prev) => ({
              ...prev,
              aturan_operasional: {
                ...prev.aturan_operasional,
                tema: nextTema,
              },
            }));
            if (!canAccessSettings) {
              writeTemaLocal(nextTema);
            }
            applyThemeToDocument(nextTema, { logoUrl: formData.logo_url });
          }}
        />
      )}
            </div>
          </div>
        );
      })()}

      {/* STICKY SAVE BAR SAAT ADA PERUBAHAN BELUM DISIMPAN */}
      {canAccessSettings && hasUnsavedChanges && (
        <div className="fixed bottom-16 md:bottom-5 inset-x-4 md:left-72 md:right-8 z-40 max-w-4xl mx-auto">
          <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 shadow-xl border border-slate-700 flex items-center justify-between gap-3">
            <span className="text-xs font-medium truncate">
              Ada perubahan pengaturan yang belum disimpan
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const reverted = JSON.parse(savedSnapshot) as PengaturanFormState;
                  setFormData(reverted);
                  setPsbPaketList(JSON.parse(savedPaketSnapshot) as PsbPaketCustom[]);
                  applyThemeToDocument(reverted.aturan_operasional.tema, {
                    logoUrl: reverted.logo_url,
                  });
                }}
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePengaturan()}
                className="min-h-[36px] px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDIT NOMINAL + KONFIRMASI TANGGAL MULAI BERLAKU */}
      {editTarifItem && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-900 text-white px-6 py-4 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-sm">Penyesuaian Nominal Tarif</h3>
                <span className="text-[11px] text-emerald-200">{editTarifItem.nama_item}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditTarifItem(null)}
                aria-label="Tutup modal ubah tarif"
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditTarif} className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
                <strong>Aturan Berlaku Surut Aman:</strong> Bulan/tagihan sebelum tanggal mulai berlaku tetap ditagih memakai tarif lama.
              </div>

              <div>
                <label htmlFor="nominal_baru" className="font-bold text-slate-700 block mb-1">
                  Nominal Baru (Rp) *
                </label>
                <input
                  id="nominal_baru"
                  type="number"
                  required
                  min={0}
                  value={newNominal}
                  onChange={(e) => setNewNominal(Number(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-sm tabular-nums"
                />
              </div>

              <div>
                <CustomDatePicker
                  size="sm"
                  label="Berlaku Mulai Tanggal *"
                  value={berlakuMulai}
                  onChange={setBerlakuMulai}
                />
              </div>

              <div>
                <label htmlFor="catatan_perubahan" className="font-semibold text-slate-700 block mb-1">
                  Catatan Penyesuaian (Opsional)
                </label>
                <input
                  id="catatan_perubahan"
                  type="text"
                  placeholder="Contoh: Penyesuaian hasil rapat pengurus"
                  value={catatanPerubahan}
                  onChange={(e) => setCatatanPerubahan(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarifItem(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Konfirmasi Perubahan Tarif'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH KATEGORI PEMBAYARAN BARU */}
      {showModalBaru && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-900 text-white px-6 py-4 flex justify-between items-center">
              <h3 className="font-bold text-sm">Tambah Kategori Pembayaran Baru</h3>
              <button
                type="button"
                onClick={() => setShowModalBaru(false)}
                aria-label="Tutup modal tambah pembayaran"
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateItemBaru} className="p-6 space-y-4 text-xs">
              <div>
                <label htmlFor="nama_item_baru" className="font-bold text-slate-700 block mb-1">
                  Nama Pembayaran *
                </label>
                <input
                  id="nama_item_baru"
                  type="text"
                  required
                  placeholder="Contoh: Seragam Pondok / Kitab Madin"
                  value={newItemForm.nama_item}
                  onChange={(e) => setNewItemForm({ ...newItemForm, nama_item: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <CustomDropdown
                    size="sm"
                    label="Jenis Periode *"
                    value={newItemForm.tipe_periode}
                    onChange={(val) =>
                      setNewItemForm({
                        ...newItemForm,
                        tipe_periode: val as 'bulanan' | 'tahunan',
                      })
                    }
                    options={[
                      { value: 'tahunan', label: 'Tahunan (Per Tahun Ajaran)' },
                      { value: 'bulanan', label: 'Bulanan (12 Bulan)' },
                    ]}
                  />
                </div>

                <div>
                  <CustomDropdown
                    size="sm"
                    align="right"
                    label="Masuk ke Dompet *"
                    value={newItemForm.dompet_tujuan}
                    onChange={(val) => setNewItemForm({ ...newItemForm, dompet_tujuan: val })}
                    options={[
                      { value: 'operasional', label: '2. Syahriyah & Tahunan' },
                      { value: 'mda', label: '4. Dompet MDA' },
                      { value: 'kas_pondok', label: '3. Dompet Kas' },
                      { value: 'pendaftaran', label: '1. Dompet Pendaftaran' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="nominal_awal_baru" className="font-bold text-slate-700 block mb-1">
                    Nominal (Rp) *
                  </label>
                  <input
                    id="nominal_awal_baru"
                    type="number"
                    required
                    min={0}
                    value={newItemForm.nominal_awal}
                    onChange={(e) =>
                      setNewItemForm({ ...newItemForm, nominal_awal: Number(e.target.value) })
                    }
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>

                <div>
                  <CustomDatePicker
                    size="sm"
                    align="right"
                    label="Berlaku Mulai *"
                    value={newItemForm.berlaku_mulai}
                    onChange={(val) => setNewItemForm({ ...newItemForm, berlaku_mulai: val })}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={newItemForm.wajib_ndalem}
                  onChange={(e) => setNewItemForm({ ...newItemForm, wajib_ndalem: e.target.checked })}
                />
                <span className="font-semibold text-slate-700">Wajib dibayar juga oleh Santri Ndalem</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModalBaru(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Kategori Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        variant={confirmState?.variant ?? 'danger'}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Konfirmasi'}
        cancelLabel="Batal"
        onCancel={() => setConfirmState(null)}
        onConfirm={() => confirmState?.onConfirm()}
      />
    </div>
  );
}
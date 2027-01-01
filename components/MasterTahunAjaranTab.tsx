'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Edit3,
  Info,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  ConfirmModal,
  CustomDatePicker,
  CustomDropdown,
} from '@/components/ui';
import {
  activateMasterTahunAjaran,
  deleteMasterTahunAjaranRow,
  fetchMasterTahunAjaran,
  saveMasterTahunAjaranRow,
  suggestNextTahunAjaran,
  TAHUN_AJARAN_STATUS_META,
  type MasterTahunAjaranRecord,
  type TahunAjaranStatus,
} from '@/lib/tahun-ajaran';

interface MasterTahunAjaranTabProps {
  canManage: boolean;
  onToast: (type: 'success' | 'error', msg: string) => void;
  onActiveTaChanged?: (kodeTa: string) => void;
}

export function MasterTahunAjaranTab({
  canManage,
  onToast,
  onActiveTaChanged,
}: MasterTahunAjaranTabProps) {
  const [rows, setRows] = useState<MasterTahunAjaranRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activatingKode, setActivatingKode] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [kodeTa, setKodeTa] = useState('');
  const [tglMulai, setTglMulai] = useState('');
  const [tglSelesai, setTglSelesai] = useState('');
  const [status, setStatus] = useState<TahunAjaranStatus>('persiapan');

  const [confirmActivate, setConfirmActivate] = useState<MasterTahunAjaranRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MasterTahunAjaranRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await fetchMasterTahunAjaran();
    setRows(res.records);
    setTableMissing(res.tableMissing);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const resetForm = (sourceRows: MasterTahunAjaranRecord[] = rows) => {
    const next = suggestNextTahunAjaran(sourceRows);
    setEditingId(null);
    setKodeTa(next.kode_ta);
    setTglMulai(next.tanggal_mulai);
    setTglSelesai(next.tanggal_selesai);
    setStatus('persiapan');
  };

  useEffect(() => {
    if (!loading && !editingId && !kodeTa && rows.length > 0) {
      const next = suggestNextTahunAjaran(rows);
      setKodeTa(next.kode_ta);
      setTglMulai(next.tanggal_mulai);
      setTglSelesai(next.tanggal_selesai);
    }
  }, [loading, editingId, kodeTa, rows]);

  const handleEdit = (row: MasterTahunAjaranRecord) => {
    setEditingId(row.id);
    setKodeTa(row.kode_ta);
    setTglMulai((row.tanggal_mulai || '').slice(0, 10));
    setTglSelesai((row.tanggal_selesai || '').slice(0, 10));
    setStatus(row.status);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSaving(true);
    const res = await saveMasterTahunAjaranRow({
      id: editingId || undefined,
      kode_ta: kodeTa,
      tanggal_mulai: tglMulai,
      tanggal_selesai: tglSelesai,
      status: editingId ? status : status === 'aktif' ? 'persiapan' : status,
    });
    setSaving(false);

    if (res.error || !res.record) {
      onToast('error', res.error || 'Gagal menyimpan Tahun Ajaran.');
      return;
    }

    onToast(
      'success',
      editingId
        ? `Tahun Ajaran ${res.record.kode_ta} diperbarui.`
        : `Tahun Ajaran ${res.record.kode_ta} ditambahkan.`
    );
    const updatedList = await fetchMasterTahunAjaran();
    setRows(updatedList.records);
    setTableMissing(updatedList.tableMissing);
    resetForm(updatedList.records);
  };

  const handleActivate = async (row: MasterTahunAjaranRecord) => {
    setConfirmActivate(null);
    setActivatingKode(row.kode_ta);
    const res = await activateMasterTahunAjaran(row.kode_ta);
    setActivatingKode(null);

    if (res.error) {
      onToast('error', res.error);
      return;
    }

    onToast(
      'success',
      `Tahun Ajaran global aktif berhasil diubah ke ${row.kode_ta}. Data induk santri & kamar tetap aman tanpa reset.`
    );
    onActiveTaChanged?.(row.kode_ta);
    await loadData();
  };

  const handleDelete = async (row: MasterTahunAjaranRecord) => {
    setConfirmDelete(null);
    const res = await deleteMasterTahunAjaranRow(row);
    if (res.error) {
      onToast('error', res.error);
      return;
    }
    onToast('success', `Tahun Ajaran ${row.kode_ta} berhasil dihapus.`);
    await loadData();
  };

  const activeRow = rows.find((r) => r.is_aktif) || null;

  return (
    <div className="space-y-4">
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 siap-text-accent shrink-0" />
              Master Tahun Ajaran Global (SIAP Kesantrian &amp; SIAP Keuangan)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Satu saklar global untuk seluruh aplikasi. Hanya ada <strong>1 Tahun Ajaran aktif</strong> pada satu waktu.
            </p>
          </div>
          {activeRow && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wide block text-emerald-700">
                TA Aktif Saat Ini
              </span>
              <strong className="text-sm font-extrabold tabular-nums">{activeRow.kode_ta}</strong>
            </div>
          )}
        </div>

        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-sky-950">
          <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
          <p>
            Saat berganti Tahun Ajaran, <strong>data induk santri dan master kamar tidak di-reset</strong>. Hanya transaksi keuangan, tagihan periode baru, dan data PSB yang terikat ke <code className="font-mono font-bold">kode_ta</code>.
          </p>
        </div>

        {tableMissing && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
            Tabel <code className="font-mono font-bold">master_tahun_ajaran</code> belum tersedia di Supabase produksi. Jalankan migrasi <code className="font-mono font-bold">supabase/migrations/20270103_master_ta_and_santri_spp.sql</code> di Supabase SQL Editor untuk mengaktifkan penyimpanan global.
          </div>
        )}

        {/* Daftar Tahun Ajaran */}
        {loading ? (
          <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Kode TA</th>
                  <th className="px-4 py-2.5 font-bold">Tanggal Mulai</th>
                  <th className="px-4 py-2.5 font-bold">Tanggal Selesai</th>
                  <th className="px-4 py-2.5 font-bold">Status</th>
                  <th className="px-4 py-2.5 font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const meta = TAHUN_AJARAN_STATUS_META[row.status] || TAHUN_AJARAN_STATUS_META.persiapan;
                  return (
                    <tr key={row.id} className={row.is_aktif ? 'bg-emerald-50/40' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-3 font-bold text-slate-900 tabular-nums">
                        {row.kode_ta}
                      </td>
                      <td className="px-4 py-3 text-slate-700 tabular-nums">
                        {(row.tanggal_mulai || '').slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 tabular-nums">
                        {(row.tanggal_selesai || '').slice(0, 10)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10.5px] font-bold border ${meta.badgeClass}`}>
                          {row.is_aktif && <CheckCircle2 className="w-3 h-3" />}
                          {row.is_aktif ? 'Aktif Global' : meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canManage ? (
                          <div className="inline-flex items-center gap-1.5">
                            {!row.is_aktif && (
                              <button
                                type="button"
                                disabled={activatingKode === row.kode_ta}
                                onClick={() => setConfirmActivate(row)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
                              >
                                {activatingKode === row.kode_ta ? 'Mengaktifkan...' : 'Jadikan Aktif'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleEdit(row)}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                              title="Edit Tahun Ajaran"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {!row.is_aktif && (
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(row)}
                                className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                                title="Hapus Tahun Ajaran"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Hanya Lihat</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Form Tambah / Edit Tahun Ajaran */}
        {canManage && (
          <form onSubmit={handleSave} className="pt-4 border-t border-slate-100 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 siap-text-accent" />
                {editingId ? `Edit Tahun Ajaran ${kodeTa}` : 'Tambah Tahun Ajaran Baru'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetForm(rows)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label htmlFor="ta_kode" className="font-semibold text-slate-700 block mb-1">
                  Kode Tahun Ajaran
                </label>
                <input
                  id="ta_kode"
                  type="text"
                  required
                  placeholder="2027/2028"
                  value={kodeTa}
                  onChange={(e) => setKodeTa(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold tabular-nums"
                />
              </div>

              <div>
                <CustomDatePicker
                  label="Tanggal Mulai"
                  size="sm"
                  value={tglMulai}
                  onChange={setTglMulai}
                />
              </div>

              <div>
                <CustomDatePicker
                  label="Tanggal Selesai"
                  size="sm"
                  value={tglSelesai}
                  onChange={setTglSelesai}
                />
              </div>

              <div>
                <CustomDropdown
                  label="Status"
                  size="sm"
                  value={status}
                  onChange={(val) => setStatus(val as TahunAjaranStatus)}
                  options={[
                    { value: 'persiapan', label: 'Persiapan' },
                    { value: 'arsip', label: 'Arsip' },
                    ...(editingId && rows.find((r) => r.id === editingId)?.is_aktif
                      ? [{ value: 'aktif', label: 'Aktif' }]
                      : []),
                  ]}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[38px] px-4 py-2 rounded-xl siap-btn-primary font-bold text-xs cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan TA' : 'Tambah Tahun Ajaran'}
              </button>
            </div>
          </form>
        )}
      </section>

      <ConfirmModal
        open={Boolean(confirmActivate)}
        title="Aktifkan Tahun Ajaran Global?"
        description={
          confirmActivate
            ? `Mengubah Tahun Ajaran aktif menjadi ${confirmActivate.kode_ta} untuk SIAP Kesantrian dan SIAP Keuangan. Tahun Ajaran sebelumnya otomatis berstatus Arsip. Data induk santri & kamar tidak akan di-reset.`
            : ''
        }
        confirmLabel="Ya, Aktifkan TA Ini"
        onCancel={() => setConfirmActivate(null)}
        onConfirm={() => {
          if (confirmActivate) void handleActivate(confirmActivate);
        }}
      />

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Hapus Tahun Ajaran?"
        description={
          confirmDelete
            ? `Hapus entri Tahun Ajaran ${confirmDelete.kode_ta}? Tindakan ini tidak memengaruhi data santri atau kamar.`
            : ''
        }
        confirmLabel="Hapus"
        variant="danger"
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) void handleDelete(confirmDelete);
        }}
      />
    </div>
  );
}

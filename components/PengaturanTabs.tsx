'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Edit3,
  GraduationCap,
  History,
  Image as ImageIcon,
  Landmark,
  Lock,
  Monitor,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Sun,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Type,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { CustomDropdown, ToggleSwitch } from '@/components/ui';
import {
  addKamarItem,
  computeTotalSaldoAwal,
  DEFAULT_KAMAR_MASTER,
  DEFAULT_PROFIL_PONDOK_PSB,
  DEFAULT_SKEMA_PENDAFTARAN,
  DEFAULT_TEMA_APLIKASI,
  FONT_OPTIONS,
  getDynamicTahunAjaranAktif,
  getDynamicTahunPsbInfo,
  getTarifAktifFromRiwayat,
  hitungRincianPendaftaran,
  isKeamananThresholdValid,
  mergeProfilPondokPsb,
  moveKamarItem,
  NAMA_DOMPET_MAP,
  removeKamarItem,
  renameKamarItem,
  runThemeTransitionWithAnimation,
  THEME_PRESETS,
  writeTemaModeOverride,
  type MasterPembayaranItem,
  type PengaturanFormState,
  type ProfilPondokPsbConfig,
  type SkemaPendaftaranConfig,
  type TarifRiwayatItem,
  type TemaAplikasiConfig,
  type ThemeDensity,
  type ThemeFont,
  type ThemeMode,
  type ThemeRadius,
} from '@/lib/pengaturan';

const HARI_OPTIONS = ['Sabtu', 'Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];

function formatRp(val: number): string {
  return `Rp ${Number(val || 0).toLocaleString('id-ID')}`;
}

/* ========================================================================== */
/* TAB 1: IDENTITAS PESANTREN & REKENING RESMI                               */
/* ========================================================================== */
interface IdentitasRekeningTabProps {
  formData: PengaturanFormState;
  onUpdateField: <K extends keyof PengaturanFormState>(field: K, value: PengaturanFormState[K]) => void;
}

export function IdentitasRekeningTab({ formData, onUpdateField }: IdentitasRekeningTabProps) {
  return (
    <div className="space-y-6">
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 siap-text-accent shrink-0" />
            Profil &amp; Identitas Pesantren
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Dipakai secara otomatis pada Kop Surat resmi, Kuitansi Keuangan, Surat Izin Pulang, dan Pusat Laporan.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label htmlFor="nama_pesantren" className="font-semibold text-slate-700 block mb-1.5">
              Nama Pesantren
            </label>
            <input
              id="nama_pesantren"
              type="text"
              value={formData.nama_pesantren}
              onChange={(e) => onUpdateField('nama_pesantren', e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 siap-ring-focus"
            />
          </div>

          <div>
            <label htmlFor="kota_surat" className="font-semibold text-slate-700 block mb-1.5">
              Kota Penetapan Surat &amp; Pengesahan
            </label>
            <input
              id="kota_surat"
              type="text"
              placeholder="Contoh: Bululawang, Malang"
              value={formData.kota_surat}
              onChange={(e) => onUpdateField('kota_surat', e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label htmlFor="no_telepon" className="font-semibold text-slate-700 block mb-1.5">
              No. Telepon / WhatsApp Resmi
            </label>
            <input
              id="no_telepon"
              type="text"
              value={formData.no_telepon}
              onChange={(e) => onUpdateField('no_telepon', e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label htmlFor="email_resmi" className="font-semibold text-slate-700 block mb-1.5">
              Email Resmi Pondok
            </label>
            <input
              id="email_resmi"
              type="email"
              placeholder="admin@pondok.id"
              value={formData.email_resmi}
              onChange={(e) => onUpdateField('email_resmi', e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="alamat_lengkap" className="font-semibold text-slate-700 block mb-1.5">
              Alamat Lengkap
            </label>
            <input
              id="alamat_lengkap"
              type="text"
              value={formData.alamat_lengkap}
              onChange={(e) => onUpdateField('alamat_lengkap', e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="slogan" className="font-semibold text-slate-700 block mb-1.5">
              Slogan / Motto Pesantren
            </label>
            <input
              id="slogan"
              type="text"
              value={formData.slogan}
              onChange={(e) => onUpdateField('slogan', e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
        </div>
      </section>
    </div>
  );
}

/* ========================================================================== */
/* TAB 2: LOGO, STEMPEL & TANDA TANGAN DIGITAL                                */
/* ========================================================================== */
interface LogoLegalitasTabProps {
  formData: PengaturanFormState;
  onUpdateField: <K extends keyof PengaturanFormState>(field: K, value: PengaturanFormState[K]) => void;
  onUploadImage: (e: React.ChangeEvent<HTMLInputElement>, fieldName: keyof PengaturanFormState) => void;
  uploadingField: string | null;
}

const ASSET_SLOTS: Array<{
  field: 'logo_url' | 'logo_watermark_url' | 'stempel_url';
  title: string;
  hint: string;
  accept: string;
}> = [
  {
    field: 'logo_url',
    title: 'Logo 1: Kop Surat & Dokumen',
    hint: 'Dipakai di header laporan, surat izin & kuitansi.',
    accept: 'image/*',
  },
  {
    field: 'logo_watermark_url',
    title: 'Logo 2: Watermark Kuitansi',
    hint: 'Logo latar belakang kuitansi resmi.',
    accept: 'image/*',
  },
  {
    field: 'stempel_url',
    title: 'Stempel Resmi Pondok',
    hint: 'Tampil di sebelah kiri TTD Pengasuh.',
    accept: 'image/png,image/*',
  },
];

const PEJABAT_SLOTS: Array<{
  nameField: 'nama_pengasuh' | 'nama_kepala_pondok' | 'nama_sekretaris' | 'nama_bendahara';
  ttdField: 'ttd_pengasuh_url' | 'ttd_kepala_pondok_url' | 'ttd_sekretaris_url' | 'ttd_bendahara_url';
  jabatanLabel: string;
  peranDoc: string;
}> = [
  {
    nameField: 'nama_pengasuh',
    ttdField: 'ttd_pengasuh_url',
    jabatanLabel: 'Pengasuh Pondok Pesantren',
    peranDoc: 'Mengetahui / Pengesahan Akhir Laporan',
  },
  {
    nameField: 'nama_kepala_pondok',
    ttdField: 'ttd_kepala_pondok_url',
    jabatanLabel: 'Ketua / Kepala Pondok',
    peranDoc: 'Penanggung Jawab Harian & Surat Resmi',
  },
  {
    nameField: 'nama_sekretaris',
    ttdField: 'ttd_sekretaris_url',
    jabatanLabel: 'Sekretaris Pondok',
    peranDoc: 'Penyusun Laporan Gabungan & Administrasi',
  },
  {
    nameField: 'nama_bendahara',
    ttdField: 'ttd_bendahara_url',
    jabatanLabel: 'Bendahara Pondok',
    peranDoc: 'Kuitansi Pembayaran & Laporan Keuangan',
  },
];

export function LogoLegalitasTab({
  formData,
  onUpdateField,
  onUploadImage,
  uploadingField,
}: LogoLegalitasTabProps) {
  return (
    <div className="space-y-6">
      {/* Kop Surat Resmi JPG/PNG (17,46 x 4,13 cm) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 siap-text-accent shrink-0" />
              Kop Surat Resmi Pondok (JPG / PNG · Rasio 17,46 × 4,13 cm)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jika diunggah, Pusat Laporan otomatis memakai gambar Kop Surat asli ini (ukuran lebar penuh A4: 17,46 × 4,13 cm) menggantikan kop teks standar.
            </p>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg siap-soft-box border shrink-0 self-start sm:self-center">
            Rasio 17,46 × 4,13 cm
          </span>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="w-full max-w-[17.46cm] mx-auto aspect-[1746/413] rounded-lg bg-white border border-dashed border-slate-300 flex items-center justify-center p-2 overflow-hidden">
            {formData.kop_surat_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={formData.kop_surat_url}
                alt="Kop Surat Resmi Pondok"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="text-center px-4">
                <p className="text-xs font-semibold text-slate-500">Belum ada gambar Kop Surat</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="min-h-[38px] px-4 py-1.5 siap-btn-primary rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5 shrink-0" />
              {uploadingField === 'kop_surat_url'
                ? 'Mengunggah...'
                : formData.kop_surat_url
                ? 'Ganti File'
                : 'Unggah Foto'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/*"
                disabled={uploadingField === 'kop_surat_url'}
                onChange={(e) => onUploadImage(e, 'kop_surat_url')}
                className="hidden"
              />
            </label>
            {formData.kop_surat_url && (
              <button
                type="button"
                onClick={() => onUpdateField('kop_surat_url', '')}
                className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-rose-600 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Kop Gambar
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Aset Visual Logo & Stempel */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ImageIcon className="w-4 h-4 siap-text-accent shrink-0" />
            Logo Lembaga &amp; Stempel Resmi
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Unggah logo lembaga dan stempel resmi pondok.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ASSET_SLOTS.map((slot) => {
            const url = formData[slot.field];
            const isUploading = uploadingField === slot.field;
            return (
              <div
                key={slot.field}
                className="flex flex-col justify-between p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-900">{slot.title}</div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{slot.hint}</p>
                </div>

                <div className="h-24 rounded-lg bg-white border border-dashed border-slate-300 flex items-center justify-center p-2">
                  {url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={url}
                      alt={slot.title}
                      referrerPolicy="no-referrer"
                      className="max-h-20 max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400">Belum ada gambar</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex-1 min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5 siap-text-accent shrink-0" />
                    {isUploading ? 'Mengunggah...' : url ? 'Ganti File' : 'Unggah File'}
                    <input
                      type="file"
                      accept={slot.accept}
                      disabled={isUploading}
                      onChange={(e) => onUploadImage(e, slot.field)}
                      className="hidden"
                    />
                  </label>
                  {url && (
                    <button
                      type="button"
                      onClick={() => onUpdateField(slot.field, '')}
                      aria-label={`Hapus ${slot.title}`}
                      className="min-h-[38px] px-2.5 py-1.5 bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-rose-600 rounded-lg transition-colors"
                      title="Hapus gambar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4 Pejabat & Preview TTD */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Landmark className="w-4 h-4 siap-text-accent shrink-0" />
            Pejabat Penanda Tangan &amp; TTD Digital
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Nama dan tanda tangan di bawah otomatis disinkronkan ke Lembar Pengesahan Pusat Laporan, Kuitansi, dan Surat Izin.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PEJABAT_SLOTS.map((p) => {
            const ttdUrl = formData[p.ttdField];
            const isUploading = uploadingField === p.ttdField;
            return (
              <div
                key={p.nameField}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div>
                  <label htmlFor={p.nameField} className="text-xs font-bold text-slate-900 block">
                    {p.jabatanLabel}
                  </label>
                  <span className="text-[11px] text-slate-500 block mt-0.5">{p.peranDoc}</span>
                </div>

                <input
                  id={p.nameField}
                  type="text"
                  value={formData[p.nameField]}
                  onChange={(e) => onUpdateField(p.nameField, e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 siap-ring-focus"
                />

                {/* Preview proporsional seperti kertas pengesahan */}
                <div className="bg-white border border-slate-200 rounded-lg p-3 text-center space-y-1">
                  <div className="text-[10px] text-slate-400">{p.jabatanLabel}</div>
                  <div className="h-14 flex items-center justify-center relative">
                    {ttdUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={ttdUrl}
                        alt={`TTD ${p.jabatanLabel}`}
                        referrerPolicy="no-referrer"
                        className="max-h-14 max-w-[160px] object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-300 italic">Area tanda tangan kosong</span>
                    )}
                  </div>
                  <div className="text-xs font-bold text-slate-800 underline underline-offset-4 decoration-slate-400">
                    {formData[p.nameField] || '-'}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex-1 min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5 siap-text-accent shrink-0" />
                    {isUploading ? 'Mengunggah...' : ttdUrl ? 'Ganti TTD' : 'Unggah TTD'}
                    <input
                      type="file"
                      accept="image/png,image/*"
                      disabled={isUploading}
                      onChange={(e) => onUploadImage(e, p.ttdField)}
                      className="hidden"
                    />
                  </label>
                  {ttdUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdateField(p.ttdField, '')}
                      aria-label={`Hapus TTD ${p.jabatanLabel}`}
                      className="min-h-[38px] px-2.5 py-1.5 bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-rose-600 rounded-lg transition-colors"
                      title="Hapus TTD"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/* ========================================================================== */
/* TAB 3: KEUANGAN, SALDO AWAL TRANSISI & MASTER TARIF DINAMIS                */
/* ========================================================================== */
interface KeuanganTarifTabProps {
  formData: PengaturanFormState;
  onUpdateField: <K extends keyof PengaturanFormState>(field: K, value: PengaturanFormState[K]) => void;
  onUpdateTahunAjaran: (val: string) => void;
  onUpdatePendaftaran: (updater: (prev: SkemaPendaftaranConfig) => SkemaPendaftaranConfig) => void;
  canManageFinance: boolean;
  masterItems: MasterPembayaranItem[];
  riwayatMap: Record<string, TarifRiwayatItem[]>;
  todayStr: string;
  onOpenNewModal: () => void;
  onOpenEditTarif: (item: MasterPembayaranItem, nominalAktif: number) => void;
  onToggleItemAktif: (item: MasterPembayaranItem) => void;
  togglingItemId: string | null;
}

export function KeuanganTarifTab({
  formData,
  onUpdateField,
  onUpdateTahunAjaran,
  onUpdatePendaftaran,
  canManageFinance,
  masterItems,
  riwayatMap,
  todayStr,
  onOpenNewModal,
  onOpenEditTarif,
  onToggleItemAktif,
  togglingItemId,
}: KeuanganTarifTabProps) {
  const totalSaldoAwal = computeTotalSaldoAwal(formData);
  const psb = formData.aturan_operasional.pendaftaran;
  const simVipPromo = hitungRincianPendaftaran({ paket: 'vip', jumlahPendaftarSaatIni: 0, skema: psb });
  const simVipNormal = hitungRincianPendaftaran({
    paket: 'vip',
    jumlahPendaftarSaatIni: psb.kuota_gratis_uang_pangkal,
    skema: psb,
  });
  const simRegPromo = hitungRincianPendaftaran({ paket: 'reguler', jumlahPendaftarSaatIni: 0, skema: psb });
  const simRegNormal = hitungRincianPendaftaran({
    paket: 'reguler',
    jumlahPendaftarSaatIni: psb.kuota_gratis_uang_pangkal,
    skema: psb,
  });

  return (
    <div className="space-y-6">
      {!canManageFinance && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 flex items-center gap-2 font-semibold">
          <Lock className="w-4 h-4 shrink-0" />
          Mode Baca Saja: Perubahan tarif, saldo awal, dan jatuh tempo Syahriah khusus untuk Admin Utama &amp; Bendahara.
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
              onChange={(e) => onUpdateField('saldo_awal_pendaftaran', Number(e.target.value || 0))}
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
              onChange={(e) => onUpdateField('saldo_awal_operasional', Number(e.target.value || 0))}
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
              onChange={(e) => onUpdateField('saldo_awal_kas_pondok', Number(e.target.value || 0))}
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
              onChange={(e) => onUpdateField('saldo_awal_mda', Number(e.target.value || 0))}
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
              onChange={(e) => onUpdateTahunAjaran(e.target.value)}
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
              onChange={(e) => onUpdateField('jatuh_tempo_tanggal', Number(e.target.value || 10))}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-900 disabled:opacity-60"
            />
            <span className="text-[11px] text-slate-400 mt-1 block">
              Lewat tanggal ini setiap bulan, tagihan bulan berjalan otomatis dihitung menunggak.
            </span>
          </div>
        </div>
      </section>

      {/* Bagian B: Master Tarif & Komponen Pembayaran */}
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
              onClick={onOpenNewModal}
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
                      onClick={() => onOpenEditTarif(item, tarifAktif.nominal)}
                      className="flex-1 min-h-[38px] px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Ubah Tarif
                    </button>
                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => onToggleItemAktif(item)}
                      className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl font-semibold text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {item.aktif ? <ToggleRight className="w-4 h-4 siap-text-accent" /> : <ToggleLeft className="w-4 h-4 text-slate-400" />}
                      {item.aktif ? 'Nonaktifkan' : 'Aktifkan'}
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
                          onClick={() => onToggleItemAktif(item)}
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
                        <button
                          type="button"
                          onClick={() => onOpenEditTarif(item, tarifAktif.nominal)}
                          className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-bold text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" /> Ubah Tarif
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
      </section>

      {/* Bagian C: Skema Biaya Pendaftaran Santri Baru (PSB) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <GraduationCap className="w-4 h-4 siap-text-accent shrink-0" />
              Skema Biaya Pendaftaran Santri Baru (PSB)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rincian biaya Paket VIP &amp; Reguler termasuk promo gratis Uang Pangkal untuk pendaftar pertama.
            </p>
          </div>
          {canManageFinance && (
            <button
              type="button"
              onClick={() => onUpdatePendaftaran(() => ({ ...DEFAULT_SKEMA_PENDAFTARAN }))}
              className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Tarif PSB Standar
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label htmlFor="psb_uang_pangkal" className="font-semibold text-slate-700 block mb-1.5">
              1. Uang Pangkal Pondok (Rp)
            </label>
            <input
              id="psb_uang_pangkal"
              type="number"
              min={0}
              disabled={!canManageFinance}
              value={psb.uang_pangkal}
              onChange={(e) =>
                onUpdatePendaftaran((prev) => ({ ...prev, uang_pangkal: Number(e.target.value || 0) }))
              }
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="psb_dipan_vip" className="font-semibold text-slate-700 block mb-1.5">
              2. Dipan (Khusus VIP) (Rp)
            </label>
            <input
              id="psb_dipan_vip"
              type="number"
              min={0}
              disabled={!canManageFinance}
              value={psb.dipan_vip}
              onChange={(e) =>
                onUpdatePendaftaran((prev) => ({ ...prev, dipan_vip: Number(e.target.value || 0) }))
              }
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="psb_formulir" className="font-semibold text-slate-700 block mb-1.5">
              3. Formulir Pendaftaran (Rp)
            </label>
            <input
              id="psb_formulir"
              type="number"
              min={0}
              disabled={!canManageFinance}
              value={psb.formulir}
              onChange={(e) =>
                onUpdatePendaftaran((prev) => ({ ...prev, formulir: Number(e.target.value || 0) }))
              }
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="psb_kotak_almari" className="font-semibold text-slate-700 block mb-1.5">
              4. Kotak Almari (Rp)
            </label>
            <input
              id="psb_kotak_almari"
              type="number"
              min={0}
              disabled={!canManageFinance}
              value={psb.kotak_almari}
              onChange={(e) =>
                onUpdatePendaftaran((prev) => ({ ...prev, kotak_almari: Number(e.target.value || 0) }))
              }
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="psb_syahriyah_vip" className="font-semibold text-slate-700 block mb-1.5">
              5a. Syahriyah VIP Bulan 1 (Rp)
            </label>
            <input
              id="psb_syahriyah_vip"
              type="number"
              min={0}
              disabled={!canManageFinance}
              value={psb.syahriyah_vip}
              onChange={(e) =>
                onUpdatePendaftaran((prev) => ({ ...prev, syahriyah_vip: Number(e.target.value || 0) }))
              }
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="psb_syahriyah_reguler" className="font-semibold text-slate-700 block mb-1.5">
              5b. Syahriyah Reguler Bulan 1 (Rp)
            </label>
            <input
              id="psb_syahriyah_reguler"
              type="number"
              min={0}
              disabled={!canManageFinance}
              value={psb.syahriyah_reguler}
              onChange={(e) =>
                onUpdatePendaftaran((prev) => ({ ...prev, syahriyah_reguler: Number(e.target.value || 0) }))
              }
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
            />
          </div>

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
                onUpdatePendaftaran((prev) => ({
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
                onUpdatePendaftaran((prev) => ({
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
                onUpdatePendaftaran((prev) => ({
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
                onUpdatePendaftaran((prev) => ({
                  ...prev,
                  kuota_promo_tampil_awal: Number(e.target.value || 25),
                }))
              }
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
            />
          </div>

          <div className="flex items-end pb-2 sm:col-span-2 lg:col-span-3">
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                disabled={!canManageFinance}
                checked={psb.promo_aktif}
                onChange={(e) =>
                  onUpdatePendaftaran((prev) => ({ ...prev, promo_aktif: e.target.checked }))
                }
                className="w-4 h-4 siap-accent-control rounded"
              />
              Aktifkan Free Uang Pangkal
            </label>
          </div>
        </div>

        {/* Ringkasan Kalkulasi Paket VIP vs Reguler */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Paket Kamar VIP</span>
              <span className="text-[11px] font-mono font-bold siap-text-accent tabular-nums">
                Normal: {formatRp(simVipNormal.totalNormal)} &middot; Promo: {formatRp(simVipPromo.totalPromo)}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 space-y-0.5 tabular-nums">
              <div>Uang Pangkal {formatRp(psb.uang_pangkal)} (Free untuk {psb.kuota_gratis_uang_pangkal} pendaftar pertama)</div>
              <div>Dipan {formatRp(psb.dipan_vip)} &middot; Formulir {formatRp(psb.formulir)} &middot; Kotak Almari {formatRp(psb.kotak_almari)}</div>
              <div>Syahriyah Bulan Pertama {formatRp(psb.syahriyah_vip)} (otomatis masuk Dompet Operasional)</div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Paket Kamar Reguler</span>
              <span className="text-[11px] font-mono font-bold siap-text-accent tabular-nums">
                Normal: {formatRp(simRegNormal.totalNormal)} &middot; Promo: {formatRp(simRegPromo.totalPromo)}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 space-y-0.5 tabular-nums">
              <div>Uang Pangkal {formatRp(psb.uang_pangkal)} (Free untuk {psb.kuota_gratis_uang_pangkal} pendaftar pertama)</div>
              <div>Formulir {formatRp(psb.formulir)} &middot; Kotak Almari {formatRp(psb.kotak_almari)}</div>
              <div>Syahriyah Bulan Pertama {formatRp(psb.syahriyah_reguler)} (otomatis masuk Dompet Operasional)</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ========================================================================== */
/* TAB 4: ATURAN OPERASIONAL DIVISI & MASTER KAMAR                            */
/* ========================================================================== */
interface AturanDivisiTabProps {
  formData: PengaturanFormState;
  onUpdateAturan: (updater: (prev: PengaturanFormState['aturan_operasional']) => PengaturanFormState['aturan_operasional']) => void;
}

export function AturanDivisiTab({ formData, onUpdateAturan }: AturanDivisiTabProps) {
  const [newKamarInput, setNewKamarInput] = useState('');
  const [kamarError, setKamarError] = useState<string | null>(null);
  const [editingKamarIdx, setEditingKamarIdx] = useState<number | null>(null);
  const [editingKamarValue, setEditingKamarValue] = useState('');

  const aturan = formData.aturan_operasional;
  const spValid = isKeamananThresholdValid(aturan.keamanan);

  const handleAddKamar = () => {
    const res = addKamarItem(aturan.daftar_kamar, newKamarInput);
    if (res.error) {
      setKamarError(res.error);
      return;
    }
    setKamarError(null);
    setNewKamarInput('');
    onUpdateAturan((prev) => ({ ...prev, daftar_kamar: res.next }));
  };

  const handleStartEditKamar = (idx: number, currentName: string) => {
    setKamarError(null);
    setEditingKamarIdx(idx);
    setEditingKamarValue(currentName);
  };

  const handleSaveEditKamar = (idx: number) => {
    const res = renameKamarItem(aturan.daftar_kamar, idx, editingKamarValue);
    if (res.error) {
      setKamarError(res.error);
      return;
    }
    setKamarError(null);
    setEditingKamarIdx(null);
    setEditingKamarValue('');
    onUpdateAturan((prev) => ({ ...prev, daftar_kamar: res.next }));
  };

  return (
    <div className="space-y-6">
      {/* 1. Master Daftar Kamar Resmi */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Master Daftar Kamar Resmi Pondok ({aturan.daftar_kamar.length} Kamar)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Urutan dan daftar kamar acuan untuk Data Santri, Musyrif Kamar, Absen Jamaah, Keamanan, dan Sie Laundry.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setKamarError(null);
              onUpdateAturan((prev) => ({ ...prev, daftar_kamar: [...DEFAULT_KAMAR_MASTER] }));
            }}
            className="min-h-[38px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Standar
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="input_kamar_baru" className="sr-only">
            Tambah nama kamar baru
          </label>
          <input
            id="input_kamar_baru"
            type="text"
            placeholder="Ketik nama kamar baru (mis. B1 atau Al-Fachriyah 5)"
            value={newKamarInput}
            onChange={(e) => {
              setNewKamarInput(e.target.value);
              if (kamarError) setKamarError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddKamar();
              }
            }}
            className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 siap-ring-focus"
          />
          <button
            type="button"
            onClick={handleAddKamar}
            className="min-h-[40px] px-4 py-2 siap-btn-primary text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Kamar
          </button>
        </div>

        {kamarError && <p className="text-xs font-semibold text-rose-600">{kamarError}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {aturan.daftar_kamar.map((kamar, idx) => {
            const isEditing = editingKamarIdx === idx;
            return (
              <div
                key={`${idx}-${kamar}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
              >
                <div className="min-w-0 flex-1 flex items-center gap-2">
                  <span className="text-[11px] text-slate-400 tabular-nums w-5 shrink-0">{idx + 1}.</span>
                  {isEditing ? (
                    <input
                      type="text"
                      autoFocus
                      value={editingKamarValue}
                      onChange={(e) => {
                        setEditingKamarValue(e.target.value);
                        if (kamarError) setKamarError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveEditKamar(idx);
                        } else if (e.key === 'Escape') {
                          setEditingKamarIdx(null);
                          setEditingKamarValue('');
                          setKamarError(null);
                        }
                      }}
                      className="flex-1 min-w-0 px-2 py-1 bg-white border border-emerald-400 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  ) : (
                    <span className="font-semibold text-slate-800 truncate">{kamar}</span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSaveEditKamar(idx)}
                        aria-label="Simpan nama kamar"
                        title="Simpan"
                        className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-md cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKamarIdx(null);
                          setEditingKamarValue('');
                          setKamarError(null);
                        }}
                        aria-label="Batal ubah kamar"
                        title="Batal"
                        className="p-1 text-slate-500 hover:bg-slate-200/70 rounded-md cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleStartEditKamar(idx, kamar)}
                        aria-label={`Edit nama kamar ${kamar}`}
                        title="Edit nama kamar"
                        className="p-1 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          onUpdateAturan((prev) => ({
                            ...prev,
                            daftar_kamar: moveKamarItem(prev.daftar_kamar, idx, 'up'),
                          }))
                        }
                        aria-label={`Naikkan urutan kamar ${kamar}`}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === aturan.daftar_kamar.length - 1}
                        onClick={() =>
                          onUpdateAturan((prev) => ({
                            ...prev,
                            daftar_kamar: moveKamarItem(prev.daftar_kamar, idx, 'down'),
                          }))
                        }
                        aria-label={`Turunkan urutan kamar ${kamar}`}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAturan((prev) => ({
                            ...prev,
                            daftar_kamar: removeKamarItem(prev.daftar_kamar, kamar),
                          }))
                        }
                        aria-label={`Hapus kamar ${kamar}`}
                        className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Aturan Perizinan & Keamanan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900">Aturan Perizinan Pulang</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Nominal infaq izin standar, denda keterlambatan, dan batas jam kembali harian.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label htmlFor="infaq_tidak_menginap" className="font-semibold text-slate-700 block mb-1.5">
                Infaq Izin Tidak Menginap (Rp)
              </label>
              <input
                id="infaq_tidak_menginap"
                type="number"
                min={0}
                value={aturan.perizinan.infaq_tidak_menginap}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    perizinan: { ...prev.perizinan, infaq_tidak_menginap: Number(e.target.value || 0) },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="infaq_menginap" className="font-semibold text-slate-700 block mb-1.5">
                Infaq Izin Menginap (Rp)
              </label>
              <input
                id="infaq_menginap"
                type="number"
                min={0}
                value={aturan.perizinan.infaq_menginap}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    perizinan: { ...prev.perizinan, infaq_menginap: Number(e.target.value || 0) },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="denda_terlambat" className="font-semibold text-slate-700 block mb-1.5">
                Denda Infaq Keterlambatan (Rp)
              </label>
              <input
                id="denda_terlambat"
                type="number"
                min={0}
                value={aturan.perizinan.denda_terlambat}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    perizinan: { ...prev.perizinan, denda_terlambat: Number(e.target.value || 0) },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="batas_jam_harian" className="font-semibold text-slate-700 block mb-1.5">
                Batas Jam Kembali Izin Harian
              </label>
              <input
                id="batas_jam_harian"
                type="time"
                value={aturan.perizinan.batas_jam_harian}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    perizinan: { ...prev.perizinan, batas_jam_harian: e.target.value },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
              />
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 siap-text-accent shrink-0" />
              Ambang Poin Keamanan &amp; Jadwal Rutin
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Batas poin penerbitan Surat Peringatan (SP1–SP3) serta jadwal operasional mingguan pondok.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label htmlFor="poin_sp1" className="font-semibold text-slate-700 block mb-1.5">
                Batas SP 1
              </label>
              <input
                id="poin_sp1"
                type="number"
                min={1}
                value={aturan.keamanan.poin_sp1}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    keamanan: { ...prev.keamanan, poin_sp1: Number(e.target.value || 0) },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="poin_sp2" className="font-semibold text-slate-700 block mb-1.5">
                Batas SP 2
              </label>
              <input
                id="poin_sp2"
                type="number"
                min={1}
                value={aturan.keamanan.poin_sp2}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    keamanan: { ...prev.keamanan, poin_sp2: Number(e.target.value || 0) },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="poin_sp3" className="font-semibold text-slate-700 block mb-1.5">
                Batas SP 3
              </label>
              <input
                id="poin_sp3"
                type="number"
                min={1}
                value={aturan.keamanan.poin_sp3}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    keamanan: { ...prev.keamanan, poin_sp3: Number(e.target.value || 0) },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums"
              />
            </div>
          </div>

          {!spValid && (
            <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Urutan batas poin harus menanjak: SP 1 &lt; SP 2 &lt; SP 3 dan lebih dari 0.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
            <div>
              <CustomDropdown
                label="Hari Rapat Rutin Pengasuh"
                value={aturan.jadwal.hari_rapat_pengasuh}
                onChange={(val) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    jadwal: { ...prev.jadwal, hari_rapat_pengasuh: val },
                  }))
                }
                options={HARI_OPTIONS.map((h) => ({ value: h, label: h }))}
              />
            </div>

            <div>
              <CustomDropdown
                label="Hari Libur Sie Laundry"
                value={aturan.jadwal.hari_libur_laundry}
                onChange={(val) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    jadwal: { ...prev.jadwal, hari_libur_laundry: val },
                  }))
                }
                options={HARI_OPTIONS.map((h) => ({ value: h, label: h }))}
              />
            </div>

            <div>
              <label htmlFor="jam_masak_pagi" className="font-semibold text-slate-700 block mb-1.5">
                Target Jam Masak Pagi (Dapur)
              </label>
              <input
                id="jam_masak_pagi"
                type="time"
                value={aturan.jadwal.jam_masak_pagi}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    jadwal: { ...prev.jadwal, jam_masak_pagi: e.target.value },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="jam_masak_sore" className="font-semibold text-slate-700 block mb-1.5">
                Target Jam Masak Sore (Dapur)
              </label>
              <input
                id="jam_masak_sore"
                type="time"
                value={aturan.jadwal.jam_masak_sore}
                onChange={(e) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    jadwal: { ...prev.jadwal, jam_masak_sore: e.target.value },
                  }))
                }
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <CustomDropdown
                label="Koreksi Kalender Hijriyah (Sesuai Rukyatul Hilal / PBNU)"
                value={String(aturan.jadwal.koreksi_hijriyah)}
                onChange={(val) =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    jadwal: { ...prev.jadwal, koreksi_hijriyah: Number(val || 0) },
                  }))
                }
                options={[
                  { value: '-2', label: '-2 Hari' },
                  { value: '-1', label: '-1 Hari' },
                  { value: '0', label: '0 Hari (Hisab Ummul Qura / Standar)' },
                  { value: '1', label: '+1 Hari' },
                  { value: '2', label: '+2 Hari' },
                ]}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Bagian 3: Profil Pondok, Berkas Wajib & Jadwal Santri (Tampil di /daftar) */}
      {(() => {
        const profil = mergeProfilPondokPsb(aturan.profil_pondok);
        const updateProfil = (
          updater: (curr: ProfilPondokPsbConfig) => ProfilPondokPsbConfig
        ) => {
          onUpdateAturan((prev) => ({
            ...prev,
            profil_pondok: updater(mergeProfilPondokPsb(prev.profil_pondok)),
          }));
        };
        const linesToArray = (text: string) =>
          text
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
        const jadwalToText = (items: Array<{ waktu: string; kegiatan: string }>) =>
          items.map((j) => `${j.waktu} | ${j.kegiatan}`).join('\n');
        const textToJadwal = (text: string) =>
          text
            .split('\n')
            .map((line) => {
              const idx = line.indexOf('|');
              if (idx === -1) return { waktu: '', kegiatan: line.trim() };
              return {
                waktu: line.slice(0, idx).trim(),
                kegiatan: line.slice(idx + 1).trim(),
              };
            })
            .filter((item) => item.waktu || item.kegiatan);

        return (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 siap-text-accent shrink-0" />
                  Profil Pondok, Berkas Wajib &amp; Jadwal Santri (Tampil di /daftar)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur teks Sejarah, Visi, Misi, Berkas Wajib, Tata Tertib, dan Jadwal Kegiatan yang dibaca wali santri saat mendaftar.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateAturan((prev) => ({
                    ...prev,
                    profil_pondok: { ...DEFAULT_PROFIL_PONDOK_PSB },
                  }))
                }
                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Profil Standar
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="md:col-span-2">
                <label htmlFor="profil_sejarah" className="font-semibold text-slate-700 block mb-1.5">
                  Sejarah Singkat Pesantren
                </label>
                <textarea
                  id="profil_sejarah"
                  rows={3}
                  value={profil.sejarahSingkat}
                  onChange={(e) =>
                    updateProfil((p) => ({ ...p, sejarahSingkat: e.target.value }))
                  }
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label htmlFor="profil_visi" className="font-semibold text-slate-700 block mb-1.5">
                  Visi Pesantren
                </label>
                <textarea
                  id="profil_visi"
                  rows={3}
                  value={profil.visi}
                  onChange={(e) => updateProfil((p) => ({ ...p, visi: e.target.value }))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label htmlFor="profil_misi" className="font-semibold text-slate-700 block mb-1.5">
                  Misi Pesantren
                </label>
                <textarea
                  id="profil_misi"
                  rows={3}
                  value={profil.misi}
                  onChange={(e) => updateProfil((p) => ({ ...p, misi: e.target.value }))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="profil_jam_kantor" className="font-semibold text-slate-700 block mb-1.5">
                  Jam Layanan Kantor Sekretariat / Sowan
                </label>
                <input
                  id="profil_jam_kantor"
                  type="text"
                  value={profil.jamKantorOffline}
                  onChange={(e) =>
                    updateProfil((p) => ({ ...p, jamKantorOffline: e.target.value }))
                  }
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label htmlFor="profil_berkas" className="font-semibold text-slate-700 block mb-1">
                  Berkas Fisik Wajib (1 baris = 1 poin)
                </label>
                <textarea
                  id="profil_berkas"
                  rows={5}
                  value={profil.berkasFisikWajib.join('\n')}
                  onChange={(e) =>
                    updateProfil((p) => ({
                      ...p,
                      berkasFisikWajib: linesToArray(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label htmlFor="profil_ketentuan" className="font-semibold text-slate-700 block mb-1">
                  Ketentuan Santri &amp; Wali (1 baris = 1 poin)
                </label>
                <textarea
                  id="profil_ketentuan"
                  rows={5}
                  value={profil.ketentuanWali.join('\n')}
                  onChange={(e) =>
                    updateProfil((p) => ({
                      ...p,
                      ketentuanWali: linesToArray(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="profil_larangan" className="font-semibold text-slate-700 block mb-1">
                  Larangan &amp; Tata Tertib Pondok (1 baris = 1 poin)
                </label>
                <textarea
                  id="profil_larangan"
                  rows={3}
                  value={profil.laranganTataTertib.join('\n')}
                  onChange={(e) =>
                    updateProfil((p) => ({
                      ...p,
                      laranganTataTertib: linesToArray(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label htmlFor="profil_jadwal_harian" className="font-semibold text-slate-700 block mb-1">
                  Jadwal Harian Santri (Format: <code className="font-mono">Waktu | Kegiatan</code>)
                </label>
                <textarea
                  id="profil_jadwal_harian"
                  rows={5}
                  value={jadwalToText(profil.jadwalHarian)}
                  onChange={(e) =>
                    updateProfil((p) => ({
                      ...p,
                      jadwalHarian: textToJadwal(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px]"
                />
              </div>

              <div>
                <label htmlFor="profil_jadwal_jumat" className="font-semibold text-slate-700 block mb-1">
                  Jadwal Malam Jumat &amp; Hari Jumat (Format: <code className="font-mono">Waktu | Kegiatan</code>)
                </label>
                <textarea
                  id="profil_jadwal_jumat"
                  rows={5}
                  value={jadwalToText(profil.jadwalJumat)}
                  onChange={(e) =>
                    updateProfil((p) => ({
                      ...p,
                      jadwalJumat: textToJadwal(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px]"
                />
              </div>
            </div>
          </section>
        );
      })()}
    </div>
  );
}

/* ========================================================================== */
/* TAB 5: TEMA & TAMPILAN APLIKASI                                            */
/* ========================================================================== */
interface TemaAplikasiTabProps {
  tema: TemaAplikasiConfig;
  logoUrl: string;
  isSuperAdmin?: boolean;
  onSaveLocalTheme?: () => void;
  onUpdateTema: (updater: (prev: TemaAplikasiConfig) => TemaAplikasiConfig) => void;
}

export function TemaAplikasiTab({
  tema,
  logoUrl,
  isSuperAdmin = false,
  onSaveLocalTheme,
  onUpdateTema,
}: TemaAplikasiTabProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <div className="space-y-4">
      {/* 1. PRATINJAU MINI DI PALING ATAS */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
            Pratinjau Mini
          </h3>
          <button
            type="button"
            onClick={() => onUpdateTema(() => ({ ...DEFAULT_TEMA_APLIKASI }))}
            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        <div className="rounded-xl overflow-hidden border border-slate-200 flex h-36 sm:h-40 text-[11px]">
          {/* Mini Sidebar */}
          <div
            className="w-28 sm:w-36 p-2.5 text-white flex flex-col justify-between shrink-0"
            style={{ backgroundColor: tema.sidebarColor }}
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                {tema.sidebarShowLogo && logoUrl ? (
                  <div className="w-5 h-5 rounded-full bg-white p-0.5 shrink-0 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logoUrl}
                      alt="Logo Preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : (
                  <div
                    className="w-5 h-5 rounded-full flex items-center justify-center font-bold text-[9px] border border-white/30 shrink-0"
                    style={{ backgroundColor: tema.primaryColor }}
                  >
                    e1
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-bold truncate leading-tight text-[10px]">{tema.appShortTitle || 'e-annursatu'}</div>
                  <div className="text-[8px] opacity-75 truncate">{tema.appSubtitle || 'An-Nur 1'}</div>
                </div>
              </div>

              <div className="space-y-1 text-[10px]">
                <div
                  className="px-2 py-0.5 rounded text-white font-semibold"
                  style={{ backgroundColor: tema.primaryColor }}
                >
                  Beranda
                </div>
                <div className="px-2 py-0.5 rounded text-white/75">Keuangan</div>
                <div className="px-2 py-0.5 rounded text-white/75">Pengaturan</div>
              </div>
            </div>
            <div className="text-[8px] opacity-60">SIAP An-Nur 1</div>
          </div>

          {/* Mini Canvas */}
          <div
            className="flex-1 p-3 flex items-center"
            style={{
              backgroundColor:
                tema.mode === 'dark' ? '#0b1120' : tema.mode === 'warm' ? '#f7f4ed' : '#f8fafc',
              color: tema.mode === 'dark' ? '#f1f5f9' : '#0f172a',
            }}
          >
            <div
              className="w-full p-3 border"
              style={{
                backgroundColor:
                  tema.mode === 'dark' ? '#111827' : tema.mode === 'warm' ? '#fffdf9' : '#ffffff',
                borderColor: tema.mode === 'dark' ? '#1e293b' : '#e2e8f0',
                borderRadius:
                  tema.radius === 'sharp' ? '6px' : tema.radius === 'rounded' ? '16px' : '10px',
              }}
            >
              <div className="font-bold text-xs">Ringkasan Pondok</div>
              <div className="text-[10px] opacity-70 mt-0.5">
                Tampilan langsung diperbarui saat opsi diubah.
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <span
                  className="inline-block px-2.5 py-1 rounded text-[10px] font-semibold text-white"
                  style={{ backgroundColor: tema.primaryColor }}
                >
                  Tombol Utama
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. MODE LAYAR, PALET WARNA & FONT */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-5 text-xs">
        {/* Mode Layar */}
        <div className="space-y-2">
          <span className="font-semibold text-slate-700 block">Mode Layar</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { key: 'light', label: 'Terang', icon: Sun },
                { key: 'dark', label: 'Gelap', icon: Moon },
                { key: 'system', label: 'Otomatis', icon: Monitor },
                { key: 'warm', label: 'Hangat', icon: Sparkles },
              ] as Array<{ key: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((m) => {
              const Icon = m.icon;
              const active = tema.mode === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const origin =
                      e.clientX || e.clientY
                        ? { x: e.clientX, y: e.clientY }
                        : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
                    runThemeTransitionWithAnimation({
                      origin,
                      applyFn: () => {
                        writeTemaModeOverride(m.key);
                        onUpdateTema((prev) => ({ ...prev, mode: m.key }));
                      },
                    });
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border flex items-center justify-center gap-2 transition-colors cursor-pointer font-semibold ${
                    active
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Palet Warna Swatches */}
        <div className="space-y-2.5 pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">Palet Warna</span>
            <span className="text-[11px] text-slate-500">
              {THEME_PRESETS.find((p) => p.key === tema.preset)?.label || 'Kustom'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {THEME_PRESETS.map((p) => {
              const active = tema.preset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  title={p.label}
                  aria-label={p.label}
                  onClick={() =>
                    onUpdateTema((prev) => ({
                      ...prev,
                      preset: p.key,
                      primaryColor: p.primaryColor,
                      sidebarColor: p.sidebarColor,
                    }))
                  }
                  className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-transform cursor-pointer border-2 ${
                    active
                      ? 'scale-110 border-emerald-600 ring-2 ring-emerald-500/25'
                      : 'border-white shadow-xs hover:scale-105'
                  }`}
                  style={{
                    background: `linear-gradient(135deg, ${p.sidebarColor} 50%, ${p.primaryColor} 50%)`,
                  }}
                >
                  {active && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Jenis Huruf (CustomDropdown) */}
        <div className="pt-3 border-t border-slate-100">
          <CustomDropdown
            label="Jenis Huruf"
            value={tema.fontFamily}
            onChange={(val) =>
              onUpdateTema((prev) => ({ ...prev, fontFamily: val as ThemeFont }))
            }
            options={FONT_OPTIONS.map((f) => ({
              value: f.key,
              label: f.label,
              description: f.desc,
            }))}
          />
        </div>

        {/* ACCORDION OPSI LANJUTAN */}
        <div className="pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            className="w-full flex items-center justify-between py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <span>Opsi Lanjutan</span>
            {showAdvanced ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-3 pt-3 border-t border-slate-100 space-y-4">
              {/* Lengkung Sudut & Kepadatan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <span className="font-semibold text-slate-700 block">Lengkung Sudut</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'sharp', label: 'Tajam' },
                        { key: 'medium', label: 'Standar' },
                        { key: 'rounded', label: 'Halus' },
                      ] as Array<{ key: ThemeRadius; label: string }>
                    ).map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        onClick={() => onUpdateTema((prev) => ({ ...prev, radius: r.key }))}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          tema.radius === r.key
                            ? 'siap-btn-primary border-transparent'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="font-semibold text-slate-700 block">Kepadatan</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { key: 'comfortable', label: 'Nyaman' },
                        { key: 'compact', label: 'Ringkas' },
                      ] as Array<{ key: ThemeDensity; label: string }>
                    ).map((d) => (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => onUpdateTema((prev) => ({ ...prev, density: d.key }))}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          tema.density === d.key
                            ? 'siap-btn-primary border-transparent'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Warna Hex Manual */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <label htmlFor="tema_sidebar_color" className="font-semibold text-slate-800 block">
                      Warna Sidebar
                    </label>
                    <span className="text-[11px] text-slate-500 tabular-nums">{tema.sidebarColor}</span>
                  </div>
                  <input
                    id="tema_sidebar_color"
                    type="color"
                    value={tema.sidebarColor}
                    onChange={(e) =>
                      onUpdateTema((prev) => ({
                        ...prev,
                        preset: 'custom',
                        sidebarColor: e.target.value,
                      }))
                    }
                    className="w-10 h-8 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <label htmlFor="tema_primary_color" className="font-semibold text-slate-800 block">
                      Warna Aksen Utama
                    </label>
                    <span className="text-[11px] text-slate-500 tabular-nums">{tema.primaryColor}</span>
                  </div>
                  <input
                    id="tema_primary_color"
                    type="color"
                    value={tema.primaryColor}
                    onChange={(e) =>
                      onUpdateTema((prev) => ({
                        ...prev,
                        preset: 'custom',
                        primaryColor: e.target.value,
                      }))
                    }
                    className="w-10 h-8 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
                  />
                </div>
              </div>

              {/* Judul / Subjudul Sidebar (Admin Utama) */}
              {isSuperAdmin && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="tema_app_title" className="font-semibold text-slate-700 block mb-1">
                        Judul Sidebar
                      </label>
                      <input
                        id="tema_app_title"
                        type="text"
                        value={tema.appShortTitle}
                        onChange={(e) =>
                          onUpdateTema((prev) => ({ ...prev, appShortTitle: e.target.value }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label htmlFor="tema_app_subtitle" className="font-semibold text-slate-700 block mb-1">
                        Subjudul Sidebar
                      </label>
                      <input
                        id="tema_app_subtitle"
                        type="text"
                        value={tema.appSubtitle}
                        onChange={(e) =>
                          onUpdateTema((prev) => ({ ...prev, appSubtitle: e.target.value }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>
                  <ToggleSwitch
                    size="sm"
                    label="Tampilkan Logo Kop di Sidebar"
                    description="Menggantikan inisial e1 di pojok atas sidebar."
                    checked={Boolean(tema.sidebarShowLogo)}
                    onChange={(checked) =>
                      onUpdateTema((prev) => ({ ...prev, sidebarShowLogo: checked }))
                    }
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {!isSuperAdmin && onSaveLocalTheme && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              Preferensi tema berlaku khusus di perangkat Anda.
            </p>
            <button
              type="button"
              onClick={onSaveLocalTheme}
              className="min-h-[38px] px-4 py-2 rounded-xl siap-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Simpan Tema Perangkat
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

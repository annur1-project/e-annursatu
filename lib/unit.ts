import type { AppModuleKey } from './auth';

export const ACTIVE_UNIT_KODE: string =
  (process.env.NEXT_PUBLIC_UNIT_KODE || 'induk_putra').trim() || 'induk_putra';

export const UNIT_CONFIG_UPDATED_EVENT = 'eannursatu:unit-config-updated';
export const ACTIVE_UNIT_CHANGED_EVENT = 'eannursatu:active-unit-changed';
export const ACTIVE_UNIT_OVERRIDE_KEY = 'eannursatu_superadmin_unit_override_v1';

export const VALID_UNIT_KODES = ['induk_putra', 'al_burhany', 'az_zubaidah'] as const;
export type ValidUnitKode = (typeof VALID_UNIT_KODES)[number];

export const UNIT_SHORT_CODES: Record<string, string> = {
  induk_putra: 'IP',
  al_burhany: 'AB',
  az_zubaidah: 'AZ',
};

/**
 * Normalisasi kode unit tanpa PERNAH fallback diam-diam ke 'induk_putra'.
 * Mengembalikan null apabila kosong/tidak tersedia.
 */
export function normalizeUnitKode(raw: unknown): string | null {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!clean) return null;
  if (clean === 'induk' || clean === 'induk_putra' || clean === 'putra_induk') return 'induk_putra';
  if (clean === 'al_burhany' || clean === 'alburhany' || clean === 'burhany') return 'al_burhany';
  if (clean === 'az_zubaidah' || clean === 'azzubaidah' || clean === 'zubaidah') return 'az_zubaidah';
  return /^[a-z0-9_]{2,40}$/.test(clean) ? clean : null;
}

export function getUnitShortCode(kodeUnit: string): string {
  const norm = normalizeUnitKode(kodeUnit) || '';
  if (UNIT_SHORT_CODES[norm]) return UNIT_SHORT_CODES[norm];
  return norm.replace(/[^a-z0-9]/g, '').slice(0, 2).toUpperCase() || 'UN';
}

export function readSuperAdminUnitOverride(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_UNIT_OVERRIDE_KEY);
    return normalizeUnitKode(raw);
  } catch {
    return null;
  }
}

export function writeSuperAdminUnitOverride(kodeUnit: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const norm = kodeUnit ? normalizeUnitKode(kodeUnit) : null;
    if (!norm) {
      window.sessionStorage.removeItem(ACTIVE_UNIT_OVERRIDE_KEY);
    } else {
      window.sessionStorage.setItem(ACTIVE_UNIT_OVERRIDE_KEY, norm);
    }
  } catch {
    // ignore storage errors
  }
}

export type ModulAktifKey =
  | 'santri'
  | 'pengurus'
  | 'keuangan'
  | 'psb'
  | 'jamaah'
  | 'perizinan'
  | 'keamanan'
  | 'kesehatan'
  | 'kebersihan'
  | 'dapur'
  | 'sarpras'
  | 'koperasi'
  | 'laundry'
  | 'kegiatan'
  | 'kalender'
  | 'laporan';

export type ModulAktifMap = Record<ModulAktifKey, boolean>;

export interface ModulAktifMetaItem {
  key: ModulAktifKey;
  label: string;
  description: string;
  appModuleKey: AppModuleKey;
}

export const MODUL_AKTIF_META: ModulAktifMetaItem[] = [
  {
    key: 'santri',
    label: 'Data Santri & EMIS',
    description: 'Induk data santri, kamar, kelas, dan ekspor EMIS.',
    appModuleKey: 'santri',
  },
  {
    key: 'pengurus',
    label: 'Data Pengurus',
    description: 'Struktur pengurus, jabatan rangkap, akun login, dan hak akses.',
    appModuleKey: 'pengurus',
  },
  {
    key: 'keuangan',
    label: 'Keuangan & Syahriyah',
    description: 'Loket pembayaran, tagihan bulanan/tahunan, buku kas, dan kuitansi.',
    appModuleKey: 'keuangan',
  },
  {
    key: 'psb',
    label: 'Pendaftaran Santri Baru (PSB)',
    description: 'Pengelolaan pendaftar baru, verifikasi berkas, dan daftar ulang.',
    appModuleKey: 'pendaftaran',
  },
  {
    key: 'jamaah',
    label: 'Absen Sholat Jamaah',
    description: 'Presensi jamaah harian santri dan rekap kedisiplinan ibadah.',
    appModuleKey: 'absen-jamaah',
  },
  {
    key: 'perizinan',
    label: 'Perizinan Pulang',
    description: 'Pengajuan, cetak surat izin pulang, dan pemantauan kembali.',
    appModuleKey: 'perizinan',
  },
  {
    key: 'keamanan',
    label: 'Keamanan & Poin Pelanggaran',
    description: 'Pencatatan pelanggaran, poin takzir, SP, dan barang sitaan.',
    appModuleKey: 'keamanan',
  },
  {
    key: 'kesehatan',
    label: 'Poskestren & Kesehatan',
    description: 'Rekam medis santri sakit, stok obat, dan penyuluhan kesehatan.',
    appModuleKey: 'kesehatan',
  },
  {
    key: 'kebersihan',
    label: 'Kebersihan & Piket',
    description: 'Area kebersihan, jadwal piket harian, dan evaluasi asrama.',
    appModuleKey: 'kebersihan',
  },
  {
    key: 'dapur',
    label: 'Dapur & Konsumsi',
    description: 'Buku masak, stok logistik dapur, dan operasional konsumsi.',
    appModuleKey: 'dapur',
  },
  {
    key: 'sarpras',
    label: 'Sarpras & Inventaris',
    description: 'Inventaris aset pondok dan laporan kerusakan fasilitas.',
    appModuleKey: 'sarpras',
  },
  {
    key: 'koperasi',
    label: 'Koperasi Pondok',
    description: 'Kas koperasi, kulaan, tutup kas harian, dan setoran pondok.',
    appModuleKey: 'koperasi',
  },
  {
    key: 'laundry',
    label: 'Sie Laundry',
    description: 'Pencatatan cucian santri, jadwal layanan, dan rekap laundry.',
    appModuleKey: 'laundry',
  },
  {
    key: 'kegiatan',
    label: 'Kegiatan Pondok',
    description: 'Dokumentasi agenda, program divisi, dan pelaksanaan kegiatan.',
    appModuleKey: 'kegiatan',
  },
  {
    key: 'kalender',
    label: 'Kalender Pondok',
    description: 'Kalender akademik, Hijriyah, dan agenda rutin pesantren.',
    appModuleKey: 'kalender',
  },
  {
    key: 'laporan',
    label: 'Pusat Laporan',
    description: 'Rekapitulasi laporan terpadu bulanan dan cetak dokumen resmi.',
    appModuleKey: 'laporan',
  },
];

export const DEFAULT_MODUL_AKTIF: ModulAktifMap = {
  santri: true,
  pengurus: true,
  keuangan: true,
  psb: true,
  jamaah: true,
  perizinan: true,
  keamanan: true,
  kesehatan: true,
  kebersihan: true,
  dapur: true,
  sarpras: true,
  koperasi: true,
  laundry: true,
  kegiatan: true,
  kalender: true,
  laporan: true,
};

export const APP_TO_MODUL_AKTIF_KEY: Partial<Record<AppModuleKey, ModulAktifKey>> = {
  santri: 'santri',
  pengurus: 'pengurus',
  keuangan: 'keuangan',
  bisyaroh: 'keuangan',
  pendaftaran: 'psb',
  'absen-jamaah': 'jamaah',
  perizinan: 'perizinan',
  keamanan: 'keamanan',
  kesehatan: 'kesehatan',
  kebersihan: 'kebersihan',
  dapur: 'dapur',
  sarpras: 'sarpras',
  koperasi: 'koperasi',
  laundry: 'laundry',
  kegiatan: 'kegiatan',
  kalender: 'kalender',
  laporan: 'laporan',
};

export const UNIT_DISPLAY_NAMES: Record<string, string> = {
  induk_putra: 'Induk Putra',
  al_burhany: 'Al-Burhany',
  az_zubaidah: 'Az-Zubaidah',
};

export interface MasterUnitAsrama {
  id?: string;
  kode_unit: string;
  nama_unit: string;
  modul_aktif: ModulAktifMap;
  aktif?: boolean;
  updated_at?: string;
}

export type KelompokDivisi = 'pimpinan' | 'dewan_harian' | 'divisi' | 'musyrif';

export const KELOMPOK_DIVISI_OPTIONS: Array<{ value: KelompokDivisi; label: string }> = [
  { value: 'pimpinan', label: 'Pimpinan / Pengasuh' },
  { value: 'dewan_harian', label: 'Dewan Harian' },
  { value: 'divisi', label: 'Divisi / Sie' },
  { value: 'musyrif', label: 'Musyrif / Pembina Kamar' },
];

export const KODE_MODUL_AKSES_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: '— Tidak Terikat Modul —' },
  { value: 'santri', label: 'Data Santri & EMIS' },
  { value: 'pengurus', label: 'Data Pengurus' },
  { value: 'keuangan', label: 'Keuangan & Syahriyah' },
  { value: 'bisyaroh', label: 'Bisyaroh Pengurus' },
  { value: 'pendaftaran', label: 'Pendaftaran PSB' },
  { value: 'absen-jamaah', label: 'Absen Jamaah' },
  { value: 'perizinan', label: 'Perizinan Pulang' },
  { value: 'keamanan', label: 'Keamanan & Poin' },
  { value: 'kesehatan', label: 'Poskestren & Kesehatan' },
  { value: 'kebersihan', label: 'Kebersihan & Piket' },
  { value: 'dapur', label: 'Dapur & Konsumsi' },
  { value: 'sarpras', label: 'Sarpras & Inventaris' },
  { value: 'koperasi', label: 'Koperasi Pondok' },
  { value: 'laundry', label: 'Sie Laundry' },
  { value: 'kegiatan', label: 'Kegiatan Pondok' },
  { value: 'kalender', label: 'Kalender Pondok' },
  { value: 'laporan', label: 'Pusat Laporan' },
];

export interface MasterDivisiItem {
  id: string;
  kode_unit: string;
  nama_divisi: string;
  kelompok: KelompokDivisi;
  kode_modul_akses: string | null;
  urutan_tampil: number;
  hitung_pengurus_aktif: boolean;
  aktif: boolean;
  created_at?: string;
  updated_at?: string;
}

export type JenisDompet = 'tunai' | 'bank';

export interface MasterDompetItem {
  id: string;
  kode_unit: string;
  kode_dompet?: string | null;
  nama_dompet: string;
  jenis: JenisDompet;
  nama_bank?: string | null;
  nomor_rekening?: string | null;
  atas_nama?: string | null;
  urutan_tampil?: number;
  aktif: boolean;
  created_at?: string;
  updated_at?: string;
}

export type JenisTagihanPos = 'pendaftaran' | 'bulanan' | 'tahunan' | 'insidental';

export const JENIS_TAGIHAN_OPTIONS: Array<{ value: JenisTagihanPos; label: string }> = [
  { value: 'pendaftaran', label: 'Pendaftaran (PSB)' },
  { value: 'bulanan', label: 'Bulanan' },
  { value: 'tahunan', label: 'Tahunan' },
  { value: 'insidental', label: 'Insidental / Sekali Bayar' },
];

export type KodeSinkronAkademik =
  | ''
  | 'ujian_mda_1'
  | 'ujian_mda_2'
  | 'raport_mda'
  | 'ujian_mmq';

export const SINKRON_AKADEMIK_OPTIONS: Array<{ value: KodeSinkronAkademik; label: string }> = [
  { value: '', label: '— Tidak Ada (Opsional) —' },
  { value: 'ujian_mda_1', label: 'Ujian MDA Semester 1 (ujian_mda_1)' },
  { value: 'ujian_mda_2', label: 'Ujian MDA Semester 2 (ujian_mda_2)' },
  { value: 'raport_mda', label: 'Raport MDA (raport_mda)' },
  { value: 'ujian_mmq', label: 'Ujian MMQ (ujian_mmq)' },
];

export interface MasterPosPembayaranItem {
  id: string;
  kode_unit: string;
  kode_item?: string | null;
  nama_item: string;
  jenis_tagihan: JenisTagihanPos;
  dompet_id: string | null;
  nominal_default: number;
  wajib_ndalem: boolean;
  kode_sinkron_akademik: KodeSinkronAkademik | string | null;
  aktif: boolean;
  urutan_tampil?: number;
  created_at?: string;
  updated_at?: string;
}

export function normalizeModulAktif(raw: unknown): ModulAktifMap {
  const result: ModulAktifMap = { ...DEFAULT_MODUL_AKTIF };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }
  const obj = raw as Record<string, unknown>;
  for (const meta of MODUL_AKTIF_META) {
    if (typeof obj[meta.key] === 'boolean') {
      result[meta.key] = obj[meta.key] as boolean;
    }
  }
  return result;
}

export function isAppModuleActive(
  modulAktif: Partial<ModulAktifMap> | null | undefined,
  appModuleKey: AppModuleKey
): boolean {
  if (
    appModuleKey === 'beranda' ||
    appModuleKey === 'pengaturan' ||
    appModuleKey === 'pwa-tools'
  ) {
    return true;
  }
  const mappedKey = APP_TO_MODUL_AKTIF_KEY[appModuleKey];
  if (!mappedKey) return true;
  if (!modulAktif) return true;
  if (typeof modulAktif[mappedKey] === 'boolean') {
    return modulAktif[mappedKey] as boolean;
  }
  return true;
}

export function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
  const code = String(e.code || '').toUpperCase();
  const msg = String(e.message || '').toLowerCase();
  const details = String(e.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    details.includes('does not exist')
  );
}

export function slugifyKode(input: string, fallback = 'item'): string {
  const clean = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return clean || fallback;
}

export function getUnitDisplayName(kodeUnit = ACTIVE_UNIT_KODE): string {
  return UNIT_DISPLAY_NAMES[kodeUnit] || kodeUnit.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function toUnitUrlSlug(kodeUnit = ACTIVE_UNIT_KODE): string {
  const norm = normalizeUnitKode(kodeUnit) || ACTIVE_UNIT_KODE;
  return norm.replace(/_/g, '-');
}

export function getUnitPsbLabel(kodeUnit = ACTIVE_UNIT_KODE): string {
  const norm = normalizeUnitKode(kodeUnit) || kodeUnit;
  if (norm === 'induk_putra') return 'Asrama Induk Putra';
  if (norm === 'al_burhany') return 'Asrama Al-Burhany';
  if (norm === 'az_zubaidah') return 'Asrama Az-Zubaidah (Putri)';
  return `Asrama ${getUnitDisplayName(norm)}`;
}

export function mapDompetToLegacyKey(dompet: MasterDompetItem | null | undefined): 'pendaftaran' | 'operasional' | 'kas_pondok' | 'mda' {
  if (!dompet) return 'operasional';
  const raw = `${dompet.kode_dompet || ''} ${dompet.nama_dompet || ''}`.toLowerCase();
  if (
    dompet.kode_dompet === 'pendaftaran' ||
    dompet.kode_dompet === 'operasional' ||
    dompet.kode_dompet === 'kas_pondok' ||
    dompet.kode_dompet === 'mda'
  ) {
    return dompet.kode_dompet;
  }
  if (raw.includes('pendaftaran') || raw.includes('psb')) return 'pendaftaran';
  if (raw.includes('mda') || raw.includes('madin') || raw.includes('mmq')) return 'mda';
  if (raw.includes('kas')) return 'kas_pondok';
  return 'operasional';
}

export function dispatchUnitConfigUpdated(modulAktif?: ModulAktifMap, kodeUnit = ACTIVE_UNIT_KODE): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(UNIT_CONFIG_UPDATED_EVENT, {
      detail: { kode_unit: kodeUnit, modul_aktif: modulAktif },
    })
  );
}

export function dispatchActiveUnitChanged(kodeUnit: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(ACTIVE_UNIT_CHANGED_EVENT, {
      detail: { kode_unit: kodeUnit },
    })
  );
}

export function buildDefaultDivisiSeed(kodeUnit = ACTIVE_UNIT_KODE): MasterDivisiItem[] {
  return [
    { id: `div-${kodeUnit}-1`, kode_unit: kodeUnit, nama_divisi: 'Pengasuh Pondok', kelompok: 'pimpinan', kode_modul_akses: null, urutan_tampil: 1, hitung_pengurus_aktif: false, aktif: true },
    { id: `div-${kodeUnit}-2`, kode_unit: kodeUnit, nama_divisi: 'Kepala Pondok', kelompok: 'dewan_harian', kode_modul_akses: null, urutan_tampil: 2, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-3`, kode_unit: kodeUnit, nama_divisi: 'Sekretaris', kelompok: 'dewan_harian', kode_modul_akses: 'santri', urutan_tampil: 3, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-4`, kode_unit: kodeUnit, nama_divisi: 'Bendahara', kelompok: 'dewan_harian', kode_modul_akses: 'keuangan', urutan_tampil: 4, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-5`, kode_unit: kodeUnit, nama_divisi: 'Sie Keamanan', kelompok: 'divisi', kode_modul_akses: 'keamanan', urutan_tampil: 5, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-6`, kode_unit: kodeUnit, nama_divisi: 'Sie Perizinan', kelompok: 'divisi', kode_modul_akses: 'perizinan', urutan_tampil: 6, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-7`, kode_unit: kodeUnit, nama_divisi: 'Sie Poskestren', kelompok: 'divisi', kode_modul_akses: 'kesehatan', urutan_tampil: 7, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-8`, kode_unit: kodeUnit, nama_divisi: 'Sie Kebersihan', kelompok: 'divisi', kode_modul_akses: 'kebersihan', urutan_tampil: 8, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-9`, kode_unit: kodeUnit, nama_divisi: 'Sie Dapur', kelompok: 'divisi', kode_modul_akses: 'dapur', urutan_tampil: 9, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-10`, kode_unit: kodeUnit, nama_divisi: 'Sie Sarpras', kelompok: 'divisi', kode_modul_akses: 'sarpras', urutan_tampil: 10, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-11`, kode_unit: kodeUnit, nama_divisi: 'Sie Koperasi', kelompok: 'divisi', kode_modul_akses: 'koperasi', urutan_tampil: 11, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-12`, kode_unit: kodeUnit, nama_divisi: 'Sie Laundry', kelompok: 'divisi', kode_modul_akses: 'laundry', urutan_tampil: 12, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-13`, kode_unit: kodeUnit, nama_divisi: 'Sie Kegiatan & Ubudiyah', kelompok: 'divisi', kode_modul_akses: 'kegiatan', urutan_tampil: 13, hitung_pengurus_aktif: true, aktif: true },
    { id: `div-${kodeUnit}-14`, kode_unit: kodeUnit, nama_divisi: 'Musyrif Kamar', kelompok: 'musyrif', kode_modul_akses: 'absen-jamaah', urutan_tampil: 14, hitung_pengurus_aktif: true, aktif: true },
  ];
}

export function buildDefaultDompetSeed(kodeUnit = ACTIVE_UNIT_KODE): MasterDompetItem[] {
  return [
    {
      id: `dmp-${kodeUnit}-1`,
      kode_unit: kodeUnit,
      kode_dompet: 'pendaftaran',
      nama_dompet: 'Dompet Pendaftaran (PSB)',
      jenis: 'tunai',
      nama_bank: '',
      nomor_rekening: '',
      atas_nama: '',
      urutan_tampil: 1,
      aktif: true,
    },
    {
      id: `dmp-${kodeUnit}-2`,
      kode_unit: kodeUnit,
      kode_dompet: 'operasional',
      nama_dompet: 'Dompet Syahriyah & Operasional',
      jenis: 'tunai',
      nama_bank: '',
      nomor_rekening: '',
      atas_nama: '',
      urutan_tampil: 2,
      aktif: true,
    },
    {
      id: `dmp-${kodeUnit}-3`,
      kode_unit: kodeUnit,
      kode_dompet: 'kas_pondok',
      nama_dompet: 'Dompet Kas Pondok',
      jenis: 'tunai',
      nama_bank: '',
      nomor_rekening: '',
      atas_nama: '',
      urutan_tampil: 3,
      aktif: true,
    },
    {
      id: `dmp-${kodeUnit}-4`,
      kode_unit: kodeUnit,
      kode_dompet: 'mda',
      nama_dompet: 'Dompet MDA (Madin)',
      jenis: 'tunai',
      nama_bank: '',
      nomor_rekening: '',
      atas_nama: '',
      urutan_tampil: 4,
      aktif: true,
    },
  ];
}

export function buildDefaultPosPembayaranSeed(
  kodeUnit = ACTIVE_UNIT_KODE
): MasterPosPembayaranItem[] {
  const dompetPendaftaran = `dmp-${kodeUnit}-1`;
  const dompetOperasional = `dmp-${kodeUnit}-2`;
  const dompetMda = `dmp-${kodeUnit}-4`;
  return [
    {
      id: `pos-${kodeUnit}-1`,
      kode_unit: kodeUnit,
      kode_item: 'syahriyah_reguler',
      nama_item: 'Syahriyah Bulanan (Reguler)',
      jenis_tagihan: 'bulanan',
      dompet_id: dompetOperasional,
      nominal_default: 425000,
      wajib_ndalem: false,
      kode_sinkron_akademik: null,
      aktif: true,
      urutan_tampil: 1,
    },
    {
      id: `pos-${kodeUnit}-2`,
      kode_unit: kodeUnit,
      kode_item: 'syahriyah_vip',
      nama_item: 'Syahriyah Bulanan (VIP)',
      jenis_tagihan: 'bulanan',
      dompet_id: dompetOperasional,
      nominal_default: 475000,
      wajib_ndalem: false,
      kode_sinkron_akademik: null,
      aktif: true,
      urutan_tampil: 2,
    },
    {
      id: `pos-${kodeUnit}-3`,
      kode_unit: kodeUnit,
      kode_item: 'syahriyah_ndalem',
      nama_item: 'Syahriyah Bulanan (Ndalem)',
      jenis_tagihan: 'bulanan',
      dompet_id: dompetOperasional,
      nominal_default: 145000,
      wajib_ndalem: true,
      kode_sinkron_akademik: null,
      aktif: true,
      urutan_tampil: 3,
    },
    {
      id: `pos-${kodeUnit}-4`,
      kode_unit: kodeUnit,
      kode_item: 'ujian_mda_1',
      nama_item: 'Ujian MDA Semester 1',
      jenis_tagihan: 'tahunan',
      dompet_id: dompetMda,
      nominal_default: 75000,
      wajib_ndalem: false,
      kode_sinkron_akademik: 'ujian_mda_1',
      aktif: true,
      urutan_tampil: 4,
    },
    {
      id: `pos-${kodeUnit}-5`,
      kode_unit: kodeUnit,
      kode_item: 'ujian_mda_2',
      nama_item: 'Ujian MDA Semester 2',
      jenis_tagihan: 'tahunan',
      dompet_id: dompetMda,
      nominal_default: 75000,
      wajib_ndalem: false,
      kode_sinkron_akademik: 'ujian_mda_2',
      aktif: true,
      urutan_tampil: 5,
    },
    {
      id: `pos-${kodeUnit}-6`,
      kode_unit: kodeUnit,
      kode_item: 'raport_mda',
      nama_item: 'Raport MDA',
      jenis_tagihan: 'tahunan',
      dompet_id: dompetMda,
      nominal_default: 50000,
      wajib_ndalem: false,
      kode_sinkron_akademik: 'raport_mda',
      aktif: true,
      urutan_tampil: 6,
    },
    {
      id: `pos-${kodeUnit}-7`,
      kode_unit: kodeUnit,
      kode_item: 'infaq_madin',
      nama_item: 'Infaq Madin',
      jenis_tagihan: 'tahunan',
      dompet_id: dompetPendaftaran,
      nominal_default: 50000,
      wajib_ndalem: false,
      kode_sinkron_akademik: null,
      aktif: true,
      urutan_tampil: 7,
    },
  ];
}

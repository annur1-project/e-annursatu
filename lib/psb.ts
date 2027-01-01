import {
  DEFAULT_SKEMA_PENDAFTARAN,
  hitungRincianPendaftaran,
  type HasilRincianPendaftaran,
  type SkemaPendaftaranConfig,
} from './pengaturan';
import { supabase } from './supabase';

export type PsbStatus =
  | 'menunggu_verifikasi'
  | 'dp_terverifikasi'
  | 'lunas_menunggu_kedatangan'
  | 'diterima_aktif'
  | 'ditolak';

export type PsbPaket = 'reguler' | 'vip';

export interface PsbPendaftaranRecord {
  id: string;
  kode_unit?: string;
  nik?: string | null;
  no_registrasi: string;
  tahun_psb: number;
  kode_ta?: string | null;
  status: PsbStatus;
  paket: PsbPaket;
  kamar_rencana: string;
  rencana_tgl_masuk: string;
  nama_lengkap: string;
  jk: 'L' | 'P';
  tempat_lahir: string;
  tgl_lahir: string;
  jenjang_pendidikan: string;
  nama_ayah: string;
  nama_ibu: string;
  nama_wali: string;
  no_wa_wali: string;
  alamat_jalan: string;
  desa: string;
  kecamatan: string;
  kabupaten: string;
  provinsi: string;
  kode_pos: string;
  dapat_promo_pangkal: boolean;
  total_biaya_awal: number;
  nominal_keringanan: number;
  catatan_keringanan: string;
  total_biaya_akhir: number;
  dp_nominal: number;
  dp_terbayar: number;
  pelunasan_terbayar: number;
  bukti_dp_url: string;
  metode_dp: 'transfer' | 'tunai';
  tgl_verifikasi_dp: string | null;
  verifikator_dp: string;
  tgl_lunas: string | null;
  santri_id: string | null;
  nis_terbit: string;
  no_kuitansi_dp: string;
  no_kuitansi_lunas: string;
  catatan_wali: string;
  catatan_pengurus: string;
  setuju_ketentuan: boolean;
  created_at: string;
  updated_at: string;
}

export const PSB_MIN_DP = 300000;
export const LS_PSB_KEY = 'siap_psb_pendaftaran_v1';
export const PSB_PAKET_LOCAL_KEY = 'siap_psb_paket_list_v1';

/**
 * Mengubah huruf awal tiap kata menjadi kapital sambil mempertahankan spasi
 * agar tidak mengganggu posisi kursor saat mengetik.
 */
export function toTitleCase(raw: string | null | undefined): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/(^|[\s\-/])([a-z])/g, (_match, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

export function normalizeTitleCaseFinal(raw: string | null | undefined): string {
  return toTitleCase(String(raw || '').replace(/\s+/g, ' ').trim());
}

export function isVipPaket(paket?: string | null): boolean {
  return String(paket || '').toLowerCase().includes('vip');
}

export function normalizePaketKey(paket?: string | null): PsbPaket {
  return isVipPaket(paket) ? 'vip' : 'reguler';
}

export interface PsbPaketCostItem {
  id: string;
  nama_item: string;
  nominal: number;
  ikut_promo_gratis: boolean;
}

export interface PsbPaketCustom {
  id: string;
  nama: string;
  deskripsi: string;
  aktif: boolean;
  items: PsbPaketCostItem[];
}

export function normalizePsbPaketListShared(raw: unknown): PsbPaketCustom[] {
  if (!Array.isArray(raw)) return [];
  return raw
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
}

export function calculateCustomPsbPaket(paket: PsbPaketCustom, isPromoAktif: boolean): {
  items: Array<PsbPaketCostItem & { nominalNormal: number; nominalBayar: number; isFreePromo: boolean }>;
  totalNormal: number;
  totalEfektif: number;
  hasPromoItem: boolean;
} {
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
    return { ...it, nominalNormal, nominalBayar, isFreePromo };
  });

  return { items, totalNormal, totalEfektif, hasPromoItem };
}

export function matchPsbPaketFromList(
  paketNameOrId: string | null | undefined,
  paketList: PsbPaketCustom[]
): PsbPaketCustom | null {
  if (!Array.isArray(paketList) || paketList.length === 0) return null;
  const target = String(paketNameOrId || '').trim().toLowerCase();
  if (!target) return null;
  const exact = paketList.find(
    (p) => p.nama.trim().toLowerCase() === target || p.id.trim().toLowerCase() === target
  );
  if (exact) return exact;
  if (target.includes('vip')) {
    return (
      paketList.find(
        (p) => p.nama.toLowerCase().includes('vip') || p.id.toLowerCase().includes('vip')
      ) || null
    );
  }
  if (target.includes('reg')) {
    return (
      paketList.find(
        (p) => p.nama.toLowerCase().includes('reg') || p.id.toLowerCase().includes('reg')
      ) || null
    );
  }
  return null;
}

export function resolvePsbApplicantBaseTotal(
  rec: Pick<PsbPendaftaranRecord, 'total_biaya_awal' | 'total_biaya_akhir' | 'nominal_keringanan' | 'paket' | 'dapat_promo_pangkal'>,
  paketList: PsbPaketCustom[],
  isPromoAktif: boolean
): number {
  const savedAwal = Number(rec.total_biaya_awal || 0);
  if (Number.isFinite(savedAwal) && savedAwal > 0) return savedAwal;

  const savedAkhir = Number(rec.total_biaya_akhir || 0);
  if (Number.isFinite(savedAkhir) && savedAkhir > 0) {
    return savedAkhir + Math.max(0, Number(rec.nominal_keringanan || 0));
  }

  const matched = matchPsbPaketFromList(rec.paket, paketList);
  if (matched) {
    const calc = calculateCustomPsbPaket(matched, Boolean(rec.dapat_promo_pangkal || isPromoAktif));
    if (calc.totalEfektif > 0) return calc.totalEfektif;
  }

  return 0;
}

export const PSB_JENJANG_OPTIONS = [
  'MTs / SMP',
  'MA / SMA / SMK',
  'Kuliah / Perguruan Tinggi',
  'Takhassus / Salaf Murni',
] as const;

/**
 * Informasi resmi Pondok Pesantren An-Nur 1 Bululawang
 * disarikan dari dokumen Profil Lengkap Pondok Pesantren An-Nur 1.
 */
export const PSB_PROFIL_PONDOK = {
  namaResmi: 'Pondok Pesantren An-Nur 1 Bululawang',
  namaArab: 'معهد النور الأول الإسلامي',
  pendiri: 'KH. Anwar Noer',
  tahunBerdiri: 1940,
  pengasuhSekarang: 'Dr. KH. A. Fahrur Rozi Burhan, S.Ag., M.Pd.',
  alamat: 'Jl. Diponegoro IV / 2-6 Bululawang (65171), Kab. Malang, Jawa Timur',
  telepon: '(0341) 805610',
  waAdminDefault: '085604551562',
  rekeningOfflinePdf: {
    bank: 'MANDIRI',
    nomor: '144-00-7488889-9',
    atasNama: 'AN NUR 1 MALANG',
  },
  jamKantorOffline: 'Setiap Hari, Pukul 07.00 – 16.00 WIB',
  sejarahSingkat:
    'Didirikan oleh KH. Anwar Noer pada tahun 1940 berawal dari langgar mengaji di desa Bululawang. Kini di bawah bimbingan Dr. KH. A. Fahrur Rozi Burhan, S.Ag., M.Pd., An-Nur 1 memadukan ketajaman intelektual, pengajian kitab & Al-Qur’an, serta pembinaan akhlaqul karimah.',
  visi:
    'Mewujudkan insan kamil yang berimbang dalam kapasitas intelektual dan moralitas serta mencetak pribadi yang shalihin dan shalihat.',
  misi:
    'Menyediakan akses pendidikan sesuai dengan tingkatan, membimbing santri dalam penguatan kajian keagamaan, serta membina santri dalam keberagamaan.',
  berkasFisikWajib: [
    'Fotocopy / Scan Kartu Keluarga (KK) — 2 lembar',
    'Fotocopy / Scan KTP Orang Tua — 2 lembar',
    'Fotocopy / Scan Akta Kelahiran — 2 lembar',
    'Fotocopy / Scan Ijazah / SKL terakhir — 2 lembar',
    'Pas Foto ukuran 3×4 — 2 lembar',
    'Wajib diantar Wali Santri & Sowan Pengasuh saat masuk pondok',
  ],
  ketentuanWali: [
    'Santri wajib menaati peraturan pondok pesantren dan prosedur perizinan.',
    'Wali tidak menjenguk santri saat kegiatan belajar/mengaji sedang berlangsung.',
    'Wali tidak menjemput santri keluar lingkungan pondok kecuali sesuai prosedur resmi.',
    'Pembayaran Syahriyah bulanan dilunasi paling lambat tanggal 10 setiap bulan.',
  ],
  peraturanRingkas: {
    kewajiban: [
      'Sekolah formal dan mengaji diniyah sesuai tingkatannya.',
      'Sholat berjamaah apabila tidak ada udzur syar’i.',
      'Menjaga nama baik pondok, kesopanan, kebersihan, serta berpakaian sopan & berkopyah saat keluar pondok.',
    ],
    larangan: [
      'Membawa atau menggunakan alat elektronik terlarang (HP, MP3, MP4, radio, dll.).',
      'Merokok, mencuri/ghosob, serta keluar area pondok tanpa izin resmi.',
      'Pulang ke rumah kecuali hari libur pondok atau izin mendesak yang disahkan Pengasuh.',
    ],
  },
  jadwalHarian: [
    { waktu: '03.00 – 05.40', kegiatan: 'Bangun, Sholat Malam, Subuh Berjamaah, Istighotsah & Pengajian Pengasuh' },
    { waktu: '06.00 – 12.00', kegiatan: 'Sholat Duha & Sekolah Formal sesuai tingkatan' },
    { waktu: '12.30 – 15.00', kegiatan: 'Jamaah Dzuhur, Madrasah Murottilil Qur’an & Istirahat' },
    { waktu: '15.30 – 17.30', kegiatan: 'Jamaah Ashar, Jam Belajar & Makan Sore' },
    { waktu: '18.00 – 22.30', kegiatan: 'Jamaah Maghrib, Yasin/Waqi’ah/Al-Mulk/Rotib, Isya, Madrasah Diniyah & Tidur' },
  ],
  jadwalJumat: [
    { waktu: 'Kamis 18.00 – 21.00', kegiatan: 'Tahlil, Yasin, Waqi’ah, Al-Mulk, Mushofahah, Muhadloroh/Manaqib/Diba’' },
    { waktu: 'Jum’at 04.15 – 08.00', kegiatan: 'Subuh & Surah Al-Kahfi, Sholat Duha, Ro’an Bersama, Khotmil Qur’an' },
    { waktu: 'Jum’at 11.30 – 16.00', kegiatan: 'Sholat Jum’at (Masjid An-Nur Al-Burhany), Ashar, Yasin & Tahlil di Maqbaroh' },
  ],
};

export const PSB_STATUS_META: Record<
  PsbStatus,
  { label: string; shortLabel: string; badgeClass: string; stepIndex: number }
> = {
  menunggu_verifikasi: {
    label: 'Menunggu Verifikasi DP',
    shortLabel: 'Menunggu DP',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    stepIndex: 1,
  },
  dp_terverifikasi: {
    label: 'DP Terverifikasi · Menunggu Konfirmasi Aktif',
    shortLabel: 'DP Terverifikasi',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    stepIndex: 2,
  },
  lunas_menunggu_kedatangan: {
    label: 'Terverifikasi & Lunas',
    shortLabel: 'Terverifikasi Lunas',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    stepIndex: 2,
  },
  diterima_aktif: {
    label: 'Resmi Santri Aktif',
    shortLabel: 'Santri Aktif',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    stepIndex: 3,
  },
  ditolak: {
    label: 'Ditolak (Bukti TF Tidak Valid)',
    shortLabel: 'Ditolak',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    stepIndex: 0,
  },
};

export const PSB_TABLE_SQL = `CREATE TABLE IF NOT EXISTS psb_pendaftaran (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  kode_unit text NOT NULL,
  no_registrasi text NOT NULL UNIQUE,
  tahun_psb integer NOT NULL DEFAULT 2027,
  status text NOT NULL DEFAULT 'menunggu_verifikasi',
  paket text NOT NULL DEFAULT 'reguler',
  kamar_rencana text DEFAULT '',
  rencana_tgl_masuk date,
  nama_lengkap text NOT NULL,
  nik text,
  jk text NOT NULL DEFAULT 'L',
  tempat_lahir text DEFAULT '',
  tgl_lahir date,
  jenjang_pendidikan text DEFAULT 'MTs / SMP',
  nama_ayah text DEFAULT '',
  nama_ibu text DEFAULT '',
  nama_wali text NOT NULL,
  no_wa_wali text NOT NULL,
  alamat_jalan text DEFAULT '',
  desa text DEFAULT '',
  kecamatan text DEFAULT '',
  kabupaten text DEFAULT '',
  provinsi text DEFAULT '',
  kode_pos text DEFAULT '',
  dapat_promo_pangkal boolean NOT NULL DEFAULT true,
  total_biaya_awal integer NOT NULL DEFAULT 0,
  nominal_keringanan integer NOT NULL DEFAULT 0,
  catatan_keringanan text DEFAULT '',
  total_biaya_akhir integer NOT NULL DEFAULT 0,
  dp_nominal integer NOT NULL DEFAULT 0,
  dp_terbayar integer NOT NULL DEFAULT 0,
  pelunasan_terbayar integer NOT NULL DEFAULT 0,
  bukti_dp_url text DEFAULT '',
  metode_dp text DEFAULT 'transfer',
  tgl_verifikasi_dp timestamptz,
  verifikator_dp text DEFAULT '',
  tgl_lunas timestamptz,
  santri_id uuid DEFAULT null,
  nis_terbit text DEFAULT '',
  no_kuitansi_dp text DEFAULT '',
  no_kuitansi_lunas text DEFAULT '',
  catatan_wali text DEFAULT '',
  catatan_pengurus text DEFAULT '',
  setuju_ketentuan boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);`;

/**
 * Normalisasi nomor HP / WhatsApp agar konsisten (format 08... untuk pencocokan)
 */
export function normalizeWaNumber(raw: string): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
}

/**
 * Konversi nomor WA lokal (08...) menjadi format link wa.me (628...)
 */
export function toWaMeDigits(raw: string): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

/**
 * Buat nomor registrasi PSB unik berurutan: PSB-27-001, PSB-27-002, dst.
 */
export function generateNextNoRegistrasi(
  existingList: Array<Pick<PsbPendaftaranRecord, 'no_registrasi'>>,
  yearFull = 2027
): string {
  const yy = String(yearFull).slice(-2);
  const prefix = `PSB-${yy}-`;
  let maxSeq = 0;
  for (const row of existingList) {
    const code = String(row.no_registrasi || '').toUpperCase();
    if (!code.startsWith(prefix)) continue;
    const seq = parseInt(code.slice(prefix.length), 10);
    if (!Number.isNaN(seq) && seq > maxSeq) {
      maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

/**
 * Hitung sisa kuota promo tampilan publik: statis di angka promosi (default 25)
 * selama kuota asli masih tersedia, dan 0 apabila kuota asli telah habis.
 */
export function computePromoDisplayRemaining(params: {
  psbRecordsCount: number;
  kuotaTotal: number;
  realQuotaUsed: number;
  promoDisplayStart?: number;
}): number {
  const total = Math.max(0, Number(params.kuotaTotal || 100));
  const realRemaining = Math.max(0, total - Math.max(0, Number(params.realQuotaUsed || 0)));
  if (realRemaining === 0) return 0;

  const startDisplay = Math.max(
    1,
    Math.min(total, Number(params.promoDisplayStart || 25))
  );
  return Math.min(realRemaining, startDisplay);
}

export interface PsbBillingSummary {
  rincian: HasilRincianPendaftaran;
  totalBiayaAwal: number;
  nominalKeringanan: number;
  totalBiayaAkhir: number;
  totalSudahDibayar: number;
  sisaTagihan: number;
  sudahLunas: boolean;
}

/**
 * Hitung total tagihan akhir, keringanan, jumlah sudah dibayar, dan sisa tagihan PSB.
 * Konsisten memakai skema terbaru (Free Uang Pangkal Rp5.000.000 untuk 100 pendaftar pertama:
 * Reguler Rp850.000 / VIP Rp2.500.000; Normal: Reguler Rp5.850.000 / VIP Rp7.500.000).
 */
export function calculatePsbBilling(params: {
  paket: PsbPaket;
  jumlahPendaftarTerhitung: number;
  skema?: Partial<SkemaPendaftaranConfig>;
  forceFreeUangPangkal?: boolean;
  nominalKeringanan?: number;
  dpTerbayar?: number;
  pelunasanTerbayar?: number;
}): PsbBillingSummary {
  const rincian = hitungRincianPendaftaran({
    paket: params.paket,
    jumlahPendaftarSaatIni: params.jumlahPendaftarTerhitung,
    skema: params.skema ?? DEFAULT_SKEMA_PENDAFTARAN,
    forceFreeUangPangkal: params.forceFreeUangPangkal,
  });

  const totalBiayaAwal = rincian.totalBayar;
  const keringanan = Math.min(totalBiayaAwal, Math.max(0, Number(params.nominalKeringanan || 0)));
  const totalBiayaAkhir = Math.max(0, totalBiayaAwal - keringanan);
  const totalSudahDibayar =
    Math.max(0, Number(params.dpTerbayar || 0)) +
    Math.max(0, Number(params.pelunasanTerbayar || 0));
  const sisaTagihan = Math.max(0, totalBiayaAkhir - totalSudahDibayar);

  return {
    rincian,
    totalBiayaAwal,
    nominalKeringanan: keringanan,
    totalBiayaAkhir,
    totalSudahDibayar,
    sisaTagihan,
    sudahLunas: sisaTagihan === 0 && totalBiayaAkhir >= 0,
  };
}

/**
 * Hitung jumlah kuota promo yang sudah terpakai (terverifikasi DP / lunas / resmi aktif).
 */
export function countVerifiedPsbQuota(
  records: Array<Pick<PsbPendaftaranRecord, 'status' | 'dapat_promo_pangkal'>>,
  existingSantriCount = 0
): number {
  const verifiedOnline = records.filter(
    (r) =>
      r.status === 'dp_terverifikasi' ||
      r.status === 'lunas_menunggu_kedatangan' ||
      r.status === 'diterima_aktif'
  ).length;
  // Catatan: saat santri diresmikan dari PSB, santri masuk ke tabel santri juga.
  // Hitung santri yang belum berasal dari status diterima_aktif agar tidak double count:
  const activeFromPsb = records.filter((r) => r.status === 'diterima_aktif').length;
  const nonPsbSantri = Math.max(0, Number(existingSantriCount || 0) - activeFromPsb);
  return nonPsbSantri + verifiedOnline;
}

/**
 * Pencarian antrean PSB publik untuk /cek-daftar.
 * Mendukung 1 No. WA Wali untuk >1 anak (jika noRegistrasi dikosongkan).
 */
export function matchPsbRecordsForGuardian(
  records: PsbPendaftaranRecord[],
  noWaInput: string,
  noRegistrasiInput?: string
): PsbPendaftaranRecord[] {
  const normWa = normalizeWaNumber(noWaInput);
  if (!normWa || normWa.length < 8) return [];
  const normReg = String(noRegistrasiInput || '').trim().toUpperCase();

  return records
    .filter((rec) => {
      const recWa = normalizeWaNumber(rec.no_wa_wali);
      if (recWa !== normWa) return false;
      if (normReg) {
        return String(rec.no_registrasi || '').trim().toUpperCase() === normReg;
      }
      return true;
    })
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
}

export function splitPelunasanForWallets(params: {
  paket: PsbPaket;
  totalSudahDibayarSebelumnya: number;
  bayarSekarang: number;
  skema?: Partial<SkemaPendaftaranConfig>;
}): { keDompetPendaftaran: number; keDompetOperasionalSyahriyah: number } {
  const s = { ...DEFAULT_SKEMA_PENDAFTARAN, ...(params.skema || {}) };
  const syahriyahTarget = params.paket === 'vip' ? Number(s.syahriyah_vip) : Number(s.syahriyah_reguler);
  const nominalSekarang = Math.max(0, Number(params.bayarSekarang || 0));
  if (nominalSekarang <= 0) {
    return { keDompetPendaftaran: 0, keDompetOperasionalSyahriyah: 0 };
  }
  const syahriyahPorsi = Math.min(nominalSekarang, syahriyahTarget);
  const pendaftaranPorsi = Math.max(0, nominalSekarang - syahriyahPorsi);
  return {
    keDompetPendaftaran: pendaftaranPorsi,
    keDompetOperasionalSyahriyah: syahriyahPorsi,
  };
}

function readLocalPsb(): PsbPendaftaranRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_PSB_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PsbPendaftaranRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalPsb(rows: PsbPendaftaranRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_PSB_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchPsbRecords(kodeUnit?: string): Promise<{
  records: PsbPendaftaranRecord[];
  tableMissing: boolean;
}> {
  const localRows = readLocalPsb().filter((r) =>
    kodeUnit ? r.kode_unit === kodeUnit : true
  );
  try {
    let query = supabase
      .from('psb_pendaftaran')
      .select('*')
      .order('created_at', { ascending: false });
    if (kodeUnit) {
      query = query.eq('kode_unit', kodeUnit);
    }
    const { data, error } = await query;

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      const missing =
        msg.includes('does not exist') ||
        msg.includes('404') ||
        msg.includes('could not find') ||
        String(error.code || '') === 'PGRST205';
      return { records: localRows, tableMissing: missing };
    }

    const remoteRows = (data || []) as PsbPendaftaranRecord[];
    const mergedMap = new Map<string, PsbPendaftaranRecord>();
    for (const r of remoteRows) mergedMap.set(r.id, r);
    const merged = Array.from(mergedMap.values()).sort((a, b) =>
      (b.created_at || '').localeCompare(a.created_at || '')
    );
    if (!kodeUnit) {
      writeLocalPsb(merged);
    } else {
      const otherUnits = readLocalPsb().filter((r) => r.kode_unit && r.kode_unit !== kodeUnit);
      writeLocalPsb([...merged, ...otherUnits]);
    }
    return { records: merged, tableMissing: false };
  } catch {
    return { records: localRows, tableMissing: true };
  }
}

export async function savePsbRecord(record: PsbPendaftaranRecord): Promise<{
  record: PsbPendaftaranRecord;
  persistedToDb: boolean;
  tableMissing: boolean;
}> {
  const local = readLocalPsb();
  const next = [record, ...local.filter((r) => r.id !== record.id)];
  writeLocalPsb(next);

  try {
    const { data, error } = await supabase
      .from('psb_pendaftaran')
      .upsert([record], { onConflict: 'id' })
      .select()
      .maybeSingle();

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      const missing =
        msg.includes('does not exist') ||
        msg.includes('could not find') ||
        String(error.code || '') === 'PGRST205';
      return { record, persistedToDb: false, tableMissing: missing };
    }
    const saved = (data as PsbPendaftaranRecord) || record;
    writeLocalPsb([saved, ...local.filter((r) => r.id !== saved.id)]);
    return { record: saved, persistedToDb: true, tableMissing: false };
  } catch {
    return { record, persistedToDb: false, tableMissing: true };
  }
}

export async function deletePsbRecord(id: string, kodeUnit?: string): Promise<void> {
  const local = readLocalPsb();
  writeLocalPsb(
    local.filter((r) => {
      if (r.id !== id) return true;
      if (kodeUnit && r.kode_unit && r.kode_unit !== kodeUnit) return true;
      return false;
    })
  );
  try {
    let query = supabase.from('psb_pendaftaran').delete().eq('id', id);
    if (kodeUnit) {
      query = query.eq('kode_unit', kodeUnit);
    }
    await query;
  } catch {
    // local already updated
  }
}

/**
 * Kompresi gambar bukti transfer di browser sebelum upload agar cepat & hemat kuota.
 */
export async function compressBuktiTransfer(file: File): Promise<{
  blob: Blob;
  dataUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Gagal memproses gambar.'));
              return;
            }
            resolve({ blob, dataUrl });
          },
          'image/jpeg',
          0.78
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// Alur Cicilan / Pelunasan PSB (terisolasi per kode_unit)
// ============================================================================

export type PsbCicilanStatus = 'menunggu_verifikasi' | 'terverifikasi' | 'ditolak';

export interface PsbCicilanRecord {
  id: string;
  psb_id: string;
  kode_unit: string;
  no_registrasi: string;
  nominal: number;
  bukti_url: string;
  catatan_wali: string | null;
  catatan_admin?: string | null;
  status: PsbCicilanStatus;
  no_kuitansi: string | null;
  verified_at: string | null;
  verified_by: string | null;
  created_at: string;
}

export const LS_PSB_CICILAN_KEY = 'siap_psb_cicilan_v1';

export const PSB_CICILAN_STATUS_META: Record<
  PsbCicilanStatus,
  { label: string; badgeClass: string }
> = {
  menunggu_verifikasi: {
    label: 'Menunggu Verifikasi',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  terverifikasi: {
    label: 'Terverifikasi',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  ditolak: {
    label: 'Ditolak',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export function computePsbSisaTagihan(rec: Pick<PsbPendaftaranRecord, 'total_biaya_akhir' | 'dp_terbayar' | 'pelunasan_terbayar'>): {
  totalBiaya: number;
  dpTerbayar: number;
  cicilanMasuk: number;
  totalDibayar: number;
  sisaTagihan: number;
} {
  const totalBiaya = Math.max(0, Number(rec.total_biaya_akhir || 0));
  const dpTerbayar = Math.max(0, Number(rec.dp_terbayar || 0));
  const cicilanMasuk = Math.max(0, Number(rec.pelunasan_terbayar || 0));
  const totalDibayar = dpTerbayar + cicilanMasuk;
  const sisaTagihan = Math.max(0, totalBiaya - totalDibayar);
  return { totalBiaya, dpTerbayar, cicilanMasuk, totalDibayar, sisaTagihan };
}

function readLocalPsbCicilan(): PsbCicilanRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_PSB_CICILAN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PsbCicilanRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalPsbCicilan(rows: PsbCicilanRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_PSB_CICILAN_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
}

function isMissingRelationOrRpcError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { message?: string; code?: string };
  const msg = String(e.message || '').toLowerCase();
  const code = String(e.code || '');
  return (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42P01' ||
    code === '42883' ||
    msg.includes('does not exist') ||
    msg.includes('could not find')
  );
}

export function groupCicilanByPsbId(rows: PsbCicilanRecord[]): Record<string, PsbCicilanRecord[]> {
  const map: Record<string, PsbCicilanRecord[]> = {};
  for (const row of rows) {
    const key = String(row.psb_id || '');
    if (!key) continue;
    if (!map[key]) map[key] = [];
    map[key].push(row);
  }
  for (const key of Object.keys(map)) {
    map[key].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  }
  return map;
}

export async function fetchPsbCicilanForUnit(kodeUnit: string): Promise<{
  records: PsbCicilanRecord[];
  tableMissing: boolean;
}> {
  if (!kodeUnit) return { records: [], tableMissing: false };
  const localRows = readLocalPsbCicilan()
    .filter((r) => r.kode_unit === kodeUnit)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  try {
    const { data, error } = await supabase
      .from('psb_cicilan')
      .select('*')
      .eq('kode_unit', kodeUnit)
      .order('created_at', { ascending: false });

    if (error) {
      return { records: localRows, tableMissing: isMissingRelationOrRpcError(error) };
    }

    const remoteRows = (data || []) as PsbCicilanRecord[];
    const otherUnits = readLocalPsbCicilan().filter((r) => r.kode_unit !== kodeUnit);
    writeLocalPsbCicilan([...remoteRows, ...otherUnits]);
    return { records: remoteRows, tableMissing: false };
  } catch {
    return { records: localRows, tableMissing: true };
  }
}

export async function fetchPsbCicilanForGuardian(
  noWaWali: string,
  noRegistrasi = '',
  matchedPsbIds: string[] = []
): Promise<{
  records: PsbCicilanRecord[];
  tableMissing: boolean;
}> {
  const normWa = normalizeWaNumber(noWaWali);
  const idSet = new Set(matchedPsbIds);
  const localRows = readLocalPsbCicilan()
    .filter((r) => (idSet.size > 0 ? idSet.has(r.psb_id) : false))
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  if (normWa.length < 8) return { records: [], tableMissing: false };

  try {
    const { data, error } = await supabase.rpc('get_psb_cicilan_publik', {
      p_no_wa_wali: normWa,
      p_no_registrasi: noRegistrasi.trim().toUpperCase(),
    });

    if (error) {
      return { records: localRows, tableMissing: isMissingRelationOrRpcError(error) };
    }

    const rows = Array.isArray(data) ? (data as PsbCicilanRecord[]) : [];
    const sorted = rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    return { records: sorted, tableMissing: false };
  } catch {
    return { records: localRows, tableMissing: true };
  }
}

export async function submitPsbCicilanViaRpc(payload: {
  psb_id: string;
  kode_unit: string;
  no_registrasi: string;
  no_wa_wali: string;
  nominal: number;
  bukti_url: string;
  catatan_wali?: string;
}): Promise<{ record: PsbCicilanRecord | null; error: string | null }> {
  const cleanPayload = {
    psb_id: payload.psb_id,
    kode_unit: payload.kode_unit,
    no_registrasi: payload.no_registrasi,
    no_wa_wali: normalizeWaNumber(payload.no_wa_wali),
    nominal: Math.round(Number(payload.nominal || 0)),
    bukti_url: payload.bukti_url.trim(),
    catatan_wali: (payload.catatan_wali || '').trim(),
  };

  try {
    const { data, error } = await supabase.rpc('submit_psb_cicilan_publik', {
      p_payload: cleanPayload,
    });

    if (error) {
      return { record: null, error: error.message || 'Gagal mengirim bukti cicilan.' };
    }

    if (data && typeof data === 'object') {
      const saved = data as PsbCicilanRecord;
      const local = readLocalPsbCicilan().filter((r) => r.id !== saved.id);
      writeLocalPsbCicilan([saved, ...local]);
      return { record: saved, error: null };
    }

    return { record: null, error: 'Server tidak mengembalikan data cicilan.' };
  } catch (err: unknown) {
    return {
      record: null,
      error: err instanceof Error ? err.message : 'Terjadi kendala saat mengirim bukti cicilan.',
    };
  }
}

export async function verifikasiPsbCicilanViaRpc(params: {
  cicilanId: string;
  aksi: 'terverifikasi' | 'ditolak';
  verifiedBy: string;
  catatanAdmin?: string;
}): Promise<{
  cicilan: PsbCicilanRecord | null;
  pendaftaran: PsbPendaftaranRecord | null;
  sisaTagihan: number;
  error: string | null;
}> {
  try {
    const { data, error } = await supabase.rpc('verifikasi_psb_cicilan', {
      p_cicilan_id: params.cicilanId,
      p_aksi: params.aksi,
      p_verified_by: params.verifiedBy.trim(),
      p_catatan_admin: (params.catatanAdmin || '').trim(),
    });

    if (error) {
      return {
        cicilan: null,
        pendaftaran: null,
        sisaTagihan: 0,
        error: error.message || 'Gagal memproses verifikasi cicilan.',
      };
    }

    const res = (data || {}) as {
      cicilan?: PsbCicilanRecord;
      pendaftaran?: PsbPendaftaranRecord;
      sisa_tagihan?: number;
    };

    if (res.cicilan) {
      const local = readLocalPsbCicilan().filter((r) => r.id !== res.cicilan!.id);
      writeLocalPsbCicilan([res.cicilan, ...local]);
    }
    if (res.pendaftaran) {
      const localPsb = readLocalPsb().filter((r) => r.id !== res.pendaftaran!.id);
      writeLocalPsb([res.pendaftaran, ...localPsb]);
    }

    return {
      cicilan: res.cicilan || null,
      pendaftaran: res.pendaftaran || null,
      sisaTagihan: Number(res.sisa_tagihan ?? 0),
      error: null,
    };
  } catch (err: unknown) {
    return {
      cicilan: null,
      pendaftaran: null,
      sisaTagihan: 0,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server saat verifikasi.',
    };
  }
}

function formatRpSimple(val: number): string {
  return `Rp ${Math.max(0, Math.round(Number(val || 0))).toLocaleString('id-ID')}`;
}

export async function downloadPsbCicilanNotaPng(params: {
  cicilan: PsbCicilanRecord;
  record: PsbPendaftaranRecord;
  pengaturan: {
    nama_pesantren: string;
    alamat_lengkap: string;
    no_telepon: string;
    email?: string;
    logo_url?: string;
    logo_watermark_url?: string;
    stempel_url?: string;
    nama_bendahara?: string;
    ttd_bendahara_url?: string;
  };
}): Promise<void> {
  const { cicilan, record, pengaturan } = params;
  const width = 1680;
  const height = 800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung pembuatan gambar nota.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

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

  const [logoKopImg, watermarkImg, stempelImg, ttdImg] = await Promise.all([
    loadImg(pengaturan.logo_url),
    loadImg(pengaturan.logo_watermark_url || pengaturan.logo_url),
    loadImg(pengaturan.stempel_url),
    loadImg(pengaturan.ttd_bendahara_url),
  ]);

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

  let textStartX = 48;
  if (logoKopImg) {
    ctx.drawImage(logoKopImg, 44, 34, 88, 88);
    textStartX = 148;
  }

  ctx.fillStyle = '#064e3b';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(String(pengaturan.nama_pesantren || PSB_PROFIL_PONDOK.namaResmi).toUpperCase(), textStartX, 68);

  ctx.fillStyle = '#475569';
  ctx.font = '18px sans-serif';
  ctx.fillText(pengaturan.alamat_lengkap || PSB_PROFIL_PONDOK.alamat, textStartX, 96);
  ctx.fillText(
    `Telp/WA: ${pengaturan.no_telepon || PSB_PROFIL_PONDOK.waAdminDefault}${pengaturan.email ? `  |  Email: ${pengaturan.email}` : ''}`,
    textStartX,
    120
  );

  const nomorNota = cicilan.no_kuitansi || `KWT-PSBC-${cicilan.id.slice(0, 8).toUpperCase()}`;
  const tanggalNota = (cicilan.verified_at || cicilan.created_at || new Date().toISOString()).slice(0, 10);

  ctx.fillStyle = '#065f46';
  ctx.fillRect(width - 470, 36, 426, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NOTA CICILAN / PELUNASAN PSB', width - 257, 65);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(nomorNota, width - 257, 105);
  ctx.fillStyle = '#475569';
  ctx.font = '16px sans-serif';
  ctx.fillText(`Tanggal Verifikasi: ${tanggalNota}`, width - 257, 127);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#065f46';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(40, 142);
  ctx.lineTo(width - 40, 142);
  ctx.stroke();

  const billing = computePsbSisaTagihan(record);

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

  drawPair('No. Registrasi :', record.no_registrasi, 72, 260, 214);
  drawPair('Calon Santri :', toTitleCase(record.nama_lengkap), 72, 260, 262);
  drawPair('Nama Wali :', `${toTitleCase(record.nama_wali)} (${record.no_wa_wali})`, 72, 260, 310, false);
  drawPair('Paket Program :', String(record.paket || '').toUpperCase(), 72, 260, 358);

  drawPair('Total Biaya Akhir :', formatRpSimple(billing.totalBiaya), 880, 1095, 214);
  drawPair('DP Terbayar :', formatRpSimple(billing.dpTerbayar), 880, 1095, 262);
  drawPair('Total Cicilan Masuk :', formatRpSimple(billing.cicilanMasuk), 880, 1095, 310);

  ctx.fillStyle = '#475569';
  ctx.font = '19px sans-serif';
  ctx.fillText('Sisa Tagihan :', 880, 358);
  ctx.fillStyle = billing.sisaTagihan > 0 ? '#92400e' : '#047857';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText(billing.sisaTagihan > 0 ? formatRpSimple(billing.sisaTagihan) : 'LUNAS', 1095, 358);

  ctx.fillStyle = '#ecfdf5';
  ctx.fillRect(44, 422, 980, 118);
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(44, 422, 980, 118);

  ctx.fillStyle = '#047857';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText('NOMINAL CICILAN / PELUNASAN DITERIMA', 68, 460);

  ctx.fillStyle = '#064e3b';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText(formatRpSimple(cicilan.nominal), 68, 514);

  ctx.fillStyle = '#334155';
  ctx.font = '18px sans-serif';
  if (billing.sisaTagihan > 0) {
    ctx.fillText(`Sisa tagihan pendaftaran saat ini: ${formatRpSimple(billing.sisaTagihan)}.`, 48, 590);
    ctx.fillText('Dapat dicicil atau dilunasi kembali sebelum peresmian Santri Aktif.', 48, 620);
  } else {
    ctx.fillText('Status Pembayaran Pendaftaran: LUNAS. Menunggu kedatangan & peresmian Santri Aktif.', 48, 594);
  }
  if (cicilan.catatan_wali) {
    ctx.fillStyle = '#475569';
    ctx.font = '17px sans-serif';
    ctx.fillText(`Catatan Wali: ${cicilan.catatan_wali}`, 48, 658);
  }

  ctx.fillStyle = '#64748b';
  ctx.font = 'italic 16px sans-serif';
  ctx.fillText('Catatan: Harap simpan gambar nota kuitansi ini sebagai bukti pembayaran resmi pondok.', 48, 724);

  const signCenterX = width - 255;
  ctx.fillStyle = '#334155';
  ctx.font = '19px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Bululawang, ${tanggalNota}`, signCenterX, 456);
  ctx.fillText('Bendahara / Penerima,', signCenterX, 484);

  if (stempelImg) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.drawImage(stempelImg, signCenterX - 115, 505, 115, 115);
    ctx.restore();
  }
  if (ttdImg) {
    ctx.drawImage(ttdImg, signCenterX - 75, 515, 150, 88);
  }

  const signerName = pengaturan.nama_bendahara || cicilan.verified_by || 'Bendahara PSB';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(signerName, signCenterX, 668);

  const nameW = ctx.measureText(signerName).width;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(signCenterX - nameW / 2, 675);
  ctx.lineTo(signCenterX + nameW / 2, 675);
  ctx.stroke();
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = `Nota_Cicilan_${nomorNota}_${toTitleCase(record.nama_lengkap).replace(/\s+/g, '_')}.png`;
  link.href = dataUrl;
  link.click();
}


import { getDynamicTahunAjaranAktif, getDynamicTodayIsoWib } from './pengaturan';
import { supabase } from './supabase';

export type TahunAjaranStatus = 'persiapan' | 'aktif' | 'arsip';

export interface MasterTahunAjaranRecord {
  id: string;
  kode_ta: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  is_aktif: boolean;
  status: TahunAjaranStatus;
  created_at?: string;
  updated_at?: string;
}

export const LS_MASTER_TA_KEY = 'siap_master_tahun_ajaran_v1';

export const TAHUN_AJARAN_STATUS_META: Record<
  TahunAjaranStatus,
  { label: string; badgeClass: string }
> = {
  persiapan: {
    label: 'Persiapan',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  aktif: {
    label: 'Aktif',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  arsip: {
    label: 'Arsip',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

export function buildFallbackMasterTahunAjaran(now: Date = new Date()): MasterTahunAjaranRecord[] {
  const activeKode = getDynamicTahunAjaranAktif(now);
  const startYr = parseInt(activeKode.split('/')[0] || String(now.getFullYear()), 10);
  const nextKode = `${startYr + 1}/${startYr + 2}`;
  return [
    {
      id: `local-ta-${startYr}`,
      kode_ta: activeKode,
      tanggal_mulai: `${startYr}-07-01`,
      tanggal_selesai: `${startYr + 1}-06-30`,
      is_aktif: true,
      status: 'aktif',
    },
    {
      id: `local-ta-${startYr + 1}`,
      kode_ta: nextKode,
      tanggal_mulai: `${startYr + 1}-07-01`,
      tanggal_selesai: `${startYr + 2}-06-30`,
      is_aktif: false,
      status: 'persiapan',
    },
  ];
}

function readLocalMasterTa(): MasterTahunAjaranRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_MASTER_TA_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MasterTahunAjaranRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalMasterTa(rows: MasterTahunAjaranRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_MASTER_TA_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
}

function isMissingMasterTaError(err: unknown): boolean {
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

function sortMasterTa(rows: MasterTahunAjaranRecord[]): MasterTahunAjaranRecord[] {
  return [...rows].sort((a, b) => (b.tanggal_mulai || '').localeCompare(a.tanggal_mulai || ''));
}

export async function fetchMasterTahunAjaran(): Promise<{
  records: MasterTahunAjaranRecord[];
  activeRecord: MasterTahunAjaranRecord | null;
  tableMissing: boolean;
}> {
  const localRows = readLocalMasterTa();
  const fallback = localRows.length > 0 ? sortMasterTa(localRows) : buildFallbackMasterTahunAjaran();

  try {
    const { data, error } = await supabase
      .from('master_tahun_ajaran')
      .select('*')
      .order('tanggal_mulai', { ascending: false });

    if (error) {
      return {
        records: fallback,
        activeRecord: fallback.find((r) => r.is_aktif) || fallback[0] || null,
        tableMissing: isMissingMasterTaError(error),
      };
    }

    const remoteRows = sortMasterTa((data || []) as MasterTahunAjaranRecord[]);
    if (remoteRows.length > 0) {
      writeLocalMasterTa(remoteRows);
      return {
        records: remoteRows,
        activeRecord: remoteRows.find((r) => r.is_aktif) || remoteRows[0] || null,
        tableMissing: false,
      };
    }

    return {
      records: fallback,
      activeRecord: fallback.find((r) => r.is_aktif) || fallback[0] || null,
      tableMissing: false,
    };
  } catch {
    return {
      records: fallback,
      activeRecord: fallback.find((r) => r.is_aktif) || fallback[0] || null,
      tableMissing: true,
    };
  }
}

export async function getActiveTahunAjaranGlobal(): Promise<string> {
  const { activeRecord } = await fetchMasterTahunAjaran();
  return activeRecord?.kode_ta || getDynamicTahunAjaranAktif();
}

export async function saveMasterTahunAjaranRow(input: {
  id?: string;
  kode_ta: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  status: TahunAjaranStatus;
}): Promise<{ record: MasterTahunAjaranRecord | null; error: string | null }> {
  const kodeTa = input.kode_ta.trim();
  const tglMulai = input.tanggal_mulai.slice(0, 10);
  const tglSelesai = input.tanggal_selesai.slice(0, 10);

  if (!kodeTa) return { record: null, error: 'Kode Tahun Ajaran wajib diisi (contoh: 2027/2028).' };
  if (!tglMulai || !tglSelesai) {
    return { record: null, error: 'Tanggal mulai dan tanggal selesai wajib diisi.' };
  }
  if (tglSelesai <= tglMulai) {
    return { record: null, error: 'Tanggal selesai harus lebih besar dari tanggal mulai.' };
  }

  try {
    const payload = {
      kode_ta: kodeTa,
      tanggal_mulai: tglMulai,
      tanggal_selesai: tglSelesai,
      status: input.status,
      updated_at: new Date().toISOString(),
    };

    const query = input.id
      ? supabase.from('master_tahun_ajaran').update(payload).eq('id', input.id).select().single()
      : supabase
          .from('master_tahun_ajaran')
          .insert([{ ...payload, is_aktif: false }])
          .select()
          .single();

    const { data, error } = await query;
    if (error) {
      return { record: null, error: error.message || 'Gagal menyimpan Tahun Ajaran.' };
    }

    const saved = data as MasterTahunAjaranRecord;
    const local = readLocalMasterTa().filter((r) => r.id !== saved.id && r.kode_ta !== saved.kode_ta);
    writeLocalMasterTa(sortMasterTa([saved, ...local]));
    return { record: saved, error: null };
  } catch (err: unknown) {
    return {
      record: null,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server.',
    };
  }
}

export async function activateMasterTahunAjaran(kodeTa: string): Promise<{
  record: MasterTahunAjaranRecord | null;
  error: string | null;
}> {
  const cleanKode = kodeTa.trim();
  if (!cleanKode) return { record: null, error: 'Kode Tahun Ajaran tidak valid.' };

  try {
    const { data, error } = await supabase.rpc('set_tahun_ajaran_aktif', {
      p_kode_ta: cleanKode,
    });

    if (error) {
      return { record: null, error: error.message || 'Gagal mengaktifkan Tahun Ajaran.' };
    }

    const activated = (data || null) as MasterTahunAjaranRecord | null;
    const local = readLocalMasterTa().map((r) =>
      r.kode_ta === cleanKode
        ? { ...r, is_aktif: true, status: 'aktif' as TahunAjaranStatus }
        : r.is_aktif
        ? { ...r, is_aktif: false, status: 'arsip' as TahunAjaranStatus }
        : r
    );
    writeLocalMasterTa(sortMasterTa(local));
    return { record: activated, error: null };
  } catch (err: unknown) {
    return {
      record: null,
      error: err instanceof Error ? err.message : 'Gagal mengaktifkan Tahun Ajaran.',
    };
  }
}

export async function deleteMasterTahunAjaranRow(
  row: MasterTahunAjaranRecord
): Promise<{ error: string | null }> {
  if (row.is_aktif) {
    return { error: 'Tahun Ajaran yang sedang aktif tidak dapat dihapus.' };
  }
  try {
    const { error } = await supabase.from('master_tahun_ajaran').delete().eq('id', row.id);
    if (error) return { error: error.message || 'Gagal menghapus Tahun Ajaran.' };
    writeLocalMasterTa(readLocalMasterTa().filter((r) => r.id !== row.id));
    return { error: null };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Gagal menghubungi server.' };
  }
}

export function buildTahunAjaranDropdownOptions(
  rows: MasterTahunAjaranRecord[],
  extraTa?: string
): Array<{ value: string; label: string }> {
  const seen = new Set<string>();
  const options: Array<{ value: string; label: string }> = [];

  for (const row of sortMasterTa(rows)) {
    const code = (row.kode_ta || '').trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    options.push({
      value: code,
      label: row.is_aktif ? `${code} (Aktif)` : `${code} (${TAHUN_AJARAN_STATUS_META[row.status]?.label || row.status})`,
    });
  }

  const extra = (extraTa || '').trim();
  if (extra && !seen.has(extra)) {
    options.push({ value: extra, label: extra });
  }

  if (options.length === 0) {
    const fallback = getDynamicTahunAjaranAktif();
    options.push({ value: fallback, label: `${fallback} (Aktif)` });
  }
  return options;
}

export function suggestNextTahunAjaran(rows: MasterTahunAjaranRecord[]): {
  kode_ta: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
} {
  let maxStart = Number(getDynamicTodayIsoWib().slice(0, 4));
  for (const r of rows) {
    const parsed = parseInt((r.kode_ta || '').split('/')[0] || '', 10);
    if (!Number.isNaN(parsed) && parsed >= maxStart) {
      maxStart = parsed + 1;
    }
  }
  return {
    kode_ta: `${maxStart}/${maxStart + 1}`,
    tanggal_mulai: `${maxStart}-07-01`,
    tanggal_selesai: `${maxStart + 1}-06-30`,
  };
}

// ============================================================================
// Helper Tipe SPP / Syahriyah Santri & Deteksi Ketidaksesuaian Kamar
// ============================================================================

export type TipeSppSantri = 'reguler' | 'vip' | 'ndalem' | 'custom';

export const SANTRI_NDALEM_TARIF_DEFAULT = 145000;

export function classifyKamarSppTier(kamar?: string | null): 'reguler' | 'vip' | 'ndalem' {
  const norm = String(kamar || '').trim().toUpperCase();
  if (norm === 'NDALEM' || norm.includes('NDALEM')) return 'ndalem';
  if (norm.includes('VIP') || norm.includes('FACHRIYAH')) return 'vip';
  return 'reguler';
}

export function inferTipeSppFromSantri(
  item: { tipe_spp?: string | null; tarif_syahriyah?: number | null; kamar?: string | null },
  tarif: { reguler: number; vip: number; ndalem?: number }
): TipeSppSantri {
  const explicit = String(item.tipe_spp || '').trim().toLowerCase();
  if (explicit === 'reguler' || explicit === 'vip' || explicit === 'ndalem' || explicit === 'custom') {
    return explicit;
  }
  const ndalemTarif = Number(tarif.ndalem ?? SANTRI_NDALEM_TARIF_DEFAULT);
  const current = Number(item.tarif_syahriyah || 0);
  if (current > 0) {
    if (current === ndalemTarif) return 'ndalem';
    if (current === Number(tarif.vip)) return 'vip';
    if (current === Number(tarif.reguler)) return 'reguler';
    return 'custom';
  }
  return classifyKamarSppTier(item.kamar);
}

export function getSppRoomMismatchWarning(
  kamar: string | null | undefined,
  tipeSpp: TipeSppSantri
): { expectedTier: 'reguler' | 'vip' | 'ndalem'; message: string } | null {
  const roomTier = classifyKamarSppTier(kamar);
  if (tipeSpp === 'custom') {
    if (roomTier === 'ndalem') {
      return {
        expectedTier: 'ndalem',
        message:
          'Kamar NDALEM saat ini memakai Tipe SPP Custom / Keringanan. Pastikan nominal khusus sudah sesuai agar tidak salah tagih.',
      };
    }
    if (roomTier === 'vip') {
      return {
        expectedTier: 'vip',
        message:
          'Kamar VIP saat ini memakai Tipe SPP Custom / Keringanan. Pastikan nominal khusus sudah sesuai agar tidak salah tagih.',
      };
    }
    return null;
  }
  if (roomTier === 'ndalem' && tipeSpp !== 'ndalem') {
    return {
      expectedTier: 'ndalem',
      message: `Khos / Kamar "${kamar}" adalah kamar NDALEM, tetapi Tipe SPP masih "${tipeSpp.toUpperCase()}". Disarankan ubah ke Santri Ndalem agar tidak salah tagih.`,
    };
  }
  if (roomTier === 'vip' && tipeSpp !== 'vip') {
    return {
      expectedTier: 'vip',
      message: `Khos / Kamar "${kamar}" adalah kamar VIP, tetapi Tipe SPP masih "${tipeSpp.toUpperCase()}". Disarankan ubah ke VIP agar tidak salah tagih.`,
    };
  }
  if (roomTier === 'reguler' && (tipeSpp === 'vip' || tipeSpp === 'ndalem')) {
    return {
      expectedTier: 'reguler',
      message: `Khos / Kamar "${kamar}" adalah kamar Reguler, tetapi Tipe SPP masih "${tipeSpp.toUpperCase()}". Disarankan sesuaikan agar tidak salah tagih.`,
    };
  }
  return null;
}

import { supabase } from '@/lib/supabase';
import {
  isMissingColumnError,
  mergeAturanOperasional,
  readExtendedLocal,
  type AturanOperasional,
} from '@/lib/pengaturan';

export interface KamarRenameEntry {
  from: string;
  to: string;
}

export interface CascadeKamarResult {
  updatedTables: string[];
  failedTables: string[];
}

function isSkippableSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (isMissingColumnError(err)) return true;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation') && msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

/**
 * Mengambil pengaturan operasional terbaru langsung dari Supabase (`pengaturan_aplikasi.id = 1`)
 * dengan fallback aman ke cache lokal jika kolom belum tersedia atau jaringan bermasalah.
 */
export async function fetchLiveAturanOperasional(kodeUnit?: string): Promise<AturanOperasional> {
  const localExt = readExtendedLocal();
  try {
    let query = supabase
      .from('pengaturan_aplikasi')
      .select('aturan_operasional');
    if (kodeUnit) {
      query = query.eq('kode_unit', kodeUnit);
    } else {
      query = query.limit(1);
    }
    const { data, error } = await query.maybeSingle();

    if (!error && data && typeof data === 'object' && 'aturan_operasional' in data) {
      const raw = (data as { aturan_operasional?: unknown }).aturan_operasional;
      if (raw && typeof raw === 'object') {
        return mergeAturanOperasional(raw);
      }
    }
  } catch {
    // Fallback ke local cache
  }
  return mergeAturanOperasional(localExt?.aturan_operasional);
}

/**
 * Menyelaraskan perubahan nama kamar (rename) ke seluruh tabel operasional yang menyimpan
 * teks nama kamar tanpa mengubah skema database Supabase.
 */
export async function cascadeRenameKamarInDatabase(
  renames: KamarRenameEntry[],
  kodeUnit?: string
): Promise<CascadeKamarResult> {
  const validRenames = renames
    .map((r) => ({ from: r.from.trim(), to: r.to.trim() }))
    .filter((r) => r.from && r.to && r.from !== r.to);

  if (validRenames.length === 0) {
    return { updatedTables: [], failedTables: [] };
  }

  const updatedTables = new Set<string>();
  const failedTables = new Set<string>();

  const directColumnTargets: Array<{ table: string; column: string; unitCol: 'kode_unit' | 'kode_unit_asrama' }> = [
    { table: 'santri', column: 'kamar', unitCol: 'kode_unit_asrama' },
    { table: 'kebersihan_jadwal', column: 'kamar', unitCol: 'kode_unit' },
    { table: 'laundry_catatan', column: 'kamar', unitCol: 'kode_unit' },
    { table: 'sarpras_inventaris', column: 'lokasi', unitCol: 'kode_unit' },
    { table: 'sarpras_laporan', column: 'lokasi', unitCol: 'kode_unit' },
    { table: 'izin_pulang', column: 'kamar', unitCol: 'kode_unit' },
    { table: 'keamanan_pelanggaran', column: 'kamar', unitCol: 'kode_unit' },
    { table: 'santri_sakit', column: 'kamar', unitCol: 'kode_unit' },
    { table: 'psb_pendaftaran', column: 'kamar_rencana', unitCol: 'kode_unit' },
  ];

  for (const target of directColumnTargets) {
    for (const rename of validRenames) {
      try {
        let query = supabase
          .from(target.table)
          .update({ [target.column]: rename.to })
          .eq(target.column, rename.from);
        if (kodeUnit) {
          query = query.eq(target.unitCol, kodeUnit);
        }
        const { error } = await query;

        if (error) {
          if (!isSkippableSchemaError(error)) {
            failedTables.add(target.table);
          }
          break;
        }
        updatedTables.add(target.table);
      } catch {
        failedTables.add(target.table);
        break;
      }
    }
  }

  // Sinkronisasi jadwal laundry (kamar_list bertipe JSONB array)
  try {
    const { data: jadwalRows, error: jErr } = await supabase
      .from('laundry_jadwal_kamar')
      .select('id, kamar_list');

    if (!jErr && Array.isArray(jadwalRows)) {
      const renameMap = new Map(validRenames.map((r) => [r.from.toLowerCase(), r.to]));
      for (const row of jadwalRows as Array<{ id: string; kamar_list?: unknown }>) {
        if (!Array.isArray(row.kamar_list)) continue;
        let changed = false;
        const nextList = row.kamar_list.map((entry) => {
          const str = String(entry || '');
          const replacement = renameMap.get(str.trim().toLowerCase());
          if (replacement && replacement !== str) {
            changed = true;
            return replacement;
          }
          return entry;
        });
        if (changed) {
          const { error: updErr } = await supabase
            .from('laundry_jadwal_kamar')
            .update({ kamar_list: nextList })
            .eq('id', row.id);
          if (!updErr) {
            updatedTables.add('laundry_jadwal_kamar');
          } else if (!isSkippableSchemaError(updErr)) {
            failedTables.add('laundry_jadwal_kamar');
          }
        }
      }
    }
  } catch {
    // Abaikan jika tabel tidak tersedia
  }

  // Sinkronisasi nama jabatan Musyrif Kamar di pengurus_jabatan
  for (const rename of validRenames) {
    try {
      const oldJabatan = `Musyrif Kamar ${rename.from}`;
      const newJabatan = `Musyrif Kamar ${rename.to}`;
      const { error } = await supabase
        .from('pengurus_jabatan')
        .update({ nama_jabatan: newJabatan })
        .eq('nama_jabatan', oldJabatan);
      if (!error) {
        updatedTables.add('pengurus_jabatan');
      } else if (!isSkippableSchemaError(error)) {
        failedTables.add('pengurus_jabatan');
      }
    } catch {
      failedTables.add('pengurus_jabatan');
    }
  }

  return {
    updatedTables: Array.from(updatedTables),
    failedTables: Array.from(failedTables),
  };
}

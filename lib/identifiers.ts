import { supabase } from '@/lib/supabase';
import { getUnitShortCode, normalizeUnitKode } from '@/lib/unit';
import type { PsbPendaftaranRecord } from '@/lib/psb';

/**
 * Validasi NIK opsional (harus tepat 16 digit jika diisi).
 */
export function normalizeOptionalNik(raw: string | null | undefined): {
  nik: string | null;
  error?: string;
} {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return { nik: null };
  if (digits.length !== 16) {
    return {
      nik: null,
      error: 'NIK harus terdiri dari tepat 16 digit angka.',
    };
  }
  return { nik: digits };
}

/**
 * Mengambil 2 digit tahun masuk (YY) dari string tanggal ISO (YYYY-MM-DD).
 */
export function extractTwoDigitYear(isoDate?: string | null): string {
  const m = String(isoDate || '').match(/^(\d{4})-/);
  if (m) return m[1].slice(-2);
  return String(new Date().getFullYear()).slice(-2);
}

/**
 * Meminta NIS global urut anti-bentrok langsung dari fungsi atomic PostgreSQL/Supabase:
 * `public.generate_next_nis(p_tahun_2digit)` -> YY0001, YY0002, dst.
 * Tidak pernah menggunakan hitungan `data.length + 1` di sisi frontend.
 */
export async function requestNextGlobalNis(tglMasukIso?: string | null): Promise<{
  nis: string | null;
  error?: string;
}> {
  const tahun2Digit = extractTwoDigitYear(tglMasukIso);
  try {
    const { data, error } = await supabase.rpc('generate_next_nis', {
      p_tahun_2digit: tahun2Digit,
    });
    if (error) {
      return {
        nis: null,
        error: `Gagal menerbitkan NIS global dari database: ${error.message}`,
      };
    }
    const nis = typeof data === 'string' ? data.trim() : String(data || '').trim();
    if (!/^\d{6}$/.test(nis)) {
      return {
        nis: null,
        error: 'Format NIS global dari database tidak valid. Pastikan migrasi SQL sudah dijalankan.',
      };
    }
    return { nis };
  } catch (err) {
    return {
      nis: null,
      error: err instanceof Error ? err.message : 'Gagal menghubungi fungsi NIS global.',
    };
  }
}

/**
 * Meminta Nomor Registrasi PSB atomic per unit dari PostgreSQL/Supabase:
 * `PSB-IP-27-001`, `PSB-AB-27-001`, `PSB-AZ-27-001`, dst.
 */
export async function requestNextNoRegistrasi(
  kodeUnit: string,
  tahunPsb: number
): Promise<{
  noRegistrasi: string | null;
  error?: string;
}> {
  const unit = normalizeUnitKode(kodeUnit);
  if (!unit) {
    return { noRegistrasi: null, error: 'Kode unit asrama tidak valid.' };
  }
  const tahun2Digit = String(tahunPsb || new Date().getFullYear()).slice(-2);
  try {
    const { data, error } = await supabase.rpc('generate_next_no_registrasi', {
      p_kode_unit: unit,
      p_tahun_2digit: tahun2Digit,
    });
    if (error) {
      return {
        noRegistrasi: null,
        error: `Gagal menerbitkan nomor registrasi PSB: ${error.message}`,
      };
    }
    const code = typeof data === 'string' ? data.trim() : String(data || '').trim();
    const expectedPrefix = `PSB-${getUnitShortCode(unit)}-${tahun2Digit}-`;
    if (!code || !code.startsWith(expectedPrefix)) {
      return {
        noRegistrasi: null,
        error: `Nomor registrasi tidak valid (diharapkan awalan ${expectedPrefix}).`,
      };
    }
    return { noRegistrasi: code };
  } catch (err) {
    return {
      noRegistrasi: null,
      error: err instanceof Error ? err.message : 'Gagal menghubungi counter registrasi PSB.',
    };
  }
}

/**
 * Submit pendaftaran PSB publik per unit secara atomic di PostgreSQL:
 * 1. Generate no_registrasi anti-bentrok per unit
 * 2. Insert ke psb_pendaftaran (+ pendaftar_online) terkunci kode_unit
 * 3. Kurangi sisa_kuota_promo unit tersebut sebesar 1 (minimal 0)
 */
export async function submitPsbPublicViaRpc(
  payload: Record<string, unknown>
): Promise<{
  record: (PsbPendaftaranRecord & { kode_unit?: string; nik?: string | null; sisa_kuota_promo_terbaru?: number }) | null;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('submit_psb_pendaftaran_publik', {
      p_payload: payload,
    });
    if (error) {
      return {
        record: null,
        error: error.message || 'Gagal menyimpan pendaftaran PSB ke server.',
      };
    }
    if (!data || typeof data !== 'object') {
      return {
        record: null,
        error: 'Respons server pendaftaran PSB tidak valid.',
      };
    }
    return {
      record: data as PsbPendaftaranRecord & {
        kode_unit?: string;
        nik?: string | null;
        sisa_kuota_promo_terbaru?: number;
      },
    };
  } catch (err) {
    return {
      record: null,
      error: err instanceof Error ? err.message : 'Gagal mengirim pendaftaran PSB.',
    };
  }
}

'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  normalizeUsername,
  supabase,
  usernameToAuthEmail,
} from '@/lib/supabase';
import { getDynamicTahunAjaranAktif, isMissingColumnError, notifyPengaturanUpdated } from '@/lib/pengaturan';
import {
  dispatchActiveUnitChanged,
  dispatchUnitConfigUpdated,
  normalizeUnitKode,
  readSuperAdminUnitOverride,
  writeSuperAdminUnitOverride,
} from '@/lib/unit';
import { Eye, Lock } from 'lucide-react';

export type AppModuleKey =
  | 'beranda'
  | 'pendaftaran'
  | 'santri'
  | 'pengurus'
  | 'keuangan'
  | 'bisyaroh'
  | 'koperasi'
  | 'kebersihan'
  | 'absen-jamaah'
  | 'perizinan'
  | 'keamanan'
  | 'kesehatan'
  | 'dapur'
  | 'sarpras'
  | 'kegiatan'
  | 'kalender'
  | 'laundry'
  | 'laporan'
  | 'pengaturan'
  | 'pwa-tools';

export interface ModulePermissionGroup {
  key: string;
  label: string;
  modules: AppModuleKey[];
}

export const MODULE_PERMISSION_GROUPS: ModulePermissionGroup[] = [
  { key: 'santri', label: 'Data Santri & EMIS', modules: ['santri'] },
  { key: 'pengurus', label: 'Data Pengurus', modules: ['pengurus'] },
  { key: 'keuangan', label: 'Keuangan & Syahriyah', modules: ['keuangan'] },
  { key: 'bisyaroh', label: 'Akses Lihat & Kelola Bisyaroh', modules: ['bisyaroh'] },
  { key: 'pendaftaran', label: 'Pendaftaran Santri Baru (PSB)', modules: ['pendaftaran'] },
  { key: 'absen-jamaah', label: 'Absen Sholat Jamaah', modules: ['absen-jamaah'] },
  { key: 'perizinan', label: 'Perizinan Pulang', modules: ['perizinan'] },
  { key: 'keamanan', label: 'Keamanan & Poin Pelanggaran', modules: ['keamanan'] },
  { key: 'kesehatan', label: 'Poskestren & Kesehatan', modules: ['kesehatan'] },
  { key: 'kebersihan', label: 'Kebersihan & Piket', modules: ['kebersihan'] },
  { key: 'dapur', label: 'Dapur & Konsumsi', modules: ['dapur'] },
  { key: 'sarpras', label: 'Sarpras & Inventaris', modules: ['sarpras'] },
  { key: 'koperasi_laundry', label: 'Koperasi & Laundry', modules: ['koperasi', 'laundry'] },
  { key: 'kegiatan_kalender', label: 'Kegiatan & Kalender', modules: ['kegiatan', 'kalender'] },
  { key: 'laporan', label: 'Pusat Laporan', modules: ['laporan'] },
];

export interface PengurusJabatanAuth {
  id?: string;
  divisi: string;
  nama_jabatan: string;
  is_utama?: boolean;
  urutan_struktur?: number;
}

export interface PengurusAuthProfile {
  id: string;
  nama_lengkap: string;
  username: string;
  role: string;
  allowed_modules: string[] | null;
  auth_user_id: string | null;
  status: 'aktif' | 'nonaktif' | 'boyong';
  no_wa?: string | null;
  foto_url?: string | null;
  masa_khidmat?: string;
  must_change_password: boolean;
  unit_kode?: string | null;
  jabatan_list: PengurusJabatanAuth[];
}

export interface AuthContextValue {
  loading: boolean;
  isAuthenticated: boolean;
  userEmail: string | null;
  pengurus: PengurusAuthProfile | null;
  jabatanLabels: string[];
  editableModules: Set<AppModuleKey>;
  isSuperAdmin: boolean;
  isPimpinanInti: boolean;
  isBendahara: boolean;
  isSekretaris: boolean;
  isOperatorEmis: boolean;
  canViewBisyaroh: boolean;
  canViewSensitiveSantri: boolean;
  canManageAccounts: boolean;
  canManageSettings: boolean;
  mustChangePassword: boolean;
  activeUnit: string;
  lockedUnit: string | null;
  canSwitchUnit: boolean;
  switchUnit: (kodeUnit: string) => void;
  authNotice: string | null;
  clearAuthNotice: () => void;
  canEditModule: (mod: AppModuleKey) => boolean;
  refreshAuth: () => Promise<void>;
  signInWithUsername: (
    username: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; mustChangePassword?: boolean }>;
  signOut: () => Promise<void>;
  changeOwnPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
}

const ALL_MODULES: AppModuleKey[] = [
  'beranda',
  'pendaftaran',
  'santri',
  'pengurus',
  'keuangan',
  'bisyaroh',
  'koperasi',
  'kebersihan',
  'absen-jamaah',
  'perizinan',
  'keamanan',
  'kesehatan',
  'dapur',
  'sarpras',
  'kegiatan',
  'kalender',
  'laundry',
  'laporan',
  'pengaturan',
  'pwa-tools',
];

const ALL_MODULE_SET = new Set<string>(ALL_MODULES);
const PUBLIC_PATHS = ['/login', '/daftar', '/cek-daftar'];
const AUTH_SESSION_CACHE_KEY = 'eannursatu_auth_profile_cache_v2';

export function isPublicAppPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function maskIdentityNumber(val?: string | null): string {
  const clean = (val || '').trim();
  if (!clean) return '-';
  if (clean.length <= 6) return '•'.repeat(clean.length);
  const middleLen = Math.max(4, clean.length - 8);
  return `${clean.slice(0, 4)}${'•'.repeat(middleLen)}${clean.slice(-4)}`;
}

export function isSuperAdminAccount(input: {
  role?: string | null;
  username?: string | null;
  email?: string | null;
}): boolean {
  const roleStr = String(input.role || '').trim().toLowerCase();
  const uname = normalizeUsername(String(input.username || ''));
  const emailUname = String(input.email || '').includes('@')
    ? normalizeUsername(String(input.email || '').split('@')[0])
    : '';
  return roleStr === 'super_admin' || uname === 'admin.utama' || emailUname === 'admin.utama';
}

export function normalizeAllowedModulesList(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  let arr: unknown[] = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
      else return null;
    } catch {
      return null;
    }
  } else {
    return null;
  }

  const normalized = new Set<string>();
  for (const item of arr) {
    const val = String(item || '').trim().toLowerCase();
    if (!val) continue;
    const group = MODULE_PERMISSION_GROUPS.find((g) => g.key === val);
    if (group) {
      group.modules.forEach((m) => normalized.add(m));
    } else if (ALL_MODULE_SET.has(val)) {
      normalized.add(val);
    } else {
      const tok = normalizeToken(val);
      const mapped = PORTAL_MODULE_TOKEN_MAP[tok];
      if (mapped) {
        normalized.add(mapped);
      }
    }
  }
  return Array.from(normalized);
}

export function derivePermissionsFromJabatan(
  jabatanList: PengurusJabatanAuth[],
  options?: {
    role?: string | null;
    username?: string | null;
    email?: string | null;
    allowedModules?: string[] | null;
  }
) {
  const superAdmin = isSuperAdminAccount({
    role: options?.role,
    username: options?.username,
    email: options?.email,
  });

  if (superAdmin) {
    return {
      editable: new Set<AppModuleKey>(ALL_MODULES),
      isSuperAdmin: true,
      isPimpinanInti: true,
      isBendahara: true,
      isSekretaris: true,
      isOperatorEmis: true,
      canViewBisyaroh: true,
      canViewSensitiveSantri: true,
      canManageAccounts: true,
      canManageSettings: true,
    };
  }

  const editable = new Set<AppModuleKey>(['beranda']);
  let isPimpinanInti = false;
  let isBendahara = false;
  let isSekretaris = false;
  let isOperatorEmis = false;

  for (const j of jabatanList) {
    const div = (j.divisi || '').toLowerCase();
    const role = (j.nama_jabatan || '').toLowerCase();
    const combined = `${div} ${role}`;

    if (
      combined.includes('pengasuh') ||
      combined.includes('dzurriyah') ||
      combined.includes('direktur pendidikan') ||
      combined.includes('kepala pondok')
    ) {
      isPimpinanInti = true;
      ALL_MODULES.filter((m) => m !== 'pengaturan' && m !== 'pwa-tools').forEach((m) =>
        editable.add(m)
      );
    }

    if (combined.includes('sekretaris')) {
      isSekretaris = true;
      [
        'pendaftaran',
        'santri',
        'pengurus',
        'perizinan',
        'kegiatan',
        'kalender',
        'absen-jamaah',
        'laporan',
      ].forEach((m) => editable.add(m as AppModuleKey));
    }

    if (combined.includes('bendahara')) {
      isBendahara = true;
      ['keuangan', 'bisyaroh', 'koperasi', 'dapur', 'laporan'].forEach((m) =>
        editable.add(m as AppModuleKey)
      );
    }

    if (combined.includes('operator emis') || combined.includes('emis')) {
      isOperatorEmis = true;
      editable.add('santri');
      editable.add('pendaftaran');
    }

    if (combined.includes('kegiatan')) {
      editable.add('kegiatan');
      editable.add('kalender');
      editable.add('absen-jamaah');
    }

    if (combined.includes('keamanan')) {
      editable.add('keamanan');
      editable.add('perizinan');
      editable.add('absen-jamaah');
    }

    if (combined.includes('kesehatan')) {
      editable.add('kesehatan');
    }

    if (combined.includes('kebersihan')) {
      editable.add('kebersihan');
    }

    if (combined.includes('sarpras')) {
      editable.add('sarpras');
    }

    if (combined.includes('dapur')) {
      editable.add('dapur');
    }

    if (combined.includes('koprasi') || combined.includes('koperasi')) {
      editable.add('koperasi');
    }

    if (combined.includes('laundry')) {
      editable.add('laundry');
    }

    if (combined.includes('guru bantu')) {
      editable.add('kegiatan');
      editable.add('absen-jamaah');
      editable.add('kalender');
    }

    if (combined.includes('musyrif')) {
      editable.add('absen-jamaah');
      editable.add('perizinan');
      editable.add('kebersihan');
    }
  }

  // Jika daftar hak akses modul diberikan secara eksplisit (array non-null, mis. dari portal_akses),
  // gunakan daftar centangan tersebut sebagai sumber otoritas modul tanpa jatuh ke jabatan lama.
  if (Array.isArray(options?.allowedModules)) {
    const customEditable = new Set<AppModuleKey>(['beranda']);
    for (const rawMod of options.allowedModules) {
      const mod = String(rawMod || '').trim().toLowerCase();
      if (mod === '*' || mod === 'all' || mod === 'semua') {
        ALL_MODULES.filter((m) => m !== 'pwa-tools').forEach((m) => customEditable.add(m));
        continue;
      }
      const mapped = ALL_MODULE_SET.has(mod)
        ? (mod as AppModuleKey)
        : PORTAL_MODULE_TOKEN_MAP[normalizeToken(mod)];
      if (mapped && mapped !== 'pwa-tools') {
        customEditable.add(mapped);
      }
    }
    const canViewBisyaroh = customEditable.has('bisyaroh');
    const canManageSettings = customEditable.has('pengaturan');
    const canViewSensitiveSantri =
      isPimpinanInti || isSekretaris || isOperatorEmis || customEditable.has('santri');
    const canManageAccounts = isPimpinanInti || isSekretaris || customEditable.has('pengurus');

    return {
      editable: customEditable,
      isSuperAdmin: false,
      isPimpinanInti,
      isBendahara,
      isSekretaris,
      isOperatorEmis,
      canViewBisyaroh,
      canViewSensitiveSantri,
      canManageAccounts,
      canManageSettings,
    };
  }

  const canViewBisyaroh = isPimpinanInti || isBendahara;
  const canViewSensitiveSantri = isPimpinanInti || isSekretaris || isOperatorEmis;
  const canManageAccounts = isPimpinanInti || isSekretaris;

  return {
    editable,
    isSuperAdmin: false,
    isPimpinanInti,
    isBendahara,
    isSekretaris,
    isOperatorEmis,
    canViewBisyaroh,
    canViewSensitiveSantri,
    canManageAccounts,
    canManageSettings: false,
  };
}

function readAuthCache(): { userEmail: string; pengurus: PengurusAuthProfile } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(AUTH_SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userEmail?: string; pengurus?: PengurusAuthProfile };
    if (parsed?.pengurus?.id && parsed?.userEmail) {
      return { userEmail: parsed.userEmail, pengurus: parsed.pengurus };
    }
    return null;
  } catch {
    return null;
  }
}

function writeAuthCache(data: { userEmail: string; pengurus: PengurusAuthProfile } | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!data) {
      window.sessionStorage.removeItem(AUTH_SESSION_CACHE_KEY);
    } else {
      window.sessionStorage.setItem(AUTH_SESSION_CACHE_KEY, JSON.stringify(data));
    }
  } catch {
    // ignore storage errors
  }
}

const PORTAL_APP_EXACT_TOKENS = new Set([
  'siap',
  'siap_kesantrian',
  'siap_pondok',
  'kesantrian',
  'e_annursatu',
  'eannursatu',
  'all',
  '*',
]);

const PORTAL_MODULE_TOKEN_MAP: Record<string, AppModuleKey> = {
  santri: 'santri',
  data_santri: 'santri',
  emis: 'santri',
  pengurus: 'pengurus',
  data_pengurus: 'pengurus',
  keuangan: 'keuangan',
  syahriyah: 'keuangan',
  kas: 'keuangan',
  bisyaroh: 'bisyaroh',
  psb: 'pendaftaran',
  pendaftaran: 'pendaftaran',
  pendaftaran_psb: 'pendaftaran',
  absen_jamaah: 'absen-jamaah',
  absen_sholat_jamaah: 'absen-jamaah',
  jamaah: 'absen-jamaah',
  sholat_jamaah: 'absen-jamaah',
  perizinan: 'perizinan',
  izin: 'perizinan',
  izin_pulang: 'perizinan',
  keamanan: 'keamanan',
  pelanggaran: 'keamanan',
  poin: 'keamanan',
  kesehatan: 'kesehatan',
  poskestren: 'kesehatan',
  kebersihan: 'kebersihan',
  piket: 'kebersihan',
  dapur: 'dapur',
  masak: 'dapur',
  konsumsi: 'dapur',
  sarpras: 'sarpras',
  inventaris: 'sarpras',
  koperasi: 'koperasi',
  koprasi: 'koperasi',
  laundry: 'laundry',
  sie_laundry: 'laundry',
  kegiatan: 'kegiatan',
  kalender: 'kalender',
  laporan: 'laporan',
  pusat_laporan: 'laporan',
  pengaturan: 'pengaturan',
  setting: 'pengaturan',
  settings: 'pengaturan',
  konfigurasi: 'pengaturan',
  config: 'pengaturan',
};

const PORTAL_ACCESS_FIELDS = [
  'aplikasi',
  'akses_aplikasi',
  'apps',
  'allowed_apps',
  'app_access',
  'kode_aplikasi',
  'akses',
  'akses_siap',
  'siap',
  'siap_kesantrian',
  'kesantrian',
  'kesantrian_modul',
  'kesantrian_akses',
  'akses_kesantrian',
  'modul_kesantrian',
  'fitur_kesantrian',
  'modul_siap',
  'sub_modul',
  'submodul',
  'sub_modules',
  'submodules',
  'akses_submodul',
  'modul',
  'modul_akses',
  'akses_modul',
  'akses_menu',
  'menu_akses',
  'fitur',
  'akses_fitur',
  'allowed_modules',
  'hak_akses',
  'permissions',
  'unit_akses',
];

const UNRELATED_APP_KEYS = new Set([
  'akademik',
  'madrasah',
  'tpq',
  'tahfidz',
  'paud',
  'tk',
  'ra',
  'mi',
  'mts',
  'ma',
  'smk',
  'sma',
  'yayasan',
]);

function isWildcardToken(raw: string): boolean {
  const clean = raw.trim().toLowerCase();
  return clean === '*' || clean === 'all' || clean === 'semua';
}

function normalizeToken(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s:/-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizePortalRole(raw: unknown): string {
  return normalizeToken(raw);
}

function isPortalRowActive(row: Record<string, unknown>): boolean {
  const val = row.aktif;
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return clean === 'true' || clean === '1' || clean === 'aktif' || clean === 'ya';
  }
  return false;
}

function readPortalUnitKode(row: Record<string, unknown>): string | null {
  const raw = row.unit_kode ?? row.kode_unit ?? row.unit ?? row.nama_unit;
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  return str || null;
}

function readPortalAplikasiRaw(row: Record<string, unknown>): unknown {
  return (
    row.aplikasi ??
    row.akses_aplikasi ??
    row.apps ??
    row.allowed_apps ??
    row.app_access ??
    row.kode_aplikasi ??
    row.akses_siap ??
    row.siap ??
    row.siap_kesantrian ??
    row.kesantrian
  );
}

function isSiapAppToken(token: string): boolean {
  if (!token) return false;
  if (PORTAL_APP_EXACT_TOKENS.has(token)) return true;
  return token.includes('siap') || token.includes('kesantrian');
}

function isTruthyAccessValue(val: unknown): boolean {
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return clean === 'true' || clean === '1' || clean === 'aktif' || clean === 'ya' || clean === 'yes' || clean === 'all' || clean === '*';
  }
  return false;
}

function collectPortalAccess(
  val: unknown,
  found: { hasAppAccess: boolean; hasWildcard: boolean; modules: Set<AppModuleKey> },
  contextIsSiap: boolean,
  depth = 0
): void {
  if (val === null || val === undefined || depth > 5) return;

  if (typeof val === 'boolean' || typeof val === 'number') {
    if (isTruthyAccessValue(val) && contextIsSiap) {
      found.hasAppAccess = true;
    }
    return;
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        collectPortalAccess(parsed, found, contextIsSiap, depth + 1);
        return;
      } catch {
        // treat as regular string below
      }
    }

    if (trimmed.includes(',') || trimmed.includes(';')) {
      for (const part of trimmed.split(/[,;]+/)) {
        collectPortalAccess(part, found, contextIsSiap, depth + 1);
      }
      return;
    }

    if (isWildcardToken(trimmed)) {
      found.hasAppAccess = true;
      found.hasWildcard = true;
      return;
    }

    if (isTruthyAccessValue(trimmed) && contextIsSiap) {
      found.hasAppAccess = true;
      return;
    }

    const tok = normalizeToken(trimmed);
    if (!tok) return;

    if (isSiapAppToken(tok)) {
      found.hasAppAccess = true;
    }

    const directMod = PORTAL_MODULE_TOKEN_MAP[tok];
    if (directMod) {
      found.hasAppAccess = true;
      found.modules.add(directMod);
      return;
    }

    // Handle composite strings like "siap_dapur" or "kesantrian_absen_jamaah"
    for (const [alias, modKey] of Object.entries(PORTAL_MODULE_TOKEN_MAP)) {
      if (tok === alias || tok.endsWith(`_${alias}`) || tok.includes(`_${alias}_`)) {
        found.hasAppAccess = true;
        found.modules.add(modKey);
      }
    }
    return;
  }

  if (Array.isArray(val)) {
    for (const item of val) {
      collectPortalAccess(item, found, contextIsSiap, depth + 1);
    }
    return;
  }

  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    // If an object explicitly declares aktif: false / enabled: false, skip granting via this object
    if (obj.aktif === false || obj.enabled === false) return;

    for (const [k, v] of Object.entries(obj)) {
      if (v === false || v === 0 || v === null || v === undefined) continue;
      if (typeof v === 'string' && ['false', '0', 'nonaktif', 'tidak', 'no'].includes(v.trim().toLowerCase())) {
        continue;
      }

      const keyTok = normalizeToken(k);
      // Do not bleed unrelated app sections (e.g. akademik/madrasah) into SIAP Kesantrian modules
      if (!contextIsSiap && UNRELATED_APP_KEYS.has(keyTok)) {
        continue;
      }

      const nextContextIsSiap = contextIsSiap || isSiapAppToken(keyTok);
      const mappedKeyMod = PORTAL_MODULE_TOKEN_MAP[keyTok];

      const hasNonEmptyObj =
        typeof v === 'object' &&
        v !== null &&
        !Array.isArray(v) &&
        (v as Record<string, unknown>).aktif !== false &&
        (v as Record<string, unknown>).enabled !== false &&
        Object.keys(v as Record<string, unknown>).length > 0;
      const hasNonEmptyArr = Array.isArray(v) && v.length > 0;

      if (isWildcardToken(k) && (isTruthyAccessValue(v) || hasNonEmptyArr || hasNonEmptyObj)) {
        found.hasAppAccess = true;
        found.hasWildcard = true;
      }

      if (mappedKeyMod) {
        if (isTruthyAccessValue(v) || hasNonEmptyArr || hasNonEmptyObj) {
          found.hasAppAccess = true;
          found.modules.add(mappedKeyMod);
        }
      }

      if (isSiapAppToken(keyTok)) {
        if (isTruthyAccessValue(v) || hasNonEmptyArr || hasNonEmptyObj) {
          found.hasAppAccess = true;
        }
      }

      collectPortalAccess(v, found, nextContextIsSiap, depth + 1);
    }
  }
}

interface EvaluatedPortalRow {
  row: Record<string, unknown>;
  aktif: boolean;
  role: string;
  unitKode: string | null;
  allowed: boolean;
  hasWildcard: boolean;
  modules: AppModuleKey[];
}

function evaluatePortalRow(row: Record<string, unknown>): EvaluatedPortalRow {
  const aktif = isPortalRowActive(row);
  const role = normalizePortalRole(row.role);
  const unitKode = readPortalUnitKode(row);

  if (!aktif) {
    return { row, aktif, role, unitKode, allowed: false, hasWildcard: false, modules: [] };
  }

  if (role === 'super_admin') {
    return { row, aktif, role, unitKode, allowed: true, hasWildcard: true, modules: [] };
  }

  const found = { hasAppAccess: false, hasWildcard: false, modules: new Set<AppModuleKey>() };
  for (const field of PORTAL_ACCESS_FIELDS) {
    if (!(field in row)) continue;
    const keyTok = normalizeToken(field);
    collectPortalAccess(row[field], found, isSiapAppToken(keyTok), 0);
  }

  // Also check any unexpected columns containing "siap", "kesantrian", or "submodul"/"sub_modul"
  for (const [k, v] of Object.entries(row)) {
    if (PORTAL_ACCESS_FIELDS.includes(k)) continue;
    const keyTok = normalizeToken(k);
    if (
      keyTok.includes('siap') ||
      keyTok.includes('kesantrian') ||
      keyTok.includes('submodul') ||
      keyTok.includes('sub_modul')
    ) {
      collectPortalAccess(v, found, true, 0);
    }
  }

  return {
    row,
    aktif,
    role,
    unitKode,
    allowed: found.hasAppAccess,
    hasWildcard: found.hasWildcard,
    modules: Array.from(found.modules),
  };
}

function formatPortalValue(val: unknown): string {
  if (val === undefined || val === null || val === '') return '(kosong)';
  if (typeof val === 'string') return val;
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function formatPortalDebugInfo(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) {
    return 'Data portal_akses: tidak ditemukan baris untuk email ini.';
  }
  return rows
    .map((r, i) => {
      const prefix = rows.length > 1 ? `[#${i + 1}] ` : '';
      const aktifVal = formatPortalValue(r.aktif);
      const roleVal = formatPortalValue(r.role);
      const unitVal = formatPortalValue(readPortalUnitKode(r));
      const appVal = formatPortalValue(readPortalAplikasiRaw(r));
      return `${prefix}aktif=${aktifVal}, role=${roleVal}, unit_kode=${unitVal}, aplikasi=${appVal}`;
    })
    .join(' | ');
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [pengurus, setPengurus] = useState<PengurusAuthProfile | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [superAdminUnitOverride, setSuperAdminUnitOverride] = useState<string | null>(null);

  const pengurusRef = useRef<PengurusAuthProfile | null>(null);
  const lastSilentRefreshRef = useRef<number>(0);
  const loadingInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    pengurusRef.current = pengurus;
  }, [pengurus]);

  const loadCurrentProfile = useCallback(async (opts?: { silent?: boolean }) => {
    if (loadingInFlightRef.current) return;
    loadingInFlightRef.current = true;

    const isSilent = Boolean(opts?.silent) && Boolean(pengurusRef.current);
    if (!isSilent) {
      setLoading(true);
    }

    try {
      const { data: sessionRes, error: sessionErr } = await supabase.auth.getSession();
      const rawSessionUser = sessionRes?.session?.user ?? null;

      if (sessionErr) {
        if (isSilent && pengurusRef.current) return;
        setUserEmail(null);
        setPengurus(null);
        writeAuthCache(null);
        setAuthNotice(`Gagal membaca sesi SSO Supabase: ${sessionErr.message}`);
        return;
      }

      if (!rawSessionUser) {
        setUserEmail(null);
        setPengurus(null);
        writeAuthCache(null);
        return;
      }

      const { data: userRes, error: userErr } = await supabase.auth.getUser();
      const sessionUser = userRes?.user ?? rawSessionUser;

      if (userErr && !userRes?.user) {
        if (isSilent && pengurusRef.current) return;
        // Surface the actual error without calling signOut() or showing "invalid credential"
        setUserEmail(null);
        setPengurus(null);
        writeAuthCache(null);
        setAuthNotice(
          `Sesi SSO ditemukan, namun verifikasi akun gagal: ${userErr.message}. Silakan coba kembali atau masuk ulang lewat Portal.`
        );
        return;
      }

      const email = String(sessionUser.email || '').trim().toLowerCase();
      const unameFromEmail = email.includes('@') ? email.split('@')[0].toLowerCase() : '';
      const isLegacyLocalEmail = email.endsWith('@pengurus.annur1.local');

      let portalEval: EvaluatedPortalRow | null = null;
      let portalRole: string | null = null;
      let portalHasWildcard = false;
      let portalMergedModules: AppModuleKey[] = [];
      let portalUnitKode: string | null = null;

      if (!isLegacyLocalEmail) {
        if (!email) {
          setUserEmail(null);
          setPengurus(null);
          writeAuthCache(null);
          setAuthNotice('Email akun Portal tidak ditemukan pada sesi aktif. Silakan masuk ulang melalui Portal.');
          return;
        }

        const escapedEmail = email.replace(/[\\%_]/g, '\\$&');
        const { data: portalData, error: portalError } = await supabase
          .from('portal_akses')
          .select('*')
          .ilike('email', escapedEmail);

        if (portalError) {
          if (isSilent && pengurusRef.current) return;
          setUserEmail(null);
          setPengurus(null);
          writeAuthCache(null);
          setAuthNotice(
            `Gagal membaca tabel portal_akses untuk ${email}: ${portalError.message}`
          );
          return;
        }

        const allRows = Array.isArray(portalData)
          ? (portalData as Record<string, unknown>[])
          : portalData
            ? [portalData as Record<string, unknown>]
            : [];

        const exactRows = allRows.filter(
          (r) => String(r.email || '').trim().toLowerCase() === email
        );

        const evaluatedRows = exactRows.map(evaluatePortalRow);
        const allowedRows = evaluatedRows.filter((ev) => ev.allowed);

        if (allowedRows.length === 0) {
          setUserEmail(null);
          setPengurus(null);
          writeAuthCache(null);
          const reason =
            exactRows.length === 0
              ? `Akun ${email} tidak ditemukan pada tabel portal_akses.`
              : exactRows.every((r) => !isPortalRowActive(r))
                ? `Akun ${email} ditemukan di portal_akses, tetapi status aktif bukan true.`
                : `Akun ${email} belum memiliki akses aplikasi SIAP Kesantrian pada portal_akses.`;
          setAuthNotice(
            `${reason}\nTerbaca: ${formatPortalDebugInfo(exactRows)}`
          );
          return;
        }

        // Prefer super_admin > admin_unit > pengurus if multiple rows exist for the same email
        const rolePriority = (r: string) => {
          if (r === 'super_admin') return 3;
          if (r === 'admin_unit') return 2;
          return 1;
        };
        allowedRows.sort((a, b) => rolePriority(b.role) - rolePriority(a.role));

        portalEval = allowedRows[0];
        portalRole = portalEval.role || 'pengurus';
        portalUnitKode = portalEval.unitKode;
        portalHasWildcard = allowedRows.some((ev) => ev.hasWildcard);

        const modSet = new Set<AppModuleKey>();
        for (const ev of allowedRows) {
          for (const m of ev.modules) {
            modSet.add(m);
          }
        }
        portalMergedModules = Array.from(modSet);
      }

      let profileRow: { kode_unit?: string | null; role?: string | null } | null = null;
      try {
        const profRes = await supabase
          .from('profiles')
          .select('kode_unit, role')
          .eq('id', sessionUser.id)
          .maybeSingle();
        if (profRes.error && isMissingColumnError(profRes.error)) {
          const profFallback = await supabase
            .from('profiles')
            .select('role')
            .eq('id', sessionUser.id)
            .maybeSingle();
          profileRow = (profFallback.data as { role?: string | null } | null) ?? null;
        } else if (!profRes.error && profRes.data) {
          profileRow = profRes.data as { kode_unit?: string | null; role?: string | null };
        }
      } catch {
        // Optional profiles lookup; fallback handled strictly below without defaulting to induk_putra
      }

      const fullCols =
        'id, nama_lengkap, username, role, allowed_modules, auth_user_id, status, no_wa, foto_url, masa_khidmat, must_change_password, kode_unit_asrama';
      const fallbackCols =
        'id, nama_lengkap, username, auth_user_id, status, no_wa, foto_url, masa_khidmat, must_change_password';

      const queryPerson = async (mode: 'auth' | 'uname') => {
        const res =
          mode === 'auth'
            ? await supabase.from('pengurus').select(fullCols).eq('auth_user_id', sessionUser.id).maybeSingle()
            : await supabase.from('pengurus').select(fullCols).ilike('username', unameFromEmail).maybeSingle();
        if (res.error && isMissingColumnError(res.error)) {
          return mode === 'auth'
            ? await supabase.from('pengurus').select(fallbackCols).eq('auth_user_id', sessionUser.id).maybeSingle()
            : await supabase.from('pengurus').select(fallbackCols).ilike('username', unameFromEmail).maybeSingle();
        }
        return res;
      };

      let person: Record<string, unknown> | null = null;
      let personQueryErrorMsg: string | null = null;

      try {
        const pByAuthRes = await queryPerson('auth');
        if (pByAuthRes.error) {
          personQueryErrorMsg = pByAuthRes.error.message;
        }
        person = (pByAuthRes.data as Record<string, unknown> | null) ?? null;

        if (!person && unameFromEmail) {
          const pByUserRes = await queryPerson('uname');
          if (pByUserRes.error && !personQueryErrorMsg) {
            personQueryErrorMsg = pByUserRes.error.message;
          }
          person = (pByUserRes.data as Record<string, unknown> | null) ?? null;
        }
      } catch (pErr) {
        personQueryErrorMsg = pErr instanceof Error ? pErr.message : 'Query profil pengurus gagal.';
      }

      // If SSO portal_akses verified this user (super_admin / admin_unit / pengurus),
      // always allow entry even if no legacy pengurus record exists or query was blocked by RLS.
      if (portalEval && !person) {
        const pRow = portalEval.row;
        const meta = (sessionUser.user_metadata as Record<string, unknown> | undefined) || {};
        const portalNama = String(
          pRow.nama_lengkap || pRow.nama || meta.full_name || meta.name || unameFromEmail || email
        ).trim();
        const isPortalSuper =
          portalRole === 'super_admin' ||
          isSuperAdminAccount({
            role: profileRow?.role ?? portalRole,
            username: unameFromEmail || email,
            email,
          });
        const isPortalAdminUnit = portalRole === 'admin_unit';

        const resolvedUnitKode =
          normalizeUnitKode(portalUnitKode) ||
          normalizeUnitKode(profileRow?.kode_unit) ||
          null;

        if (!isPortalSuper && !resolvedUnitKode) {
          setUserEmail(null);
          pengurusRef.current = null;
          setPengurus(null);
          writeAuthCache(null);
          writeSuperAdminUnitOverride(null);
          setSuperAdminUnitOverride(null);
          setAuthNotice(
            'Akun Anda belum memiliki kode_unit asrama yang ditetapkan pada portal_akses/profiles. Hubungi Admin Utama.'
          );
          return;
        }

        const defaultOperationalModules = ALL_MODULES.filter((m) => m !== 'pwa-tools');
        const defaultAdminUnitModules = ALL_MODULES.filter(
          (m) => m !== 'pengaturan' && m !== 'pwa-tools'
        );

        const resolvedAllowedModules: string[] | null = isPortalSuper
          ? null
          : portalHasWildcard
            ? defaultOperationalModules
            : portalMergedModules.length > 0
              ? portalMergedModules
              : isPortalAdminUnit
                ? defaultAdminUnitModules
                : normalizeAllowedModulesList(pRow.allowed_modules ?? pRow.modul_akses);

        const roleLabel =
          portalRole === 'admin_unit'
            ? 'Admin Unit'
            : portalRole === 'pengurus'
              ? 'Pengurus'
              : portalRole || 'Pengurus';

        const fallbackJabatan: PengurusJabatanAuth[] =
          pRow.nama_jabatan || pRow.jabatan
            ? [
                {
                  divisi: String(pRow.divisi || resolvedUnitKode || 'Portal SSO'),
                  nama_jabatan: String(pRow.nama_jabatan || pRow.jabatan),
                  is_utama: true,
                },
              ]
            : !isPortalSuper
              ? [
                  {
                    divisi: resolvedUnitKode || 'Portal SIAP',
                    nama_jabatan: roleLabel,
                    is_utama: true,
                  },
                ]
              : [];

        const ssoProfile: PengurusAuthProfile = {
          id: String(sessionUser.id),
          nama_lengkap: portalNama,
          username: unameFromEmail || email,
          role: isPortalSuper ? 'super_admin' : portalRole || 'pengurus',
          allowed_modules: resolvedAllowedModules,
          auth_user_id: String(sessionUser.id),
          status: 'aktif',
          no_wa: pRow.no_wa ? String(pRow.no_wa) : null,
          foto_url: pRow.foto_url ? String(pRow.foto_url) : null,
          masa_khidmat: getDynamicTahunAjaranAktif(),
          must_change_password: false,
          unit_kode: resolvedUnitKode,
          jabatan_list: fallbackJabatan,
        };

        setAuthNotice(null);
        setUserEmail(email);
        pengurusRef.current = ssoProfile;
        setPengurus(ssoProfile);
        writeAuthCache({ userEmail: email, pengurus: ssoProfile });
        return;
      }

      if (!person) {
        if (isSilent && pengurusRef.current) return;
        setUserEmail(null);
        pengurusRef.current = null;
        setPengurus(null);
        writeAuthCache(null);
        setAuthNotice(
          personQueryErrorMsg
            ? `Gagal membaca profil pengurus: ${personQueryErrorMsg}`
            : 'Akun tidak terhubung dengan data pengurus aktif. Hubungi Admin/Sekretaris.'
        );
        return;
      }

      const statusStr = String(person.status || 'aktif').toLowerCase();
      if (!portalEval && statusStr !== 'aktif') {
        setUserEmail(null);
        pengurusRef.current = null;
        setPengurus(null);
        writeAuthCache(null);
        setAuthNotice(
          `Akses ditolak: status pengurus Anda tercatat "${statusStr.toUpperCase()}". Hubungi Admin/Sekretaris.`
        );
        return;
      }

      let jabatanList: PengurusJabatanAuth[] = [];
      try {
        const { data: jabatanRows } = await supabase
          .from('pengurus_jabatan')
          .select('id, divisi, nama_jabatan, is_utama, urutan_struktur')
          .eq('pengurus_id', String(person.id));
        if (Array.isArray(jabatanRows)) {
          jabatanList = jabatanRows as PengurusJabatanAuth[];
        }
      } catch {
        // Ignore optional jabatan lookup errors for SSO users
      }

      const resolvedUsername = String(person.username || unameFromEmail);
      const isPortalSuper = portalRole === 'super_admin';
      const isPortalAdminUnit = portalRole === 'admin_unit';

      const isResolvedSuper = isSuperAdminAccount({
        role: isPortalSuper
          ? 'super_admin'
          : profileRow?.role
            ? String(profileRow.role)
            : person.role
              ? String(person.role)
              : null,
        username: resolvedUsername,
        email,
      });

      const resolvedRole = isResolvedSuper
        ? 'super_admin'
        : portalRole || String(profileRow?.role || person.role || 'pengurus');

      const resolvedUnitKode =
        normalizeUnitKode(portalUnitKode) ||
        normalizeUnitKode(profileRow?.kode_unit) ||
        normalizeUnitKode(person.kode_unit_asrama) ||
        null;

      if (!isResolvedSuper && !resolvedUnitKode) {
        setUserEmail(null);
        pengurusRef.current = null;
        setPengurus(null);
        writeAuthCache(null);
        writeSuperAdminUnitOverride(null);
        setSuperAdminUnitOverride(null);
        setAuthNotice(
          'Akun Anda belum memiliki kode_unit asrama yang ditetapkan pada portal_akses/profiles. Hubungi Admin Utama.'
        );
        return;
      }

      // For SSO accounts, portal_akses is the single authoritative source of truth for modules
      // whenever sub-modules or wildcard '*' are present — never fall back to legacy allowed_modules or jabatan.
      const mergedAllowedModules: string[] | null = isResolvedSuper
        ? null
        : portalEval && portalHasWildcard
          ? ALL_MODULES.filter((m) => m !== 'pwa-tools')
          : portalEval && portalMergedModules.length > 0
            ? portalMergedModules
            : portalEval && isPortalAdminUnit
              ? ALL_MODULES.filter((m) => m !== 'pengaturan' && m !== 'pwa-tools')
              : normalizeAllowedModulesList(person.allowed_modules);

      const profileObj: PengurusAuthProfile = {
        id: String(person.id),
        nama_lengkap: String(person.nama_lengkap || ''),
        username: resolvedUsername,
        role: resolvedRole,
        allowed_modules: mergedAllowedModules,
        auth_user_id: person.auth_user_id ? String(person.auth_user_id) : String(sessionUser.id),
        status: portalEval ? 'aktif' : (statusStr as 'aktif' | 'nonaktif' | 'boyong'),
        no_wa: person.no_wa ? String(person.no_wa) : null,
        foto_url: person.foto_url ? String(person.foto_url) : null,
        masa_khidmat: person.masa_khidmat ? String(person.masa_khidmat) : getDynamicTahunAjaranAktif(),
        must_change_password: portalEval ? false : Boolean(person.must_change_password),
        unit_kode: resolvedUnitKode,
        jabatan_list: jabatanList,
      };

      setAuthNotice(null);
      setUserEmail(email);
      pengurusRef.current = profileObj;
      setPengurus(profileObj);
      writeAuthCache({ userEmail: email, pengurus: profileObj });
    } catch (err) {
      if (isSilent && pengurusRef.current) {
        return;
      }
      const errMsg = err instanceof Error ? err.message : String(err || 'Kesalahan tidak diketahui.');
      setUserEmail(null);
      pengurusRef.current = null;
      setPengurus(null);
      setAuthNotice(`Gagal memproses sesi login SSO: ${errMsg}`);
    } finally {
      loadingInFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = readAuthCache();
    const savedOverride = readSuperAdminUnitOverride();
    const timer = setTimeout(() => {
      if (savedOverride) {
        setSuperAdminUnitOverride(savedOverride);
      }
      if (cached) {
        const cachedIsSuper = isSuperAdminAccount({
          role: cached.pengurus.role,
          username: cached.pengurus.username,
          email: cached.userEmail,
        });
        const cachedUnit = normalizeUnitKode(cached.pengurus.unit_kode);
        if (cachedIsSuper || cachedUnit) {
          pengurusRef.current = cached.pengurus;
          setUserEmail(cached.userEmail);
          setPengurus(cached.pengurus);
          setLoading(false);
        } else {
          writeAuthCache(null);
        }
      }
      void loadCurrentProfile({ silent: Boolean(cached) });
    }, 0);

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setUserEmail(null);
        setPengurus(null);
        writeAuthCache(null);
        writeSuperAdminUnitOverride(null);
        setSuperAdminUnitOverride(null);
        setLoading(false);
        return;
      }
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void loadCurrentProfile({ silent: true });
        return;
      }
      if (event === 'SIGNED_IN') {
        void loadCurrentProfile({ silent: Boolean(pengurusRef.current) });
      }
    });

    const handleResumeRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!pengurusRef.current) return;
      const now = Date.now();
      if (now - lastSilentRefreshRef.current < 15000) return;
      lastSilentRefreshRef.current = now;
      void loadCurrentProfile({ silent: true });
    };

    const backgroundRefreshTimer = window.setInterval(() => {
      if (!pengurusRef.current) return;
      void supabase.auth.getSession().catch(() => {
        // Biarkan Supabase mencoba ulang saat koneksi kembali aktif
      });
    }, 25 * 60 * 1000);

    window.addEventListener('visibilitychange', handleResumeRefresh);
    window.addEventListener('focus', handleResumeRefresh);

    return () => {
      clearTimeout(timer);
      window.clearInterval(backgroundRefreshTimer);
      data?.subscription?.unsubscribe();
      window.removeEventListener('visibilitychange', handleResumeRefresh);
      window.removeEventListener('focus', handleResumeRefresh);
    };
  }, [loadCurrentProfile]);

  // Wajib login untuk halaman internal; jika must_change_password aktif, arahkan ke /profil
  useEffect(() => {
    if (loading) return;
    if (isPublicAppPath(pathname)) return;

    if (!pengurus) {
      const nextParam = pathname && pathname !== '/' ? `?next=${encodeURIComponent(pathname)}` : '';
      router.replace(`/login${nextParam}`);
      return;
    }

    if (pengurus.must_change_password && pathname !== '/profil') {
      router.replace('/profil?wajib_ganti=1');
    }
  }, [loading, pengurus, pathname, router]);

  const perms = useMemo(
    () =>
      derivePermissionsFromJabatan(pengurus?.jabatan_list || [], {
        role: pengurus?.role,
        username: pengurus?.username,
        email: userEmail,
        allowedModules: pengurus?.allowed_modules ?? null,
      }),
    [pengurus, userEmail]
  );

  const jabatanLabels = useMemo(() => {
    if (perms.isSuperAdmin && (!pengurus?.jabatan_list || pengurus.jabatan_list.length === 0)) {
      return ['Admin Utama Pondok (Super Admin)'];
    }
    if (!pengurus?.jabatan_list?.length) return [];
    return pengurus.jabatan_list.map((j) =>
      j.divisi && j.divisi.toLowerCase() !== (j.nama_jabatan || '').toLowerCase()
        ? `${j.nama_jabatan} (${j.divisi})`
        : j.nama_jabatan || j.divisi
    );
  }, [pengurus, perms.isSuperAdmin]);

  const signInWithUsername = useCallback(
    async (username: string, password: string) => {
      setAuthNotice(null);
      const rawInput = (username || '').trim();
      const isEmailInput = rawInput.includes('@');
      if (!rawInput || !password) {
        return { ok: false, error: 'Masukkan username/email dan kata sandi.' };
      }

      if (isEmailInput) {
        const cleanEmail = rawInput.toLowerCase();
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error || !data?.user) {
          return {
            ok: false,
            error: error?.message || 'Email atau kata sandi tidak valid.',
          };
        }
        await loadCurrentProfile();
        if (!pengurusRef.current) {
          return {
            ok: false,
            error: 'Akun berhasil masuk, namun akses aplikasi belum aktif. Hubungi Admin.',
          };
        }
        return {
          ok: true,
          mustChangePassword: Boolean(pengurusRef.current.must_change_password),
        };
      }

      const cleanUser = normalizeUsername(rawInput);
      if (!cleanUser) {
        return { ok: false, error: 'Masukkan username atau email yang valid.' };
      }
      const email = usernameToAuthEmail(cleanUser);
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data?.user) {
        return {
          ok: false,
          error: error?.message || 'Username atau kata sandi tidak valid.',
        };
      }

      const { data: pRow } = await supabase
        .from('pengurus')
        .select('id, status, must_change_password')
        .eq('auth_user_id', data.user.id)
        .maybeSingle();

      let person = pRow as { id?: string; status?: string; must_change_password?: boolean } | null;
      if (!person) {
        const { data: pByName } = await supabase
          .from('pengurus')
          .select('id, status, must_change_password')
          .ilike('username', cleanUser)
          .maybeSingle();
        person = pByName as { id?: string; status?: string; must_change_password?: boolean } | null;
      }

      if (!person || String(person.status || 'aktif').toLowerCase() !== 'aktif') {
        await supabase.auth.signOut();
        return {
          ok: false,
          error: 'Akun dinonaktifkan atau pengurus berstatus Non-Aktif / Boyong.',
        };
      }

      await supabase
        .from('pengurus')
        .update({ last_login_at: new Date().toISOString() })
        .eq('id', String(person.id));

      await loadCurrentProfile();
      if (!pengurusRef.current) {
        return {
          ok: false,
          error:
            'Akun Anda belum memiliki kode_unit asrama yang ditetapkan pada portal_akses/profiles. Hubungi Admin Utama.',
        };
      }
      return {
        ok: true,
        mustChangePassword: Boolean(pengurusRef.current.must_change_password),
      };
    },
    [loadCurrentProfile]
  );

  const signOut = useCallback(async () => {
    writeAuthCache(null);
    writeSuperAdminUnitOverride(null);
    setSuperAdminUnitOverride(null);
    await supabase.auth.signOut();
    setUserEmail(null);
    pengurusRef.current = null;
    setPengurus(null);
    router.replace('/login');
  }, [router]);

  const changeOwnPassword = useCallback(
    async (newPassword: string) => {
      if (!pengurus) return { ok: false, error: 'Sesi pengguna tidak ditemukan.' };
      if (newPassword.length < 6) {
        return { ok: false, error: 'Kata sandi baru minimal 6 karakter.' };
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        return { ok: false, error: error.message };
      }
      await supabase
        .from('pengurus')
        .update({ must_change_password: false })
        .eq('id', pengurus.id);
      await loadCurrentProfile({ silent: true });
      return { ok: true };
    },
    [loadCurrentProfile, pengurus]
  );

  const canEditModule = useCallback(
    (mod: AppModuleKey) => {
      if (!pengurus) return false;
      if (perms.isSuperAdmin) return true;
      return perms.editable.has(mod);
    },
    [pengurus, perms]
  );

  const canSwitchUnit = Boolean(pengurus && perms.isSuperAdmin);
  const lockedUnit = useMemo(() => {
    if (!pengurus || perms.isSuperAdmin) return null;
    return normalizeUnitKode(pengurus.unit_kode);
  }, [pengurus, perms.isSuperAdmin]);

  const activeUnit = useMemo(() => {
    if (!pengurus) return '';
    if (perms.isSuperAdmin) {
      return (
        superAdminUnitOverride ||
        normalizeUnitKode(pengurus.unit_kode) ||
        'induk_putra'
      );
    }
    return normalizeUnitKode(pengurus.unit_kode) || '';
  }, [pengurus, perms.isSuperAdmin, superAdminUnitOverride]);

  const switchUnit = useCallback(
    (kodeUnit: string) => {
      if (!perms.isSuperAdmin) return;
      const norm = normalizeUnitKode(kodeUnit);
      if (!norm) return;
      writeSuperAdminUnitOverride(norm);
      setSuperAdminUnitOverride(norm);
      dispatchActiveUnitChanged(norm);
      dispatchUnitConfigUpdated(undefined, norm);
      notifyPengaturanUpdated();
    },
    [perms.isSuperAdmin]
  );

  const value: AuthContextValue = {
    loading,
    isAuthenticated: Boolean(pengurus),
    userEmail,
    pengurus,
    jabatanLabels,
    editableModules: perms.editable,
    isSuperAdmin: perms.isSuperAdmin,
    isPimpinanInti: perms.isPimpinanInti,
    isBendahara: perms.isBendahara,
    isSekretaris: perms.isSekretaris,
    isOperatorEmis: perms.isOperatorEmis,
    canViewBisyaroh: perms.canViewBisyaroh,
    canViewSensitiveSantri: perms.canViewSensitiveSantri,
    canManageAccounts: perms.canManageAccounts,
    canManageSettings: perms.canManageSettings,
    mustChangePassword: Boolean(pengurus?.must_change_password),
    activeUnit,
    lockedUnit,
    canSwitchUnit,
    switchUnit,
    authNotice,
    clearAuthNotice: () => setAuthNotice(null),
    canEditModule,
    refreshAuth: () => loadCurrentProfile({ silent: Boolean(pengurusRef.current) }),
    signInWithUsername,
    signOut,
    changeOwnPassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus dipanggil di dalam AuthProvider.');
  }
  return ctx;
}

export function TransparencyBanner({
  moduleLabel,
  isReadOnly,
  extraNote,
}: {
  moduleLabel: string;
  isReadOnly: boolean;
  extraNote?: string;
}) {
  if (!isReadOnly) return null;

  return (
    <div
      role="status"
      className="print:hidden mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-4 py-2.5 text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Eye className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-semibold flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            View Only &mdash; {moduleLabel}
          </p>
          <p className="text-xs text-amber-800/90 dark:text-amber-200/80 mt-0.5">
            Akses hanya lihat. Tombol tambah, ubah, hapus, dan verifikasi dikunci sesuai hak akses Anda.
            {extraNote ? ` ${extraNote}` : ''}
          </p>
        </div>
      </div>
      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 dark:bg-amber-900/50 border border-amber-300/70 px-2.5 py-1 text-[11px] font-bold text-amber-900 dark:text-amber-100 whitespace-nowrap shrink-0">
        <Eye className="w-3.5 h-3.5" />
        View Only
      </span>
    </div>
  );
}

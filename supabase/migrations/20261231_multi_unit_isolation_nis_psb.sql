-- ============================================================================
-- SIAP Kesantrian (e-annursatu) — Migrasi Menyeluruh Multi-Unit Isolation,
-- Global Atomic NIS, Counter No. Registrasi PSB Per-Unit & Kuota Promo Atomic
-- 100% Idempoten (aman dijalankan berulang kali di SQL Editor Supabase)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PASTIKAN TABEL & KOLOM REFERENSI UNIT ASRAMA TERSEDIA
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.master_unit_asrama (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_unit TEXT NOT NULL UNIQUE,
  nama_asrama TEXT NOT NULL,
  jenjang TEXT DEFAULT 'Pesantren',
  gender TEXT NOT NULL DEFAULT 'putra' CHECK (gender IN ('putra', 'putri', 'campur')),
  aktif BOOLEAN NOT NULL DEFAULT true,
  modul_aktif JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.master_unit_asrama (kode_unit, nama_asrama, jenjang, gender, aktif)
VALUES
  ('induk_putra', 'Induk Putra', 'Pesantren', 'putra', true),
  ('al_burhany', 'Al-Burhany', 'Pesantren / SMK', 'putra', true),
  ('az_zubaidah', 'Az-Zubaidah', 'Pesantren Putri', 'putri', true)
ON CONFLICT (kode_unit) DO NOTHING;

-- Pastikan profiles memiliki kode_unit (tanpa default ke induk_putra untuk akun baru!)
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    ALTER TABLE public.profiles
      ADD COLUMN IF NOT EXISTS kode_unit TEXT;
    CREATE INDEX IF NOT EXISTS idx_profiles_kode_unit ON public.profiles (kode_unit);
  END IF;
END $$;

-- Pastikan santri memiliki kode_unit_asrama dan nik (16 digit opsional)
DO $$
BEGIN
  IF to_regclass('public.santri') IS NOT NULL THEN
    ALTER TABLE public.santri
      ADD COLUMN IF NOT EXISTS kode_unit_asrama TEXT,
      ADD COLUMN IF NOT EXISTS nik TEXT;

    UPDATE public.santri
    SET kode_unit_asrama = 'induk_putra'
    WHERE kode_unit_asrama IS NULL OR btrim(kode_unit_asrama) = '';

    ALTER TABLE public.santri
      ALTER COLUMN kode_unit_asrama SET NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_santri_kode_unit_asrama ON public.santri (kode_unit_asrama);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_santri_nis_unique ON public.santri (nis) WHERE nis IS NOT NULL AND btrim(nis) <> '';

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'chk_santri_nik_16_digit'
        AND conrelid = 'public.santri'::regclass
    ) THEN
      ALTER TABLE public.santri
        ADD CONSTRAINT chk_santri_nik_16_digit
        CHECK (nik IS NULL OR btrim(nik) = '' OR btrim(nik) ~ '^[0-9]{16}$') NOT VALID;
    END IF;
  END IF;
END $$;

-- Pastikan pengurus memiliki kode_unit_asrama
DO $$
BEGIN
  IF to_regclass('public.pengurus') IS NOT NULL THEN
    ALTER TABLE public.pengurus
      ADD COLUMN IF NOT EXISTS kode_unit_asrama TEXT;

    UPDATE public.pengurus
    SET kode_unit_asrama = 'induk_putra'
    WHERE kode_unit_asrama IS NULL OR btrim(kode_unit_asrama) = '';

    ALTER TABLE public.pengurus
      ALTER COLUMN kode_unit_asrama SET NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_pengurus_kode_unit_asrama ON public.pengurus (kode_unit_asrama);
  END IF;
END $$;

-- Tambahkan kolom kode_unit ke seluruh tabel operasional yang ada
DO $$
DECLARE
  tbl TEXT;
  unit_tables TEXT[] := ARRAY[
    'pengurus_jabatan',
    'kamar',
    'izin_pulang',
    'absen_jamaah',
    'santri_sakit',
    'keamanan_pelanggaran',
    'keamanan_sita_barang',
    'keamanan_master_pelanggaran',
    'poskestren_obat',
    'poskestren_penyuluhan',
    'kebersihan_area',
    'kebersihan_jadwal',
    'koperasi_pengaturan',
    'koperasi_kulaan',
    'koperasi_tutup_kas',
    'koperasi_setoran_pondok',
    'dapur_buku_masak',
    'dapur_jualan_malam',
    'dapur_sesi_masak',
    'dapur_menu_jadwal',
    'dapur_absen_petugas',
    'dapur_kas',
    'sarpras_inventaris',
    'sarpras_laporan',
    'laundry_jadwal_kamar',
    'laundry_catatan',
    'kegiatan_agenda',
    'kegiatan_format_template',
    'kalender_agenda',
    'keuangan_transaksi',
    'pembayaran_santri_detail',
    'master_pembayaran',
    'master_pembayaran_riwayat'
  ];
BEGIN
  FOREACH tbl IN ARRAY unit_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS kode_unit TEXT', tbl);
      EXECUTE format(
        'UPDATE public.%I SET kode_unit = %L WHERE kode_unit IS NULL OR btrim(kode_unit) = %L',
        tbl,
        'induk_putra',
        ''
      );
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN kode_unit SET NOT NULL', tbl);
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I (kode_unit)',
        'idx_' || tbl || '_kode_unit',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- Lepas constraint UNIQUE global tunggal yang menghalangi multi-unit
DO $$
BEGIN
  IF to_regclass('public.kebersihan_area') IS NOT NULL THEN
    ALTER TABLE public.kebersihan_area DROP CONSTRAINT IF EXISTS kebersihan_area_nama_area_key;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_kebersihan_area_unit_nama
      ON public.kebersihan_area (kode_unit, lower(nama_area));
  END IF;

  IF to_regclass('public.koperasi_pengaturan') IS NOT NULL THEN
    ALTER TABLE public.koperasi_pengaturan DROP CONSTRAINT IF EXISTS koperasi_pengaturan_id_check;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_koperasi_pengaturan_kode_unit
      ON public.koperasi_pengaturan (kode_unit);
  END IF;

  IF to_regclass('public.koperasi_tutup_kas') IS NOT NULL THEN
    ALTER TABLE public.koperasi_tutup_kas DROP CONSTRAINT IF EXISTS koperasi_tutup_kas_tanggal_key;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_koperasi_tutup_kas_unit_tgl
      ON public.koperasi_tutup_kas (kode_unit, tanggal);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. PENGATURAN APLIKASI PER UNIT + sisa_kuota_promo (DEFAULT 23)
--    [REVISI] Aman dari duplicate key pada primary key (id)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_seq TEXT;
  v_unit_row RECORD;
BEGIN
  IF to_regclass('public.pengaturan_aplikasi') IS NOT NULL THEN
    ALTER TABLE public.pengaturan_aplikasi
      ADD COLUMN IF NOT EXISTS kode_unit TEXT,
      ADD COLUMN IF NOT EXISTS sisa_kuota_promo INTEGER NOT NULL DEFAULT 23,
      ADD COLUMN IF NOT EXISTS kota_surat TEXT DEFAULT 'Bululawang, Malang',
      ADD COLUMN IF NOT EXISTS rekening_bank TEXT DEFAULT 'BSI (Bank Syariah Indonesia)',
      ADD COLUMN IF NOT EXISTS rekening_nomor TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS rekening_atas_nama TEXT DEFAULT 'Pondok Pesantren An-Nur 1',
      ADD COLUMN IF NOT EXISTS kop_surat_url TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS aturan_operasional JSONB DEFAULT '{}'::jsonb;

    -- Lepas constraint check id = 1 agar bisa menyimpan 1 baris per kode_unit
    ALTER TABLE public.pengaturan_aplikasi DROP CONSTRAINT IF EXISTS pengaturan_aplikasi_id_check;

    UPDATE public.pengaturan_aplikasi
    SET kode_unit = 'induk_putra'
    WHERE (kode_unit IS NULL OR btrim(kode_unit) = '')
      AND NOT EXISTS (
        SELECT 1 FROM public.pengaturan_aplikasi WHERE kode_unit = 'induk_putra'
      )
      AND id = (
        SELECT id FROM public.pengaturan_aplikasi
        WHERE kode_unit IS NULL OR btrim(kode_unit) = ''
        ORDER BY id ASC
        LIMIT 1
      );

    UPDATE public.pengaturan_aplikasi
    SET sisa_kuota_promo = 23
    WHERE sisa_kuota_promo IS NULL;

    -- Wajib buat unique index pada kode_unit SEBELUM INSERT ... ON CONFLICT (kode_unit)
    DROP INDEX IF EXISTS public.idx_pengaturan_aplikasi_kode_unit;
    CREATE UNIQUE INDEX IF NOT EXISTS pengaturan_aplikasi_kode_unit_uidx
      ON public.pengaturan_aplikasi (kode_unit);

    IF NOT EXISTS (
      SELECT 1 FROM public.pengaturan_aplikasi
      WHERE kode_unit IS NULL OR btrim(kode_unit) = ''
    ) THEN
      ALTER TABLE public.pengaturan_aplikasi
        ALTER COLUMN kode_unit SET NOT NULL;
    END IF;

    -- Insert tiap unit satu per satu memakai MAX(id) + 1 agar tidak pernah bentrok id = 1
    FOR v_unit_row IN
      SELECT * FROM (
        VALUES
          ('induk_putra', 'Pondok Pesantren An-Nur 1 — Induk Putra', 23),
          ('al_burhany',  'Pondok Pesantren An-Nur 1 — Al-Burhany',  23),
          ('az_zubaidah', 'Pondok Pesantren An-Nur 1 — Az-Zubaidah', 23)
      ) AS t(kode_unit, nama_pesantren, sisa_kuota_promo)
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.pengaturan_aplikasi pa
        WHERE pa.kode_unit = v_unit_row.kode_unit
      ) THEN
        INSERT INTO public.pengaturan_aplikasi (id, kode_unit, nama_pesantren, sisa_kuota_promo)
        VALUES (
          COALESCE((SELECT MAX(id) FROM public.pengaturan_aplikasi), 0) + 1,
          v_unit_row.kode_unit,
          v_unit_row.nama_pesantren,
          v_unit_row.sisa_kuota_promo
        )
        ON CONFLICT (kode_unit) DO NOTHING;
      END IF;
    END LOOP;

    -- Sinkronkan sequence id jika tabel memakai serial/identity
    v_seq := pg_get_serial_sequence('public.pengaturan_aplikasi', 'id');
    IF v_seq IS NOT NULL THEN
      EXECUTE format(
        'SELECT setval(%L, COALESCE((SELECT MAX(id) FROM public.pengaturan_aplikasi), 0) + 1, false)',
        v_seq
      );
    END IF;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. TABEL PSB PER UNIT: psb_pendaftaran & pendaftar_online (+ nik, kode_unit)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.psb_pendaftaran (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_unit TEXT NOT NULL DEFAULT 'induk_putra',
  no_registrasi TEXT NOT NULL UNIQUE,
  tahun_psb INTEGER NOT NULL DEFAULT 2027,
  status TEXT NOT NULL DEFAULT 'menunggu_verifikasi',
  paket TEXT NOT NULL DEFAULT 'reguler',
  kamar_rencana TEXT DEFAULT '',
  rencana_tgl_masuk DATE,
  nama_lengkap TEXT NOT NULL,
  nik TEXT,
  jk TEXT NOT NULL DEFAULT 'L',
  tempat_lahir TEXT DEFAULT '',
  tgl_lahir DATE,
  jenjang_pendidikan TEXT DEFAULT 'MTs / SMP',
  nama_ayah TEXT DEFAULT '',
  nama_ibu TEXT DEFAULT '',
  nama_wali TEXT NOT NULL,
  no_wa_wali TEXT NOT NULL,
  alamat_jalan TEXT DEFAULT '',
  desa TEXT DEFAULT '',
  kecamatan TEXT DEFAULT '',
  kabupaten TEXT DEFAULT '',
  provinsi TEXT DEFAULT '',
  kode_pos TEXT DEFAULT '',
  dapat_promo_pangkal BOOLEAN NOT NULL DEFAULT true,
  total_biaya_awal INTEGER NOT NULL DEFAULT 0,
  nominal_keringanan INTEGER NOT NULL DEFAULT 0,
  catatan_keringanan TEXT DEFAULT '',
  total_biaya_akhir INTEGER NOT NULL DEFAULT 0,
  dp_nominal INTEGER NOT NULL DEFAULT 0,
  dp_terbayar INTEGER NOT NULL DEFAULT 0,
  pelunasan_terbayar INTEGER NOT NULL DEFAULT 0,
  bukti_dp_url TEXT DEFAULT '',
  metode_dp TEXT DEFAULT 'transfer',
  tgl_verifikasi_dp TIMESTAMPTZ,
  verifikator_dp TEXT DEFAULT '',
  tgl_lunas TIMESTAMPTZ,
  santri_id UUID REFERENCES public.santri(id) ON DELETE SET NULL,
  nis_terbit TEXT DEFAULT '',
  no_kuitansi_dp TEXT DEFAULT '',
  no_kuitansi_lunas TEXT DEFAULT '',
  catatan_wali TEXT DEFAULT '',
  catatan_pengurus TEXT DEFAULT '',
  setuju_ketentuan BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  ALTER TABLE public.psb_pendaftaran
    ADD COLUMN IF NOT EXISTS kode_unit TEXT,
    ADD COLUMN IF NOT EXISTS nik TEXT;

  UPDATE public.psb_pendaftaran
  SET kode_unit = 'induk_putra'
  WHERE kode_unit IS NULL OR btrim(kode_unit) = '';

  ALTER TABLE public.psb_pendaftaran
    ALTER COLUMN kode_unit SET NOT NULL;

  CREATE INDEX IF NOT EXISTS idx_psb_pendaftaran_kode_unit ON public.psb_pendaftaran (kode_unit);
  CREATE INDEX IF NOT EXISTS idx_psb_pendaftaran_wa ON public.psb_pendaftaran (no_wa_wali);
  CREATE INDEX IF NOT EXISTS idx_psb_pendaftaran_status ON public.psb_pendaftaran (status);

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_psb_pendaftaran_nik_16_digit'
      AND conrelid = 'public.psb_pendaftaran'::regclass
  ) THEN
    ALTER TABLE public.psb_pendaftaran
      ADD CONSTRAINT chk_psb_pendaftaran_nik_16_digit
      CHECK (nik IS NULL OR btrim(nik) = '' OR btrim(nik) ~ '^[0-9]{16}$') NOT VALID;
  END IF;
END $$;

-- Tabel pendaftar_online (kompatibilitas langsung untuk aplikasi pendamping / Portal PSB)
CREATE TABLE IF NOT EXISTS public.pendaftar_online (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_unit TEXT NOT NULL,
  no_registrasi TEXT NOT NULL UNIQUE,
  tahun_psb INTEGER NOT NULL DEFAULT 2027,
  status TEXT NOT NULL DEFAULT 'menunggu_verifikasi',
  paket TEXT NOT NULL DEFAULT 'reguler',
  kamar_rencana TEXT DEFAULT '',
  rencana_tgl_masuk DATE,
  nama_lengkap TEXT NOT NULL,
  nik TEXT,
  jk TEXT NOT NULL DEFAULT 'L',
  tempat_lahir TEXT DEFAULT '',
  tgl_lahir DATE,
  jenjang_pendidikan TEXT DEFAULT 'MTs / SMP',
  nama_ayah TEXT DEFAULT '',
  nama_ibu TEXT DEFAULT '',
  nama_wali TEXT NOT NULL,
  no_wa_wali TEXT NOT NULL,
  alamat_jalan TEXT DEFAULT '',
  desa TEXT DEFAULT '',
  kecamatan TEXT DEFAULT '',
  kabupaten TEXT DEFAULT '',
  provinsi TEXT DEFAULT '',
  kode_pos TEXT DEFAULT '',
  dapat_promo_pangkal BOOLEAN NOT NULL DEFAULT true,
  total_biaya_awal INTEGER NOT NULL DEFAULT 0,
  nominal_keringanan INTEGER NOT NULL DEFAULT 0,
  total_biaya_akhir INTEGER NOT NULL DEFAULT 0,
  dp_nominal INTEGER NOT NULL DEFAULT 0,
  dp_terbayar INTEGER NOT NULL DEFAULT 0,
  bukti_dp_url TEXT DEFAULT '',
  santri_id UUID REFERENCES public.santri(id) ON DELETE SET NULL,
  nis_terbit TEXT DEFAULT '',
  catatan_wali TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF to_regclass('public.pendaftar_online') IS NOT NULL THEN
    ALTER TABLE public.pendaftar_online
      ADD COLUMN IF NOT EXISTS kode_unit TEXT,
      ADD COLUMN IF NOT EXISTS nik TEXT;

    CREATE INDEX IF NOT EXISTS idx_pendaftar_online_kode_unit ON public.pendaftar_online (kode_unit);
    CREATE INDEX IF NOT EXISTS idx_pendaftar_online_wa ON public.pendaftar_online (no_wa_wali);

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'chk_pendaftar_online_nik_16_digit'
        AND conrelid = 'public.pendaftar_online'::regclass
    ) THEN
      ALTER TABLE public.pendaftar_online
        ADD CONSTRAINT chk_pendaftar_online_nik_16_digit
        CHECK (nik IS NULL OR btrim(nik) = '' OR btrim(nik) ~ '^[0-9]{16}$') NOT VALID;
    END IF;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. FUNGSI HELPER OTORISASI MULTI-UNIT (TANPA FALLBACK KE induk_putra!)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    -- 1. Cek tabel portal_akses (SSO lintas subdomain)
    (to_regclass('public.portal_akses') IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.portal_akses pa
      WHERE lower(btrim(pa.email)) = lower(btrim(coalesce(auth.jwt() ->> 'email', '')))
        AND lower(coalesce(pa.aktif::text, 'false')) IN ('true', '1', 'aktif', 'ya')
        AND lower(btrim(coalesce(pa.role::text, ''))) = 'super_admin'
    ))
    -- 2. Cek tabel profiles (cast role enum peran_divisi_enum ke text)
    OR (to_regclass('public.profiles') IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.profiles pr
      WHERE pr.id = auth.uid()
        AND lower(btrim(coalesce(pr.role::text, ''))) = 'super_admin'
    ))
    -- 3. Cek tabel pengurus
    OR (to_regclass('public.pengurus') IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.pengurus p
      WHERE p.auth_user_id = auth.uid()
        AND lower(coalesce(p.status::text, 'aktif')) = 'aktif'
        AND (
          lower(btrim(coalesce(p.role::text, ''))) = 'super_admin'
          OR lower(btrim(coalesce(p.username::text, ''))) = 'admin.utama'
        )
    ))
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_kode_unit()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unit TEXT;
  v_email TEXT := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
BEGIN
  -- 1. Prioritas utama: portal_akses.unit_kode / kode_unit (SSO)
  IF to_regclass('public.portal_akses') IS NOT NULL AND v_email <> '' THEN
    BEGIN
      SELECT NULLIF(btrim(coalesce(to_jsonb(pa) ->> 'unit_kode', to_jsonb(pa) ->> 'kode_unit', to_jsonb(pa) ->> 'unit')), '')
      INTO v_unit
      FROM public.portal_akses pa
      WHERE lower(btrim(pa.email)) = v_email
        AND lower(coalesce(pa.aktif::text, 'false')) IN ('true', '1', 'aktif', 'ya')
      ORDER BY CASE WHEN lower(btrim(coalesce(pa.role::text, ''))) = 'admin_unit' THEN 1 ELSE 2 END
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_unit := NULL;
    END;
    IF v_unit IS NOT NULL THEN
      RETURN lower(v_unit);
    END IF;
  END IF;

  -- 2. Prioritas kedua: profiles.kode_unit
  IF to_regclass('public.profiles') IS NOT NULL AND auth.uid() IS NOT NULL THEN
    BEGIN
      SELECT NULLIF(btrim(pr.kode_unit::text), '')
      INTO v_unit
      FROM public.profiles pr
      WHERE pr.id = auth.uid()
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_unit := NULL;
    END;
    IF v_unit IS NOT NULL THEN
      RETURN lower(v_unit);
    END IF;
  END IF;

  -- 3. Prioritas ketiga: pengurus.kode_unit_asrama
  IF to_regclass('public.pengurus') IS NOT NULL AND auth.uid() IS NOT NULL THEN
    BEGIN
      SELECT NULLIF(btrim(p.kode_unit_asrama::text), '')
      INTO v_unit
      FROM public.pengurus p
      WHERE p.auth_user_id = auth.uid()
        AND lower(coalesce(p.status::text, 'aktif')) = 'aktif'
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_unit := NULL;
    END;
    IF v_unit IS NOT NULL THEN
      RETURN lower(v_unit);
    END IF;
  END IF;

  -- PENTING: TIDAK PERNAH fallback ke 'induk_putra'!
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_unit(p_kode_unit TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin()
    OR (
      public.current_user_kode_unit() IS NOT NULL
      AND lower(btrim(coalesce(p_kode_unit, ''))) = public.current_user_kode_unit()
    );
$$;

-- ----------------------------------------------------------------------------
-- 5. COUNTER ATOMIC NIS GLOBAL (YY0001) & NO. REGISTRASI PSB PER UNIT
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.global_nis_counters (
  tahun_2digit TEXT PRIMARY KEY CHECK (tahun_2digit ~ '^[0-9]{2}$'),
  last_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sinkronkan counter awal dengan nilai NIS tertinggi yang sudah ada di santri
DO $$
BEGIN
  IF to_regclass('public.santri') IS NOT NULL THEN
    INSERT INTO public.global_nis_counters (tahun_2digit, last_seq)
    SELECT
      left(btrim(nis), 2) AS tahun_2digit,
      max(substring(btrim(nis) FROM 3)::integer) AS last_seq
    FROM public.santri
    WHERE btrim(coalesce(nis, '')) ~ '^[0-9]{6}$'
    GROUP BY left(btrim(nis), 2)
    ON CONFLICT (tahun_2digit) DO UPDATE
      SET last_seq = GREATEST(public.global_nis_counters.last_seq, EXCLUDED.last_seq),
          updated_at = now();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.generate_next_nis(p_tahun_2digit TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_yy TEXT := right(regexp_replace(coalesce(p_tahun_2digit, ''), '[^0-9]', '', 'g'), 2);
  v_existing_max INTEGER := 0;
  v_next_seq INTEGER;
BEGIN
  IF length(v_yy) <> 2 THEN
    v_yy := to_char(CURRENT_DATE AT TIME ZONE 'Asia/Jakarta', 'YY');
  END IF;

  -- Pastikan jika ada NIS manual di santri yang lebih tinggi, counter selalu melampauinya
  IF to_regclass('public.santri') IS NOT NULL THEN
    SELECT coalesce(max(substring(btrim(nis) FROM 3)::integer), 0)
    INTO v_existing_max
    FROM public.santri
    WHERE btrim(coalesce(nis, '')) ~ ('^' || v_yy || '[0-9]{4}$');
  END IF;

  INSERT INTO public.global_nis_counters (tahun_2digit, last_seq, updated_at)
  VALUES (v_yy, v_existing_max + 1, now())
  ON CONFLICT (tahun_2digit) DO UPDATE
    SET last_seq = GREATEST(public.global_nis_counters.last_seq, v_existing_max) + 1,
        updated_at = now()
  RETURNING last_seq INTO v_next_seq;

  RETURN v_yy || lpad(v_next_seq::text, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_next_nis(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_next_nis(TEXT) TO authenticated;

-- Counter No. Registrasi PSB per unit: PSB-IP-27-001, PSB-AB-27-001, PSB-AZ-27-001
CREATE TABLE IF NOT EXISTS public.psb_registrasi_counters (
  kode_unit TEXT NOT NULL,
  tahun_2digit TEXT NOT NULL CHECK (tahun_2digit ~ '^[0-9]{2}$'),
  last_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (kode_unit, tahun_2digit)
);

CREATE OR REPLACE FUNCTION public.unit_short_code(p_kode_unit TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(btrim(coalesce(p_kode_unit, '')))
    WHEN 'induk_putra' THEN 'IP'
    WHEN 'al_burhany' THEN 'AB'
    WHEN 'az_zubaidah' THEN 'AZ'
    ELSE upper(left(regexp_replace(coalesce(p_kode_unit, 'UN'), '[^a-zA-Z0-9]', '', 'g'), 2))
  END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_no_registrasi(
  p_kode_unit TEXT,
  p_tahun_2digit TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unit TEXT := lower(btrim(coalesce(p_kode_unit, '')));
  v_yy TEXT := right(regexp_replace(coalesce(p_tahun_2digit, ''), '[^0-9]', '', 'g'), 2);
  v_short TEXT;
  v_prefix TEXT;
  v_existing_max INTEGER := 0;
  v_next_seq INTEGER;
BEGIN
  IF v_unit = '' THEN
    RAISE EXCEPTION 'kode_unit wajib diisi untuk membuat nomor registrasi PSB.';
  END IF;
  IF length(v_yy) <> 2 THEN
    v_yy := to_char(CURRENT_DATE AT TIME ZONE 'Asia/Jakarta', 'YY');
  END IF;

  v_short := public.unit_short_code(v_unit);
  v_prefix := 'PSB-' || v_short || '-' || v_yy || '-';

  IF to_regclass('public.psb_pendaftaran') IS NOT NULL THEN
    SELECT coalesce(max(substring(no_registrasi FROM length(v_prefix) + 1)::integer), 0)
    INTO v_existing_max
    FROM public.psb_pendaftaran
    WHERE no_registrasi LIKE v_prefix || '%'
      AND substring(no_registrasi FROM length(v_prefix) + 1) ~ '^[0-9]+$';
  END IF;

  INSERT INTO public.psb_registrasi_counters (kode_unit, tahun_2digit, last_seq, updated_at)
  VALUES (v_unit, v_yy, v_existing_max + 1, now())
  ON CONFLICT (kode_unit, tahun_2digit) DO UPDATE
    SET last_seq = GREATEST(public.psb_registrasi_counters.last_seq, v_existing_max) + 1,
        updated_at = now()
  RETURNING last_seq INTO v_next_seq;

  RETURN v_prefix || lpad(v_next_seq::text, 3, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_next_no_registrasi(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_next_no_registrasi(TEXT, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. RPC PUBLIK PSB PER UNIT (ATOMIC: INSERT + KURANGI sisa_kuota_promo)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_psb_pendaftaran_publik(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unit TEXT := lower(btrim(coalesce(p_payload ->> 'kode_unit', '')));
  v_tahun INTEGER := coalesce(NULLIF(regexp_replace(coalesce(p_payload ->> 'tahun_psb', ''), '[^0-9]', '', 'g'), '')::integer, EXTRACT(YEAR FROM CURRENT_DATE)::integer);
  v_yy TEXT := right(v_tahun::text, 2);
  v_nik TEXT := NULLIF(regexp_replace(coalesce(p_payload ->> 'nik', ''), '[^0-9]', '', 'g'), '');
  v_total_awal INTEGER;
  v_total_akhir INTEGER;
  v_dp_nominal INTEGER;
  v_nominal_keringanan INTEGER := GREATEST(0, coalesce(NULLIF(regexp_replace(coalesce(p_payload ->> 'nominal_keringanan', ''), '[^0-9-]', '', 'g'), '')::integer, 0));
  v_no_reg TEXT;
  v_id UUID := coalesce(NULLIF(p_payload ->> 'id', '')::uuid, gen_random_uuid());
  v_sisa_promo INTEGER := 0;
  v_row public.psb_pendaftaran%ROWTYPE;
BEGIN
  IF v_unit = '' THEN
    RAISE EXCEPTION 'Kode unit pendaftaran wajib dipilih.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.master_unit_asrama
    WHERE kode_unit = v_unit AND coalesce(aktif, true) = true
  ) THEN
    RAISE EXCEPTION 'Unit asrama "%" tidak valid atau sedang tidak aktif.', v_unit;
  END IF;

  IF v_nik IS NOT NULL AND length(v_nik) <> 16 THEN
    RAISE EXCEPTION 'NIK harus terdiri dari tepat 16 digit angka.';
  END IF;

  IF btrim(coalesce(p_payload ->> 'nama_lengkap', '')) = '' THEN
    RAISE EXCEPTION 'Nama lengkap calon santri wajib diisi.';
  END IF;

  IF btrim(coalesce(p_payload ->> 'no_wa_wali', '')) = '' THEN
    RAISE EXCEPTION 'Nomor WhatsApp wali wajib diisi.';
  END IF;

  -- Validasi nominal biaya & DP asli dari konfigurasi unit (tanpa default hardcode 850000 / 500000)
  v_total_awal := NULLIF(regexp_replace(coalesce(p_payload ->> 'total_biaya_awal', ''), '[^0-9]', '', 'g'), '')::integer;
  v_total_akhir := NULLIF(regexp_replace(coalesce(p_payload ->> 'total_biaya_akhir', ''), '[^0-9]', '', 'g'), '')::integer;
  v_dp_nominal := NULLIF(regexp_replace(coalesce(p_payload ->> 'dp_nominal', ''), '[^0-9]', '', 'g'), '')::integer;

  IF v_total_awal IS NULL OR v_total_awal <= 0 THEN
    RAISE EXCEPTION 'Nominal total_biaya_awal wajib diisi lebih dari 0 sesuai paket unit yang dipilih.';
  END IF;
  IF v_total_akhir IS NULL OR v_total_akhir <= 0 THEN
    v_total_akhir := GREATEST(0, v_total_awal - v_nominal_keringanan);
  END IF;
  IF v_dp_nominal IS NULL OR v_dp_nominal < 0 THEN
    RAISE EXCEPTION 'Nominal dp_nominal wajib diisi dengan angka yang valid.';
  END IF;

  -- 1. Generate no_registrasi atomic per unit (PSB-IP-YY-xxx / PSB-AB-YY-xxx / PSB-AZ-YY-xxx)
  v_no_reg := public.generate_next_no_registrasi(v_unit, v_yy);

  -- 2. Kurangi sisa_kuota_promo secara atomic (minimal 0) khusus unit tersebut
  IF to_regclass('public.pengaturan_aplikasi') IS NOT NULL THEN
    UPDATE public.pengaturan_aplikasi
    SET sisa_kuota_promo = GREATEST(0, coalesce(sisa_kuota_promo, 0) - 1)
    WHERE kode_unit = v_unit
    RETURNING sisa_kuota_promo INTO v_sisa_promo;
  END IF;

  -- 3. Simpan ke psb_pendaftaran
  INSERT INTO public.psb_pendaftaran (
    id, kode_unit, no_registrasi, tahun_psb, status, paket, kamar_rencana,
    rencana_tgl_masuk, nama_lengkap, nik, jk, tempat_lahir, tgl_lahir,
    jenjang_pendidikan, nama_ayah, nama_ibu, nama_wali, no_wa_wali,
    alamat_jalan, desa, kecamatan, kabupaten, provinsi, kode_pos,
    dapat_promo_pangkal, total_biaya_awal, nominal_keringanan, catatan_keringanan,
    total_biaya_akhir, dp_nominal, dp_terbayar, pelunasan_terbayar,
    bukti_dp_url, metode_dp, catatan_wali, setuju_ketentuan
  )
  VALUES (
    v_id,
    v_unit,
    v_no_reg,
    v_tahun,
    'menunggu_verifikasi',
    coalesce(NULLIF(btrim(p_payload ->> 'paket'), ''), 'reguler'),
    coalesce(p_payload ->> 'kamar_rencana', ''),
    NULLIF(p_payload ->> 'rencana_tgl_masuk', '')::date,
    btrim(p_payload ->> 'nama_lengkap'),
    v_nik,
    coalesce(NULLIF(p_payload ->> 'jk', ''), 'L'),
    coalesce(p_payload ->> 'tempat_lahir', ''),
    NULLIF(p_payload ->> 'tgl_lahir', '')::date,
    coalesce(NULLIF(p_payload ->> 'jenjang_pendidikan', ''), 'MTs / SMP'),
    coalesce(p_payload ->> 'nama_ayah', ''),
    coalesce(p_payload ->> 'nama_ibu', ''),
    coalesce(NULLIF(p_payload ->> 'nama_wali', ''), btrim(p_payload ->> 'nama_lengkap')),
    btrim(p_payload ->> 'no_wa_wali'),
    coalesce(p_payload ->> 'alamat_jalan', ''),
    coalesce(p_payload ->> 'desa', ''),
    coalesce(p_payload ->> 'kecamatan', ''),
    coalesce(p_payload ->> 'kabupaten', ''),
    coalesce(p_payload ->> 'provinsi', ''),
    coalesce(p_payload ->> 'kode_pos', ''),
    coalesce((p_payload ->> 'dapat_promo_pangkal')::boolean, true),
    v_total_awal,
    v_nominal_keringanan,
    coalesce(p_payload ->> 'catatan_keringanan', ''),
    v_total_akhir,
    v_dp_nominal,
    0,
    0,
    coalesce(p_payload ->> 'bukti_dp_url', ''),
    coalesce(NULLIF(p_payload ->> 'metode_dp', ''), 'transfer'),
    coalesce(p_payload ->> 'catatan_wali', ''),
    coalesce((p_payload ->> 'setuju_ketentuan')::boolean, true)
  )
  RETURNING * INTO v_row;

  -- 4. Sinkronkan juga ke pendaftar_online
  IF to_regclass('public.pendaftar_online') IS NOT NULL THEN
    INSERT INTO public.pendaftar_online (
      id, kode_unit, no_registrasi, tahun_psb, status, paket, kamar_rencana,
      rencana_tgl_masuk, nama_lengkap, nik, jk, tempat_lahir, tgl_lahir,
      jenjang_pendidikan, nama_ayah, nama_ibu, nama_wali, no_wa_wali,
      alamat_jalan, desa, kecamatan, kabupaten, provinsi, kode_pos,
      dapat_promo_pangkal, total_biaya_awal, nominal_keringanan,
      total_biaya_akhir, dp_nominal, dp_terbayar, bukti_dp_url, catatan_wali
    )
    VALUES (
      v_row.id, v_row.kode_unit, v_row.no_registrasi, v_row.tahun_psb, v_row.status,
      v_row.paket, v_row.kamar_rencana, v_row.rencana_tgl_masuk, v_row.nama_lengkap,
      v_row.nik, v_row.jk, v_row.tempat_lahir, v_row.tgl_lahir, v_row.jenjang_pendidikan,
      v_row.nama_ayah, v_row.nama_ibu, v_row.nama_wali, v_row.no_wa_wali,
      v_row.alamat_jalan, v_row.desa, v_row.kecamatan, v_row.kabupaten,
      v_row.provinsi, v_row.kode_pos, v_row.dapat_promo_pangkal, v_row.total_biaya_awal,
      v_row.nominal_keringanan, v_row.total_biaya_akhir, v_row.dp_nominal,
      v_row.dp_terbayar, v_row.bukti_dp_url, v_row.catatan_wali
    )
    ON CONFLICT (no_registrasi) DO NOTHING;
  END IF;

  RETURN to_jsonb(v_row) || jsonb_build_object('sisa_kuota_promo_terbaru', coalesce(v_sisa_promo, 0));
END;
$$;

REVOKE ALL ON FUNCTION public.submit_psb_pendaftaran_publik(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_psb_pendaftaran_publik(JSONB) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. PERBARUI VIEW v_santri_aman & v_pengurus_aman (TERISOLASI PER UNIT)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.santri') IS NOT NULL THEN
    EXECUTE $view$
      CREATE OR REPLACE VIEW public.v_santri_aman
      WITH (security_invoker = false)
      AS
      SELECT
        s.id,
        s.nis,
        s.tgl_masuk,
        s.nama_lengkap,
        s.kamar,
        s.tarif_syahriyah,
        s.nisn,
        CASE WHEN public.is_sekretaris_emis_atau_pimpinan() THEN s.nik ELSE public.mask_identity_number(s.nik) END AS nik,
        CASE WHEN public.is_sekretaris_emis_atau_pimpinan() THEN s.no_kk ELSE public.mask_identity_number(s.no_kk) END AS no_kk,
        s.tempat_lahir,
        s.tgl_lahir,
        s.jk,
        s.hobi,
        s.cita_cita,
        s.status_ayah,
        s.nama_ayah,
        CASE WHEN public.is_sekretaris_emis_atau_pimpinan() THEN s.nik_ayah ELSE public.mask_identity_number(s.nik_ayah) END AS nik_ayah,
        s.pendidikan_ayah,
        s.pekerjaan_ayah,
        s.penghasilan_ayah,
        s.no_wa_ayah,
        s.status_ibu,
        s.nama_ibu,
        CASE WHEN public.is_sekretaris_emis_atau_pimpinan() THEN s.nik_ibu ELSE public.mask_identity_number(s.nik_ibu) END AS nik_ibu,
        s.pendidikan_ibu,
        s.pekerjaan_ibu,
        s.penghasilan_ibu,
        s.no_wa_ibu,
        s.nama_wali,
        CASE WHEN public.is_sekretaris_emis_atau_pimpinan() THEN s.nik_wali ELSE public.mask_identity_number(s.nik_wali) END AS nik_wali,
        s.pendidikan_wali,
        s.pekerjaan_wali,
        s.no_wa_wali,
        s.alamat_jalan,
        s.rt,
        s.rw,
        s.desa,
        s.kecamatan,
        s.kabupaten,
        s.provinsi,
        s.kode_pos,
        s.status,
        s.foto_url,
        s.unit_asrama,
        s.paket_pendaftaran,
        s.nominal_pendaftaran,
        s.catatan_keringanan,
        s.created_at,
        s.kode_unit_asrama
      FROM public.santri s
      WHERE public.can_access_unit(s.kode_unit_asrama);
    $view$;
    GRANT SELECT ON public.v_santri_aman TO authenticated;
  END IF;

  IF to_regclass('public.pengurus') IS NOT NULL THEN
    EXECUTE $view$
      CREATE OR REPLACE VIEW public.v_pengurus_aman
      WITH (security_invoker = false)
      AS
      SELECT
        p.id,
        p.nama_lengkap,
        p.no_wa,
        p.alamat,
        p.foto_url,
        p.ttd_url,
        CASE
          WHEN public.is_pimpinan_atau_bendahara() THEN p.nominal_bisyaroh
          ELSE NULL
        END AS nominal_bisyaroh,
        p.status,
        p.masa_khidmat,
        p.catatan,
        p.username,
        p.role,
        p.allowed_modules,
        p.auth_user_id,
        p.must_change_password,
        p.last_login_at,
        p.created_at,
        p.kode_unit_asrama
      FROM public.pengurus p
      WHERE public.can_access_unit(p.kode_unit_asrama)
         OR p.auth_user_id = auth.uid();
    $view$;
    GRANT SELECT ON public.v_pengurus_aman TO authenticated;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 8. KEBIJAKAN ROW LEVEL SECURITY (RLS) KETAT PER kode_unit / kode_unit_asrama
-- ----------------------------------------------------------------------------
-- Lock global counter tables (hanya boleh diakses lewat RPC SECURITY DEFINER)
ALTER TABLE public.global_nis_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.psb_registrasi_counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS global_nis_counters_deny ON public.global_nis_counters;
DROP POLICY IF EXISTS psb_registrasi_counters_deny ON public.psb_registrasi_counters;

-- Macro RLS ketat untuk tabel utama yang menggunakan kode_unit_asrama
DO $$
BEGIN
  IF to_regclass('public.santri') IS NOT NULL THEN
    ALTER TABLE public.santri ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS unit_isolation_santri_select ON public.santri;
    DROP POLICY IF EXISTS unit_isolation_santri_insert ON public.santri;
    DROP POLICY IF EXISTS unit_isolation_santri_update ON public.santri;
    DROP POLICY IF EXISTS unit_isolation_santri_delete ON public.santri;

    CREATE POLICY unit_isolation_santri_select ON public.santri
      FOR SELECT TO authenticated
      USING (public.can_access_unit(kode_unit_asrama));
    CREATE POLICY unit_isolation_santri_insert ON public.santri
      FOR INSERT TO authenticated
      WITH CHECK (public.can_access_unit(kode_unit_asrama));
    CREATE POLICY unit_isolation_santri_update ON public.santri
      FOR UPDATE TO authenticated
      USING (public.can_access_unit(kode_unit_asrama))
      WITH CHECK (public.can_access_unit(kode_unit_asrama));
    CREATE POLICY unit_isolation_santri_delete ON public.santri
      FOR DELETE TO authenticated
      USING (public.can_access_unit(kode_unit_asrama));
  END IF;

  IF to_regclass('public.pengurus') IS NOT NULL THEN
    ALTER TABLE public.pengurus ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS pengurus_select_active ON public.pengurus;
    DROP POLICY IF EXISTS pengurus_write_admin ON public.pengurus;
    DROP POLICY IF EXISTS unit_isolation_pengurus_select ON public.pengurus;
    DROP POLICY IF EXISTS unit_isolation_pengurus_insert ON public.pengurus;
    DROP POLICY IF EXISTS unit_isolation_pengurus_update ON public.pengurus;
    DROP POLICY IF EXISTS unit_isolation_pengurus_delete ON public.pengurus;

    CREATE POLICY unit_isolation_pengurus_select ON public.pengurus
      FOR SELECT TO authenticated
      USING (public.can_access_unit(kode_unit_asrama) OR auth_user_id = auth.uid());
    CREATE POLICY unit_isolation_pengurus_insert ON public.pengurus
      FOR INSERT TO authenticated
      WITH CHECK (public.can_access_unit(kode_unit_asrama) AND public.is_admin_atau_sekretaris());
    CREATE POLICY unit_isolation_pengurus_update ON public.pengurus
      FOR UPDATE TO authenticated
      USING (public.can_access_unit(kode_unit_asrama) AND (public.is_admin_atau_sekretaris() OR auth_user_id = auth.uid()))
      WITH CHECK (public.can_access_unit(kode_unit_asrama));
    CREATE POLICY unit_isolation_pengurus_delete ON public.pengurus
      FOR DELETE TO authenticated
      USING (public.can_access_unit(kode_unit_asrama) AND public.is_admin_atau_sekretaris());
  END IF;
END $$;

-- RLS ketat untuk pengaturan_aplikasi (baca publik info PSB, tulis khusus unitnya/super admin)
DO $$
BEGIN
  IF to_regclass('public.pengaturan_aplikasi') IS NOT NULL THEN
    ALTER TABLE public.pengaturan_aplikasi ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS pengaturan_aplikasi_public_select ON public.pengaturan_aplikasi;
    DROP POLICY IF EXISTS pengaturan_aplikasi_admin_write ON public.pengaturan_aplikasi;
    DROP POLICY IF EXISTS unit_isolation_pengaturan_select ON public.pengaturan_aplikasi;
    DROP POLICY IF EXISTS unit_isolation_pengaturan_insert ON public.pengaturan_aplikasi;
    DROP POLICY IF EXISTS unit_isolation_pengaturan_update ON public.pengaturan_aplikasi;
    DROP POLICY IF EXISTS unit_isolation_pengaturan_delete ON public.pengaturan_aplikasi;

    CREATE POLICY unit_isolation_pengaturan_select ON public.pengaturan_aplikasi
      FOR SELECT TO anon, authenticated
      USING (
        auth.uid() IS NULL
        OR public.can_access_unit(kode_unit)
      );
    CREATE POLICY unit_isolation_pengaturan_insert ON public.pengaturan_aplikasi
      FOR INSERT TO authenticated
      WITH CHECK (public.can_access_unit(kode_unit) AND public.has_module_access('pengaturan', ARRAY['pengasuh','kepala pondok']));
    CREATE POLICY unit_isolation_pengaturan_update ON public.pengaturan_aplikasi
      FOR UPDATE TO authenticated
      USING (public.can_access_unit(kode_unit) AND public.has_module_access('pengaturan', ARRAY['pengasuh','kepala pondok']))
      WITH CHECK (public.can_access_unit(kode_unit));
    CREATE POLICY unit_isolation_pengaturan_delete ON public.pengaturan_aplikasi
      FOR DELETE TO authenticated
      USING (public.is_super_admin());
  END IF;
END $$;

-- RLS ketat untuk psb_pendaftaran & pendaftar_online
DO $$
BEGIN
  IF to_regclass('public.psb_pendaftaran') IS NOT NULL THEN
    ALTER TABLE public.psb_pendaftaran ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS psb_pendaftaran_public_select ON public.psb_pendaftaran;
    DROP POLICY IF EXISTS psb_pendaftaran_public_insert ON public.psb_pendaftaran;
    DROP POLICY IF EXISTS psb_pendaftaran_internal_update ON public.psb_pendaftaran;
    DROP POLICY IF EXISTS psb_pendaftaran_internal_delete ON public.psb_pendaftaran;
    DROP POLICY IF EXISTS unit_isolation_psb_select ON public.psb_pendaftaran;
    DROP POLICY IF EXISTS unit_isolation_psb_insert ON public.psb_pendaftaran;
    DROP POLICY IF EXISTS unit_isolation_psb_update ON public.psb_pendaftaran;
    DROP POLICY IF EXISTS unit_isolation_psb_delete ON public.psb_pendaftaran;

    CREATE POLICY unit_isolation_psb_select ON public.psb_pendaftaran
      FOR SELECT TO authenticated
      USING (public.can_access_unit(kode_unit));
    CREATE POLICY unit_isolation_psb_insert ON public.psb_pendaftaran
      FOR INSERT TO authenticated
      WITH CHECK (public.can_access_unit(kode_unit));
    CREATE POLICY unit_isolation_psb_update ON public.psb_pendaftaran
      FOR UPDATE TO authenticated
      USING (public.can_access_unit(kode_unit))
      WITH CHECK (public.can_access_unit(kode_unit));
    CREATE POLICY unit_isolation_psb_delete ON public.psb_pendaftaran
      FOR DELETE TO authenticated
      USING (public.can_access_unit(kode_unit));
  END IF;

  IF to_regclass('public.pendaftar_online') IS NOT NULL THEN
    ALTER TABLE public.pendaftar_online ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS unit_isolation_pendaftar_online_select ON public.pendaftar_online;
    DROP POLICY IF EXISTS unit_isolation_pendaftar_online_insert ON public.pendaftar_online;
    DROP POLICY IF EXISTS unit_isolation_pendaftar_online_update ON public.pendaftar_online;
    DROP POLICY IF EXISTS unit_isolation_pendaftar_online_delete ON public.pendaftar_online;

    CREATE POLICY unit_isolation_pendaftar_online_select ON public.pendaftar_online
      FOR SELECT TO authenticated
      USING (public.can_access_unit(kode_unit));
    CREATE POLICY unit_isolation_pendaftar_online_insert ON public.pendaftar_online
      FOR INSERT TO authenticated
      WITH CHECK (public.can_access_unit(kode_unit));
    CREATE POLICY unit_isolation_pendaftar_online_update ON public.pendaftar_online
      FOR UPDATE TO authenticated
      USING (public.can_access_unit(kode_unit))
      WITH CHECK (public.can_access_unit(kode_unit));
    CREATE POLICY unit_isolation_pendaftar_online_delete ON public.pendaftar_online
      FOR DELETE TO authenticated
      USING (public.can_access_unit(kode_unit));
  END IF;
END $$;

-- RLS ketat seragam untuk seluruh tabel operasional berbasis kode_unit
DO $$
DECLARE
  tbl TEXT;
  op_tables TEXT[] := ARRAY[
    'pengurus_jabatan',
    'kamar',
    'izin_pulang',
    'absen_jamaah',
    'santri_sakit',
    'keamanan_pelanggaran',
    'keamanan_sita_barang',
    'keamanan_master_pelanggaran',
    'poskestren_obat',
    'poskestren_penyuluhan',
    'kebersihan_area',
    'kebersihan_jadwal',
    'koperasi_pengaturan',
    'koperasi_kulaan',
    'koperasi_tutup_kas',
    'koperasi_setoran_pondok',
    'dapur_buku_masak',
    'dapur_jualan_malam',
    'dapur_sesi_masak',
    'dapur_menu_jadwal',
    'dapur_absen_petugas',
    'dapur_kas',
    'sarpras_inventaris',
    'sarpras_laporan',
    'laundry_jadwal_kamar',
    'laundry_catatan',
    'kegiatan_agenda',
    'kegiatan_format_template',
    'kalender_agenda',
    'keuangan_transaksi',
    'pembayaran_santri_detail',
    'master_pembayaran',
    'master_pembayaran_riwayat',
    'master_divisi',
    'master_dompet',
    'master_pos_pembayaran'
  ];
BEGIN
  FOREACH tbl IN ARRAY op_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'unit_isolation_' || tbl || '_select', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'unit_isolation_' || tbl || '_insert', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'unit_isolation_' || tbl || '_update', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'unit_isolation_' || tbl || '_delete', tbl);

      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.can_access_unit(kode_unit))',
        'unit_isolation_' || tbl || '_select',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.can_access_unit(kode_unit))',
        'unit_isolation_' || tbl || '_insert',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.can_access_unit(kode_unit)) WITH CHECK (public.can_access_unit(kode_unit))',
        'unit_isolation_' || tbl || '_update',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.can_access_unit(kode_unit))',
        'unit_isolation_' || tbl || '_delete',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- Reload schema cache PostgREST agar kolom & RPC baru langsung terbaca
NOTIFY pgrst, 'reload schema';
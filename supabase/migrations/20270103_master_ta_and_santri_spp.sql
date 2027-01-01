-- ============================================================================
-- Migrasi Idempoten:
--   1. Kolom tipe_spp & catatan_keringanan pada tabel santri (Custom/Keringanan)
--   2. Kolom kode_ta pada psb_pendaftaran & pendaftar_online
--   3. Tabel global master_tahun_ajaran + RPC atomik set_tahun_ajaran_aktif
--      (satu saklar global untuk SIAP Kesantrian & SIAP Keuangan)
-- Aman dijalankan berulang di Supabase SQL Editor.
-- ============================================================================

-- 1. Tambah kolom tipe_spp & catatan_keringanan pada tabel santri
DO $$
BEGIN
  IF to_regclass('public.santri') IS NOT NULL THEN
    ALTER TABLE public.santri
      ADD COLUMN IF NOT EXISTS tipe_spp TEXT,
      ADD COLUMN IF NOT EXISTS catatan_keringanan TEXT;

    -- Backfill tipe_spp hanya untuk baris yang masih NULL agar tidak menimpa pilihan manual
    UPDATE public.santri
    SET tipe_spp = CASE
      WHEN upper(btrim(coalesce(kamar, ''))) = 'NDALEM' THEN 'ndalem'
      WHEN upper(coalesce(kamar, '')) LIKE '%VIP%'
        OR upper(coalesce(kamar, '')) LIKE '%FACHRIYAH%' THEN 'vip'
      ELSE 'reguler'
    END
    WHERE tipe_spp IS NULL;

    -- Pastikan constraint nilai tipe_spp aman & idempoten
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'santri_tipe_spp_check'
        AND conrelid = 'public.santri'::regclass
    ) THEN
      ALTER TABLE public.santri
        ADD CONSTRAINT santri_tipe_spp_check
        CHECK (tipe_spp IS NULL OR tipe_spp IN ('reguler', 'vip', 'ndalem', 'custom'));
    END IF;
  END IF;
END $$;

-- 2. Tambah kolom kode_ta pada psb_pendaftaran & pendaftar_online (data induk santri/kamar tidak terikat reset TA)
DO $$
BEGIN
  IF to_regclass('public.psb_pendaftaran') IS NOT NULL THEN
    ALTER TABLE public.psb_pendaftaran
      ADD COLUMN IF NOT EXISTS kode_ta TEXT;

    CREATE INDEX IF NOT EXISTS idx_psb_pendaftaran_unit_kode_ta
      ON public.psb_pendaftaran (kode_unit, kode_ta);
  END IF;

  IF to_regclass('public.pendaftar_online') IS NOT NULL THEN
    ALTER TABLE public.pendaftar_online
      ADD COLUMN IF NOT EXISTS kode_ta TEXT;
  END IF;

  IF to_regclass('public.pengaturan_aplikasi') IS NOT NULL THEN
    ALTER TABLE public.pengaturan_aplikasi
      ADD COLUMN IF NOT EXISTS sisa_kuota_promo INTEGER DEFAULT 25;
  END IF;
END $$;

-- 3. Tabel global master_tahun_ajaran (satu saklar lintas SIAP Kesantrian & SIAP Keuangan)
CREATE TABLE IF NOT EXISTS public.master_tahun_ajaran (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_ta TEXT NOT NULL UNIQUE,
  tanggal_mulai DATE NOT NULL,
  tanggal_selesai DATE NOT NULL,
  is_aktif BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'persiapan'
    CHECK (status IN ('persiapan', 'aktif', 'arsip')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT master_tahun_ajaran_date_check CHECK (tanggal_selesai > tanggal_mulai)
);

-- Pastikan maksimal hanya 1 baris Tahun Ajaran yang aktif secara global
CREATE UNIQUE INDEX IF NOT EXISTS uidx_master_tahun_ajaran_single_aktif
  ON public.master_tahun_ajaran (is_aktif)
  WHERE is_aktif = true;

-- RLS: baca publik/terautentikasi untuk saklar global, tulis hanya admin/pimpinan
ALTER TABLE public.master_tahun_ajaran ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  DROP POLICY IF EXISTS master_tahun_ajaran_select_all ON public.master_tahun_ajaran;
  DROP POLICY IF EXISTS master_tahun_ajaran_insert_admin ON public.master_tahun_ajaran;
  DROP POLICY IF EXISTS master_tahun_ajaran_update_admin ON public.master_tahun_ajaran;
  DROP POLICY IF EXISTS master_tahun_ajaran_delete_admin ON public.master_tahun_ajaran;
END $$;

CREATE POLICY master_tahun_ajaran_select_all
  ON public.master_tahun_ajaran
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY master_tahun_ajaran_insert_admin
  ON public.master_tahun_ajaran
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_super_admin()
    OR public.has_module_access('pengaturan', ARRAY['pengasuh', 'kepala pondok'])
  );

CREATE POLICY master_tahun_ajaran_update_admin
  ON public.master_tahun_ajaran
  FOR UPDATE
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.has_module_access('pengaturan', ARRAY['pengasuh', 'kepala pondok'])
  )
  WITH CHECK (
    public.is_super_admin()
    OR public.has_module_access('pengaturan', ARRAY['pengasuh', 'kepala pondok'])
  );

CREATE POLICY master_tahun_ajaran_delete_admin
  ON public.master_tahun_ajaran
  FOR DELETE
  TO authenticated
  USING (
    (public.is_super_admin() OR public.has_module_access('pengaturan', ARRAY['pengasuh', 'kepala pondok']))
    AND is_aktif = false
  );

-- 4. Seed awal dinamis berbasis tahun berjalan (tidak menimpa jika sudah ada TA aktif)
DO $$
DECLARE
  v_today DATE := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date;
  v_start_yr INTEGER := CASE
    WHEN EXTRACT(MONTH FROM v_today) >= 7 THEN EXTRACT(YEAR FROM v_today)::integer
    ELSE EXTRACT(YEAR FROM v_today)::integer - 1
  END;
  v_kode_aktif TEXT := v_start_yr::text || '/' || (v_start_yr + 1)::text;
  v_kode_next TEXT := (v_start_yr + 1)::text || '/' || (v_start_yr + 2)::text;
  v_has_active BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.master_tahun_ajaran WHERE is_aktif = true
  ) INTO v_has_active;

  INSERT INTO public.master_tahun_ajaran (kode_ta, tanggal_mulai, tanggal_selesai, is_aktif, status)
  VALUES (
    v_kode_aktif,
    make_date(v_start_yr, 7, 1),
    make_date(v_start_yr + 1, 6, 30),
    NOT v_has_active,
    CASE WHEN NOT v_has_active THEN 'aktif' ELSE 'persiapan' END
  )
  ON CONFLICT (kode_ta) DO NOTHING;

  INSERT INTO public.master_tahun_ajaran (kode_ta, tanggal_mulai, tanggal_selesai, is_aktif, status)
  VALUES (
    v_kode_next,
    make_date(v_start_yr + 1, 7, 1),
    make_date(v_start_yr + 2, 6, 30),
    false,
    'persiapan'
  )
  ON CONFLICT (kode_ta) DO NOTHING;
END $$;

-- 5. RPC atomik untuk mengaktifkan satu Tahun Ajaran global (tanpa mereset data santri/kamar)
CREATE OR REPLACE FUNCTION public.set_tahun_ajaran_aktif(p_kode_ta TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kode TEXT := btrim(coalesce(p_kode_ta, ''));
  v_row public.master_tahun_ajaran%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk mengubah Tahun Ajaran aktif.';
  END IF;

  IF NOT (
    public.is_super_admin()
    OR public.has_module_access('pengaturan', ARRAY['pengasuh', 'kepala pondok'])
  ) THEN
    RAISE EXCEPTION 'Hanya Pimpinan / Admin Pengaturan yang dapat mengganti Tahun Ajaran aktif.';
  END IF;

  IF v_kode = '' THEN
    RAISE EXCEPTION 'kode_ta wajib diisi.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.master_tahun_ajaran WHERE kode_ta = v_kode) THEN
    RAISE EXCEPTION 'Tahun Ajaran "%" tidak ditemukan di master_tahun_ajaran.', v_kode;
  END IF;

  -- Nonaktifkan TA aktif sebelumnya dan ubah status menjadi arsip
  UPDATE public.master_tahun_ajaran
  SET is_aktif = false,
      status = CASE WHEN status = 'aktif' THEN 'arsip' ELSE status END,
      updated_at = now()
  WHERE is_aktif = true
    AND kode_ta <> v_kode;

  -- Aktifkan TA target
  UPDATE public.master_tahun_ajaran
  SET is_aktif = true,
      status = 'aktif',
      updated_at = now()
  WHERE kode_ta = v_kode
  RETURNING * INTO v_row;

  -- Sinkronkan ke pengaturan_aplikasi.aturan_operasional.tahun_ajaran_aktif agar kompatibel dengan modul lama
  IF to_regclass('public.pengaturan_aplikasi') IS NOT NULL THEN
    UPDATE public.pengaturan_aplikasi
    SET aturan_operasional = jsonb_set(
      coalesce(aturan_operasional, '{}'::jsonb),
      '{tahun_ajaran_aktif}',
      to_jsonb(v_kode),
      true
    )
    WHERE aturan_operasional IS NOT NULL OR true;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.set_tahun_ajaran_aktif(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_tahun_ajaran_aktif(TEXT) TO authenticated;

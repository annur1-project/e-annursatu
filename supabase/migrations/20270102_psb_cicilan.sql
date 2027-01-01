-- ============================================================================
-- Migrasi Idempoten: Alur Cicilan / Pelunasan PSB per Unit (psb_cicilan)
-- Aman dijalankan berulang di Supabase SQL Editor.
-- Catatan:
--   - Isolasi ketat per kode_unit (induk_putra, al_burhany, az_zubaidah)
--   - Tidak pernah mengubah kolom dp_terbayar; cicilan terverifikasi selalu
--     ditambahkan ke kolom pelunasan_terbayar.
--   - Santri yang sudah diresmikan (diterima_aktif) ditolak di RPC cicilan PSB.
-- ============================================================================

-- 1. Pastikan kolom pelunasan_terbayar, tgl_lunas, no_kuitansi_lunas tersedia
DO $$
BEGIN
  IF to_regclass('public.psb_pendaftaran') IS NOT NULL THEN
    ALTER TABLE public.psb_pendaftaran
      ADD COLUMN IF NOT EXISTS pelunasan_terbayar BIGINT NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS tgl_lunas TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS no_kuitansi_lunas TEXT DEFAULT '';
  END IF;

  IF to_regclass('public.pendaftar_online') IS NOT NULL THEN
    ALTER TABLE public.pendaftar_online
      ADD COLUMN IF NOT EXISTS pelunasan_terbayar BIGINT NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS tgl_lunas TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS no_kuitansi_lunas TEXT DEFAULT '';
  END IF;
END $$;

-- 2. Tabel riwayat cicilan / pelunasan PSB
CREATE TABLE IF NOT EXISTS public.psb_cicilan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  psb_id UUID NOT NULL REFERENCES public.psb_pendaftaran(id) ON DELETE CASCADE,
  kode_unit TEXT NOT NULL,
  no_registrasi TEXT NOT NULL,
  nominal BIGINT NOT NULL CHECK (nominal > 0),
  bukti_url TEXT NOT NULL DEFAULT '',
  catatan_wali TEXT,
  catatan_admin TEXT,
  status TEXT NOT NULL DEFAULT 'menunggu_verifikasi'
    CHECK (status IN ('menunggu_verifikasi', 'terverifikasi', 'ditolak')),
  no_kuitansi TEXT,
  verified_at TIMESTAMPTZ,
  verified_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_psb_cicilan_psb_id
  ON public.psb_cicilan (psb_id);

CREATE INDEX IF NOT EXISTS idx_psb_cicilan_unit_status
  ON public.psb_cicilan (kode_unit, status);

CREATE INDEX IF NOT EXISTS idx_psb_cicilan_no_registrasi
  ON public.psb_cicilan (no_registrasi);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_psb_cicilan_no_kuitansi
  ON public.psb_cicilan (no_kuitansi)
  WHERE no_kuitansi IS NOT NULL AND btrim(no_kuitansi) <> '';

-- 3. RLS ketat per kode_unit (publik menggunakan RPC SECURITY DEFINER)
ALTER TABLE public.psb_cicilan ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  DROP POLICY IF EXISTS psb_cicilan_select_unit ON public.psb_cicilan;
  DROP POLICY IF EXISTS psb_cicilan_insert_unit ON public.psb_cicilan;
  DROP POLICY IF EXISTS psb_cicilan_update_unit ON public.psb_cicilan;
  DROP POLICY IF EXISTS psb_cicilan_delete_unit ON public.psb_cicilan;
END $$;

CREATE POLICY psb_cicilan_select_unit
  ON public.psb_cicilan
  FOR SELECT
  TO authenticated
  USING (public.can_access_unit(kode_unit));

CREATE POLICY psb_cicilan_insert_unit
  ON public.psb_cicilan
  FOR INSERT
  TO authenticated
  WITH CHECK (public.can_access_unit(kode_unit));

CREATE POLICY psb_cicilan_update_unit
  ON public.psb_cicilan
  FOR UPDATE
  TO authenticated
  USING (public.can_access_unit(kode_unit))
  WITH CHECK (public.can_access_unit(kode_unit));

CREATE POLICY psb_cicilan_delete_unit
  ON public.psb_cicilan
  FOR DELETE
  TO authenticated
  USING (public.can_access_unit(kode_unit));

-- 4. Helper normalisasi nomor WA agar pencocokan 08... / 628... / 8... konsisten
CREATE OR REPLACE FUNCTION public.normalize_wa_psb(p_raw TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g') = '' THEN ''
    WHEN left(regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g'), 2) = '62'
      THEN '0' || substring(regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g') FROM 3)
    WHEN left(regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g'), 1) = '8'
      THEN '0' || regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g')
    ELSE regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g')
  END;
$$;

-- 5. RPC Publik: Ambil riwayat cicilan wali santri secara aman berdasarkan WA
CREATE OR REPLACE FUNCTION public.get_psb_cicilan_publik(
  p_no_wa_wali TEXT,
  p_no_registrasi TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wa TEXT := public.normalize_wa_psb(p_no_wa_wali);
  v_reg TEXT := upper(btrim(coalesce(p_no_registrasi, '')));
  v_result JSONB;
BEGIN
  IF length(v_wa) < 8 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM public.psb_cicilan c
  INNER JOIN public.psb_pendaftaran p ON p.id = c.psb_id
  WHERE public.normalize_wa_psb(p.no_wa_wali) = v_wa
    AND c.kode_unit = p.kode_unit
    AND (v_reg = '' OR upper(btrim(p.no_registrasi)) = v_reg);

  RETURN coalesce(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_psb_cicilan_publik(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_psb_cicilan_publik(TEXT, TEXT) TO anon, authenticated;

-- 6. RPC Publik: Wali santri mengirim bukti cicilan / pelunasan PSB
CREATE OR REPLACE FUNCTION public.submit_psb_cicilan_publik(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_psb_id_text TEXT := btrim(coalesce(p_payload ->> 'psb_id', ''));
  v_psb_id UUID;
  v_no_reg TEXT := upper(btrim(coalesce(p_payload ->> 'no_registrasi', '')));
  v_kode_unit TEXT := lower(btrim(coalesce(p_payload ->> 'kode_unit', '')));
  v_wa_input TEXT := public.normalize_wa_psb(p_payload ->> 'no_wa_wali');
  v_nominal_raw TEXT := regexp_replace(coalesce(p_payload ->> 'nominal', ''), '[^0-9]', '', 'g');
  v_nominal BIGINT;
  v_bukti_url TEXT := btrim(coalesce(p_payload ->> 'bukti_url', ''));
  v_catatan_wali TEXT := NULLIF(btrim(coalesce(p_payload ->> 'catatan_wali', '')), '');
  v_psb public.psb_pendaftaran%ROWTYPE;
  v_sisa BIGINT;
  v_row public.psb_cicilan%ROWTYPE;
BEGIN
  IF v_psb_id_text <> '' THEN
    v_psb_id := v_psb_id_text::uuid;
  END IF;

  IF v_psb_id IS NULL AND v_no_reg = '' THEN
    RAISE EXCEPTION 'Identitas pendaftar (psb_id atau no_registrasi) wajib diisi.';
  END IF;

  IF length(v_wa_input) < 8 THEN
    RAISE EXCEPTION 'Nomor WhatsApp wali wajib diisi untuk verifikasi kepemilikan pendaftaran.';
  END IF;

  IF v_nominal_raw = '' THEN
    RAISE EXCEPTION 'Nominal cicilan wajib diisi.';
  END IF;
  v_nominal := v_nominal_raw::bigint;
  IF v_nominal <= 0 THEN
    RAISE EXCEPTION 'Nominal cicilan harus lebih besar dari Rp 0.';
  END IF;

  IF v_bukti_url = '' THEN
    RAISE EXCEPTION 'Bukti transfer cicilan wajib diunggah.';
  END IF;

  SELECT *
  INTO v_psb
  FROM public.psb_pendaftaran
  WHERE (v_psb_id IS NOT NULL AND id = v_psb_id)
     OR (v_psb_id IS NULL AND upper(btrim(no_registrasi)) = v_no_reg)
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pendaftaran PSB tidak ditemukan.';
  END IF;

  IF public.normalize_wa_psb(v_psb.no_wa_wali) <> v_wa_input THEN
    RAISE EXCEPTION 'Nomor WhatsApp wali tidak sesuai dengan data pendaftaran.';
  END IF;

  IF v_kode_unit <> '' AND lower(btrim(v_psb.kode_unit)) <> v_kode_unit THEN
    RAISE EXCEPTION 'Unit asrama tidak sesuai dengan data pendaftaran.';
  END IF;

  IF v_psb.status = 'diterima_aktif' THEN
    RAISE EXCEPTION 'Santri sudah resmi aktif. Pembayaran sisa tagihan dilakukan melalui Loket / Tunggakan Aplikasi Keuangan.';
  END IF;

  IF v_psb.status <> 'dp_terverifikasi' THEN
    RAISE EXCEPTION 'Cicilan PSB hanya dapat diajukan untuk pendaftar berstatus DP Terverifikasi.';
  END IF;

  v_sisa := GREATEST(
    0::bigint,
    coalesce(v_psb.total_biaya_akhir, 0)::bigint
    - coalesce(v_psb.dp_terbayar, 0)::bigint
    - coalesce(v_psb.pelunasan_terbayar, 0)::bigint
  );

  IF v_sisa <= 0 THEN
    RAISE EXCEPTION 'Tagihan pendaftaran sudah lunas.';
  END IF;

  IF v_nominal > v_sisa THEN
    RAISE EXCEPTION 'Nominal cicilan (Rp %) melebihi sisa tagihan saat ini (Rp %).', v_nominal, v_sisa;
  END IF;

  INSERT INTO public.psb_cicilan (
    psb_id,
    kode_unit,
    no_registrasi,
    nominal,
    bukti_url,
    catatan_wali,
    status
  )
  VALUES (
    v_psb.id,
    v_psb.kode_unit,
    v_psb.no_registrasi,
    v_nominal,
    v_bukti_url,
    v_catatan_wali,
    'menunggu_verifikasi'
  )
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_psb_cicilan_publik(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_psb_cicilan_publik(JSONB) TO anon, authenticated;

-- 7. RPC Admin Unit: Verifikasi / Tolak cicilan PSB secara atomik
CREATE OR REPLACE FUNCTION public.verifikasi_psb_cicilan(
  p_cicilan_id UUID,
  p_aksi TEXT DEFAULT 'terverifikasi',
  p_verified_by TEXT DEFAULT '',
  p_catatan_admin TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_aksi TEXT := lower(btrim(coalesce(p_aksi, 'terverifikasi')));
  v_verified_by TEXT := NULLIF(btrim(coalesce(p_verified_by, '')), '');
  v_catatan_admin TEXT := NULLIF(btrim(coalesce(p_catatan_admin, '')), '');
  v_cicilan public.psb_cicilan%ROWTYPE;
  v_cicilan_updated public.psb_cicilan%ROWTYPE;
  v_psb public.psb_pendaftaran%ROWTYPE;
  v_psb_updated public.psb_pendaftaran%ROWTYPE;
  v_sisa_sebelum BIGINT;
  v_pelunasan_baru BIGINT;
  v_sisa_baru BIGINT;
  v_status_baru TEXT;
  v_tgl_lunas_baru TIMESTAMPTZ;
  v_kwt_lunas_baru TEXT;
  v_yymmdd TEXT;
  v_prefix TEXT;
  v_max_seq INTEGER := 0;
  v_no_kuitansi TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk memverifikasi cicilan PSB.';
  END IF;

  IF v_aksi NOT IN ('terverifikasi', 'ditolak') THEN
    RAISE EXCEPTION 'Aksi verifikasi tidak valid. Gunakan terverifikasi atau ditolak.';
  END IF;

  SELECT *
  INTO v_cicilan
  FROM public.psb_cicilan
  WHERE id = p_cicilan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data cicilan PSB tidak ditemukan.';
  END IF;

  IF NOT public.can_access_unit(v_cicilan.kode_unit) THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses untuk memverifikasi cicilan unit "%".', v_cicilan.kode_unit;
  END IF;

  IF v_cicilan.status <> 'menunggu_verifikasi' THEN
    RAISE EXCEPTION 'Cicilan ini sudah diproses sebelumnya dengan status "%".', v_cicilan.status;
  END IF;

  SELECT *
  INTO v_psb
  FROM public.psb_pendaftaran
  WHERE id = v_cicilan.psb_id
    AND kode_unit = v_cicilan.kode_unit
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pendaftar PSB induk tidak ditemukan pada unit yang sama.';
  END IF;

  IF v_aksi = 'ditolak' THEN
    UPDATE public.psb_cicilan
    SET status = 'ditolak',
        catatan_admin = v_catatan_admin,
        verified_at = now(),
        verified_by = coalesce(v_verified_by, 'Admin Unit')
    WHERE id = v_cicilan.id
    RETURNING * INTO v_cicilan_updated;

    v_sisa_baru := GREATEST(
      0::bigint,
      coalesce(v_psb.total_biaya_akhir, 0)::bigint
      - coalesce(v_psb.dp_terbayar, 0)::bigint
      - coalesce(v_psb.pelunasan_terbayar, 0)::bigint
    );

    RETURN jsonb_build_object(
      'cicilan', to_jsonb(v_cicilan_updated),
      'pendaftaran', to_jsonb(v_psb),
      'sisa_tagihan', v_sisa_baru
    );
  END IF;

  -- Validasi untuk verifikasi diterima
  IF v_psb.status = 'diterima_aktif' THEN
    RAISE EXCEPTION 'Santri sudah resmi aktif. Catat pembayaran lanjutan melalui Loket / Tunggakan Aplikasi Keuangan.';
  END IF;

  IF v_psb.status <> 'dp_terverifikasi' THEN
    RAISE EXCEPTION 'Verifikasi cicilan hanya dapat dilakukan pada pendaftar berstatus DP Terverifikasi.';
  END IF;

  v_sisa_sebelum := GREATEST(
    0::bigint,
    coalesce(v_psb.total_biaya_akhir, 0)::bigint
    - coalesce(v_psb.dp_terbayar, 0)::bigint
    - coalesce(v_psb.pelunasan_terbayar, 0)::bigint
  );

  IF v_cicilan.nominal > v_sisa_sebelum THEN
    RAISE EXCEPTION 'Nominal cicilan (Rp %) melebihi sisa tagihan terbaru (Rp %).', v_cicilan.nominal, v_sisa_sebelum;
  END IF;

  -- Buat nomor kuitansi otomatis: KWT-PSBC-YYMMDD-XXX (aman dari tabrakan paralel)
  v_yymmdd := to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta', 'YYMMDD');
  v_prefix := 'KWT-PSBC-' || v_yymmdd || '-';
  PERFORM pg_advisory_xact_lock(hashtext('psb_cicilan_kwt:' || v_yymmdd));

  SELECT coalesce(max(substring(no_kuitansi FROM length(v_prefix) + 1)::integer), 0)
  INTO v_max_seq
  FROM public.psb_cicilan
  WHERE no_kuitansi LIKE v_prefix || '%'
    AND substring(no_kuitansi FROM length(v_prefix) + 1) ~ '^[0-9]+$';

  v_no_kuitansi := v_prefix || lpad((v_max_seq + 1)::text, 3, '0');

  -- Update status cicilan
  UPDATE public.psb_cicilan
  SET status = 'terverifikasi',
      no_kuitansi = v_no_kuitansi,
      catatan_admin = v_catatan_admin,
      verified_at = now(),
      verified_by = coalesce(v_verified_by, 'Admin Unit')
  WHERE id = v_cicilan.id
  RETURNING * INTO v_cicilan_updated;

  -- Tambahkan ke pelunasan_terbayar TANPA menyentuh dp_terbayar
  v_pelunasan_baru := coalesce(v_psb.pelunasan_terbayar, 0)::bigint + v_cicilan.nominal;
  v_sisa_baru := GREATEST(
    0::bigint,
    coalesce(v_psb.total_biaya_akhir, 0)::bigint
    - coalesce(v_psb.dp_terbayar, 0)::bigint
    - v_pelunasan_baru
  );

  IF v_sisa_baru = 0 THEN
    v_status_baru := 'lunas_menunggu_kedatangan';
    v_tgl_lunas_baru := coalesce(v_psb.tgl_lunas, now());
    v_kwt_lunas_baru := v_no_kuitansi;
  ELSE
    v_status_baru := v_psb.status;
    v_tgl_lunas_baru := v_psb.tgl_lunas;
    v_kwt_lunas_baru := coalesce(v_psb.no_kuitansi_lunas, '');
  END IF;

  UPDATE public.psb_pendaftaran
  SET pelunasan_terbayar = v_pelunasan_baru,
      status = v_status_baru,
      tgl_lunas = v_tgl_lunas_baru,
      no_kuitansi_lunas = v_kwt_lunas_baru,
      updated_at = now()
  WHERE id = v_psb.id
    AND kode_unit = v_psb.kode_unit
  RETURNING * INTO v_psb_updated;

  -- Sinkronkan ke tabel kompatibilitas pendaftar_online jika tersedia
  IF to_regclass('public.pendaftar_online') IS NOT NULL THEN
    UPDATE public.pendaftar_online
    SET pelunasan_terbayar = v_pelunasan_baru,
        status = v_status_baru,
        tgl_lunas = v_tgl_lunas_baru,
        no_kuitansi_lunas = v_kwt_lunas_baru
    WHERE no_registrasi = v_psb.no_registrasi
      AND kode_unit = v_psb.kode_unit;
  END IF;

  RETURN jsonb_build_object(
    'cicilan', to_jsonb(v_cicilan_updated),
    'pendaftaran', to_jsonb(v_psb_updated),
    'sisa_tagihan', v_sisa_baru
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verifikasi_psb_cicilan(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verifikasi_psb_cicilan(UUID, TEXT, TEXT, TEXT) TO authenticated;

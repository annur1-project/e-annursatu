-- ============================================================================
-- Migrasi Idempoten: Perbaikan Nominal Biaya PSB & Hapus Default 850000/500000
-- Jalankan langsung di Supabase SQL Editor (aman dijalankan berulang).
-- ============================================================================

-- 1. Hapus default lama 850000 / 500000 pada tabel psb_pendaftaran & pendaftar_online
DO $$
BEGIN
  IF to_regclass('public.psb_pendaftaran') IS NOT NULL THEN
    ALTER TABLE public.psb_pendaftaran
      ALTER COLUMN total_biaya_awal SET DEFAULT 0,
      ALTER COLUMN total_biaya_akhir SET DEFAULT 0,
      ALTER COLUMN dp_nominal SET DEFAULT 0;
  END IF;

  IF to_regclass('public.pendaftar_online') IS NOT NULL THEN
    ALTER TABLE public.pendaftar_online
      ALTER COLUMN total_biaya_awal SET DEFAULT 0,
      ALTER COLUMN total_biaya_akhir SET DEFAULT 0,
      ALTER COLUMN dp_nominal SET DEFAULT 0;
  END IF;
END $$;

-- 2. Pastikan fungsi generate_next_no_registrasi selalu berawalan kode unit
--    (PSB-IP-27-xxx, PSB-AB-27-xxx, PSB-AZ-27-xxx)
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

-- 3. Perbarui RPC submit_psb_pendaftaran_publik agar wajib membaca nominal asli
--    dari payload unit (tanpa fallback hardcode 850000 / 500000)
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

  v_no_reg := public.generate_next_no_registrasi(v_unit, v_yy);

  IF to_regclass('public.pengaturan_aplikasi') IS NOT NULL THEN
    UPDATE public.pengaturan_aplikasi
    SET sisa_kuota_promo = GREATEST(0, coalesce(sisa_kuota_promo, 0) - 1)
    WHERE kode_unit = v_unit
    RETURNING sisa_kuota_promo INTO v_sisa_promo;
  END IF;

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

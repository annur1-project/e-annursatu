'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileSearch,
  MapPin,
  Phone,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { DEFAULT_PROFIL_PONDOK_PSB, type ProfilPondokPsbConfig } from '@/lib/pengaturan';
import { PSB_PROFIL_PONDOK } from '@/lib/psb';

export function PsbPublicHeader({
  activePage,
  logoUrl,
  namaPesantren,
  unitSubtitle,
  daftarHref = '/daftar',
}: {
  activePage: 'daftar' | 'cek-daftar';
  logoUrl?: string;
  namaPesantren?: string;
  alamat?: string;
  unitSubtitle?: string;
  daftarHref?: string;
}) {
  return (
    <header className="bg-emerald-950 text-white border-b border-emerald-900 sticky top-0 z-30 shadow-sm">
      <div className="max-w-4xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2.5">
        <Link href="/daftar" className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt="Logo Pondok"
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="text-[11px] font-black text-emerald-900 leading-none text-center">
                AN
                <br />1
              </span>
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold leading-tight truncate">
              {namaPesantren && namaPesantren.length <= 24 ? namaPesantren : 'PSB An-Nur 1'}
            </h1>
            <p className="text-[11px] font-medium text-emerald-200/90 leading-tight truncate">
              {unitSubtitle || 'Penerimaan Santri Baru'}
            </p>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 shrink-0">
          <Link
            href={daftarHref}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activePage === 'daftar'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white/10 text-emerald-100 hover:bg-white/20'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Daftar</span>
          </Link>
          <Link
            href="/cek-daftar"
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activePage === 'cek-daftar'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white/10 text-emerald-100 hover:bg-white/20'
            }`}
          >
            <FileSearch className="w-3.5 h-3.5" />
            <span>Cek Status</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}

function parseBerkasItem(raw: string): { label: string; qty?: string } {
  const cleaned = raw.trim().replace(/^fotocopy\s*\/\s*scan\s+/i, 'Fotokopi ').replace(/^fotocopy\s+/i, 'Fotokopi ');
  const match = cleaned.match(/^(.*?)\s*[—–-]\s*(\d+)\s*(lembar|lbr|buah|bh|pcs|set|eksemplar)\b\.?$/i);
  if (match) {
    const unitRaw = match[3].toLowerCase();
    const shortUnit = unitRaw === 'lembar' ? 'lbr' : unitRaw === 'buah' ? 'bh' : unitRaw;
    return {
      label: match[1].trim(),
      qty: `${match[2]} ${shortUnit}`,
    };
  }
  return { label: cleaned };
}

function getShortSejarah(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean.match(/[^.!?]+[.!?]+/g);
  if (!sentences || sentences.length <= 3) return clean;
  return sentences.slice(0, 3).join(' ').trim();
}

export function PsbPondokInfoCard({
  defaultOpen = false,
  profil,
}: {
  defaultOpen?: boolean;
  profil?: ProfilPondokPsbConfig;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [tab, setTab] = useState<'profil' | 'syarat' | 'jadwal'>('profil');
  const p = profil || DEFAULT_PROFIL_PONDOK_PSB;
  const berkasParsed = p.berkasFisikWajib.map(parseBerkasItem);

  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight truncate">
              Profil &amp; Info Pondok
            </h2>
            <p className="text-[11px] text-slate-500 leading-tight truncate mt-0.5">
              Sejarah, berkas fisik &amp; jadwal santri
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
          {open ? 'Tutup' : 'Lihat'}
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-200 p-3.5 sm:p-4 space-y-3.5 text-xs text-slate-700">
          <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('profil')}
              className={`py-2 px-2 rounded-lg font-semibold text-xs whitespace-nowrap transition-colors cursor-pointer ${
                tab === 'profil' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
              }`}
            >
              Profil
            </button>
            <button
              type="button"
              onClick={() => setTab('syarat')}
              className={`py-2 px-2 rounded-lg font-semibold text-xs whitespace-nowrap transition-colors cursor-pointer ${
                tab === 'syarat' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
              }`}
            >
              Berkas
            </button>
            <button
              type="button"
              onClick={() => setTab('jadwal')}
              className={`py-2 px-2 rounded-lg font-semibold text-xs whitespace-nowrap transition-colors cursor-pointer ${
                tab === 'jadwal' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
              }`}
            >
              Jadwal
            </button>
          </div>

          {tab === 'profil' && (
            <div className="space-y-3 leading-relaxed">
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                <p className="font-bold text-emerald-950 text-xs sm:text-sm">
                  {PSB_PROFIL_PONDOK.namaResmi}
                </p>
                <p className="text-slate-700 text-xs leading-relaxed">
                  {getShortSejarah(p.sejarahSingkat)}
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                <div className="px-3 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Pendiri</span>
                  <span className="font-semibold text-slate-900 text-right tabular-nums">
                    {PSB_PROFIL_PONDOK.pendiri} ({PSB_PROFIL_PONDOK.tahunBerdiri})
                  </span>
                </div>
                <div className="px-3 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Pengasuh</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {PSB_PROFIL_PONDOK.pengasuhSekarang}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 shrink-0 inline-flex items-center gap-1">
                    <Phone className="w-3 h-3 text-emerald-700" />
                    Jam Layanan
                  </span>
                  <span className="font-semibold text-slate-900 text-right tabular-nums">
                    {p.jamKantorOffline}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 shrink-0 inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-emerald-700" />
                    Alamat
                  </span>
                  <span className="text-slate-700 text-right">
                    {PSB_PROFIL_PONDOK.alamat}
                  </span>
                </div>
              </div>
            </div>
          )}

          {tab === 'syarat' && (
            <div className="space-y-3">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <p className="font-bold text-slate-900 text-xs">
                    Berkas Fisik Wajib Saat Sowan
                  </p>
                </div>
                <ul className="divide-y divide-slate-100">
                  {berkasParsed.map((item) => (
                    <li
                      key={`${item.label}-${item.qty || ''}`}
                      className="px-3 py-2 flex items-center justify-between gap-2.5"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="text-slate-800 leading-snug">{item.label}</span>
                      </span>
                      {item.qty && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold tabular-nums shrink-0 whitespace-nowrap">
                          {item.qty}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              {p.laranganTataTertib.length > 0 && (
                <div className="px-3 py-2.5 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-1">
                  <p className="font-bold text-rose-900 text-[11px] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    Larangan Utama
                  </p>
                  <p className="text-[11px] text-rose-800 leading-relaxed">
                    {p.laranganTataTertib.join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}

          {tab === 'jadwal' && (
            <div className="space-y-3">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <p className="font-bold text-slate-900 text-xs">
                    Jadwal Harian (Sabtu – Kamis)
                  </p>
                </div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50/60 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                      <th className="py-1.5 px-3 text-left font-semibold w-28">Jam</th>
                      <th className="py-1.5 px-3 text-left font-semibold">Kegiatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {p.jadwalHarian.map((row) => (
                      <tr key={`${row.waktu}-${row.kegiatan}`}>
                        <td className="py-2 px-3 align-top font-semibold tabular-nums text-emerald-800 whitespace-nowrap">
                          {row.waktu}
                        </td>
                        <td className="py-2 px-3 align-top text-slate-700 leading-snug">
                          {row.kegiatan}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <p className="font-bold text-slate-900 text-xs">
                    Malam Jum&apos;at &amp; Hari Jum&apos;at
                  </p>
                </div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50/60 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                      <th className="py-1.5 px-3 text-left font-semibold w-32">Jam</th>
                      <th className="py-1.5 px-3 text-left font-semibold">Kegiatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {p.jadwalJumat.map((row) => (
                      <tr key={`${row.waktu}-${row.kegiatan}`}>
                        <td className="py-2 px-3 align-top font-semibold tabular-nums text-emerald-800 whitespace-nowrap">
                          {row.waktu}
                        </td>
                        <td className="py-2 px-3 align-top text-slate-700 leading-snug">
                          {row.kegiatan}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

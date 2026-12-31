'use client';

import Link from 'next/link';
import { ArrowRight, Building2, FileSearch, ShieldCheck, Users } from 'lucide-react';
import { PsbPublicHeader } from '@/components/PsbPondokInfo';
import { PSB_PROFIL_PONDOK } from '@/lib/psb';

const UNIT_GATEWAY_ITEMS = [
  {
    slug: 'induk-putra',
    title: 'Asrama Induk Putra',
    tag: 'Putra',
    desc: 'Pusat asrama putra Pondok Pesantren An-Nur 1 Bululawang.',
    icon: Building2,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    slug: 'al-burhany',
    title: 'Asrama Al-Burhany',
    tag: 'Putra',
    desc: 'Asrama putra Al-Burhany dengan pembinaan Al-Qur’an & madrasah.',
    icon: ShieldCheck,
    accent: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  {
    slug: 'az-zubaidah',
    title: 'Asrama Az-Zubaidah (Putri)',
    tag: 'Putri',
    desc: 'Asrama putri Az-Zubaidah Pondok Pesantren An-Nur 1 Bululawang.',
    icon: Users,
    accent: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
] as const;

export default function DaftarGatewayPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <PsbPublicHeader
        activePage="daftar"
        unitSubtitle="Pilih Unit Asrama"
        daftarHref="/daftar"
      />

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-8 sm:py-12 space-y-6">
        <div className="text-center space-y-2 max-w-xl mx-auto">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Penerimaan Santri Baru
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Pilih Asrama Tujuan
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Silakan pilih unit asrama sesuai tujuan pendaftaran agar rincian biaya, kuota promo, dan rekening pembayaran langsung sesuai.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5">
          {UNIT_GATEWAY_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.slug}
                href={`/daftar/${item.slug}`}
                className="group bg-white border border-slate-200 hover:border-emerald-400 rounded-2xl p-4 sm:p-5 flex items-center gap-4 shadow-xs hover:shadow-md transition-all"
              >
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${item.accent}`}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-emerald-800 transition-colors">
                      {item.title}
                    </h3>
                    <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      {item.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
                <span className="w-9 h-9 rounded-xl bg-emerald-600 group-hover:bg-emerald-700 text-white flex items-center justify-center shrink-0 transition-colors">
                  <ArrowRight className="w-4 h-4" />
                </span>
              </Link>
            );
          })}
        </div>

        <div className="pt-2 text-center">
          <Link
            href="/cek-daftar"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-emerald-300 text-xs font-semibold text-slate-700 hover:text-emerald-800 shadow-xs transition-colors"
          >
            <FileSearch className="w-4 h-4 text-emerald-700" />
            Sudah pernah mendaftar? Cek Status Pendaftaran
          </Link>
        </div>
      </main>

      <footer className="py-5 px-4 text-center text-[11px] text-slate-500 border-t border-slate-200 bg-white">
        {PSB_PROFIL_PONDOK.namaResmi} · {PSB_PROFIL_PONDOK.alamat}
      </footer>
    </div>
  );
}

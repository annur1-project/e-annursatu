import Link from 'next/link';
import DaftarPublicForm from '@/components/DaftarPublicForm';
import { normalizeUnitKode, VALID_UNIT_KODES, getUnitPsbLabel, toUnitUrlSlug } from '@/lib/unit';

export default async function DaftarUnitPage({
  params,
}: {
  params: Promise<{ unit: string }>;
}) {
  const { unit: rawUnit } = await params;
  const normalized = normalizeUnitKode(rawUnit);
  const isValid = Boolean(normalized && VALID_UNIT_KODES.includes(normalized as (typeof VALID_UNIT_KODES)[number]));

  if (!isValid || !normalized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900">Unit Asrama Tidak Ditemukan</h1>
          <p className="text-sm text-slate-600">
            Tautan pendaftaran <span className="font-semibold text-slate-800">/daftar/{rawUnit}</span> tidak valid. Silakan pilih unit asrama resmi di bawah ini:
          </p>
          <div className="grid grid-cols-1 gap-2">
            {VALID_UNIT_KODES.map((u) => (
              <Link
                key={u}
                href={`/daftar/${toUnitUrlSlug(u)}`}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
              >
                {getUnitPsbLabel(u)}
              </Link>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return <DaftarPublicForm unitKode={normalized} />;
}

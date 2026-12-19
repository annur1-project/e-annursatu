'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { AppModuleKey } from '@/lib/auth';
import {
  ACTIVE_UNIT_KODE,
  DEFAULT_MODUL_AKTIF,
  getUnitDisplayName,
  isAppModuleActive,
  normalizeModulAktif,
  UNIT_CONFIG_UPDATED_EVENT,
  type ModulAktifMap,
} from '@/lib/unit';

interface SupabaseQueryError {
  code?: string;
  message: string;
}

interface UnitConfigContextValue {
  kodeUnit: string;
  namaUnit: string;
  modulAktif: ModulAktifMap;
  unitTableAvailable: boolean;
  unitError: SupabaseQueryError | null;
  loadingUnit: boolean;
  isModuleEnabled: (appModuleKey: AppModuleKey) => boolean;
  refreshUnitConfig: () => Promise<void>;
  setModulAktifLocal: (next: ModulAktifMap) => void;
}

const UnitConfigContext = createContext<UnitConfigContextValue>({
  kodeUnit: ACTIVE_UNIT_KODE,
  namaUnit: getUnitDisplayName(ACTIVE_UNIT_KODE),
  modulAktif: DEFAULT_MODUL_AKTIF,
  unitTableAvailable: true,
  unitError: null,
  loadingUnit: false,
  isModuleEnabled: () => true,
  refreshUnitConfig: async () => {},
  setModulAktifLocal: () => {},
});

export function UnitConfigProvider({ children }: { children: React.ReactNode }) {
  const [namaUnit, setNamaUnit] = useState<string>(getUnitDisplayName(ACTIVE_UNIT_KODE));
  const [modulAktif, setModulAktif] = useState<ModulAktifMap>(DEFAULT_MODUL_AKTIF);
  const [unitError, setUnitError] = useState<SupabaseQueryError | null>(null);
  const [loadingUnit, setLoadingUnit] = useState<boolean>(true);

  const fetchUnitConfig = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('master_unit_asrama')
        .select('kode_unit, nama_asrama, jenjang, gender, aktif, modul_aktif, created_at, updated_at')
        .eq('kode_unit', ACTIVE_UNIT_KODE)
        .maybeSingle();

      if (error) {
        setUnitError({
          code: error.code ? String(error.code) : undefined,
          message: String(error.message || 'Unknown Supabase error'),
        });
        return;
      }

      setUnitError(null);
      if (data) {
        const row = data as {
          kode_unit?: string;
          nama_asrama?: string | null;
          jenjang?: string | null;
          gender?: string | null;
          aktif?: boolean | null;
          modul_aktif?: unknown;
        };
        if (row.nama_asrama) setNamaUnit(String(row.nama_asrama));
        setModulAktif(normalizeModulAktif(row.modul_aktif));
      } else {
        setNamaUnit(getUnitDisplayName(ACTIVE_UNIT_KODE));
        setModulAktif({ ...DEFAULT_MODUL_AKTIF });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setUnitError({ message: msg });
    } finally {
      setLoadingUnit(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchUnitConfig();
    }, 0);

    const handleUpdated = (evt: Event) => {
      const custom = evt as CustomEvent<{ kode_unit?: string; modul_aktif?: ModulAktifMap }>;
      if (custom.detail?.modul_aktif) {
        setModulAktif(normalizeModulAktif(custom.detail.modul_aktif));
      } else {
        void fetchUnitConfig();
      }
    };

    window.addEventListener(UNIT_CONFIG_UPDATED_EVENT, handleUpdated);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(UNIT_CONFIG_UPDATED_EVENT, handleUpdated);
    };
  }, [fetchUnitConfig]);

  const isModuleEnabled = useCallback(
    (appModuleKey: AppModuleKey) => isAppModuleActive(modulAktif, appModuleKey),
    [modulAktif]
  );

  const value = useMemo<UnitConfigContextValue>(
    () => ({
      kodeUnit: ACTIVE_UNIT_KODE,
      namaUnit,
      modulAktif,
      unitTableAvailable: unitError === null,
      unitError,
      loadingUnit,
      isModuleEnabled,
      refreshUnitConfig: fetchUnitConfig,
      setModulAktifLocal: (next: ModulAktifMap) => setModulAktif(normalizeModulAktif(next)),
    }),
    [namaUnit, modulAktif, unitError, loadingUnit, isModuleEnabled, fetchUnitConfig]
  );

  return <UnitConfigContext.Provider value={value}>{children}</UnitConfigContext.Provider>;
}

export function useUnitConfig(): UnitConfigContextValue {
  return useContext(UnitConfigContext);
}

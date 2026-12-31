'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth, type AppModuleKey } from '@/lib/auth';
import {
  ACTIVE_UNIT_CHANGED_EVENT,
  DEFAULT_MODUL_AKTIF,
  getUnitDisplayName,
  isAppModuleActive,
  normalizeModulAktif,
  normalizeUnitKode,
  UNIT_CONFIG_UPDATED_EVENT,
  VALID_UNIT_KODES,
  type ModulAktifMap,
} from '@/lib/unit';

interface SupabaseQueryError {
  code?: string;
  message: string;
}

export interface AvailableUnitOption {
  kode_unit: string;
  nama_unit: string;
  aktif: boolean;
}

interface UnitConfigContextValue {
  kodeUnit: string;
  namaUnit: string;
  availableUnits: AvailableUnitOption[];
  canSwitchUnit: boolean;
  switchUnit: (kodeUnit: string) => void;
  modulAktif: ModulAktifMap;
  unitTableAvailable: boolean;
  unitError: SupabaseQueryError | null;
  loadingUnit: boolean;
  isModuleEnabled: (appModuleKey: AppModuleKey) => boolean;
  refreshUnitConfig: () => Promise<void>;
  setModulAktifLocal: (next: ModulAktifMap) => void;
}

const DEFAULT_AVAILABLE_UNITS: AvailableUnitOption[] = VALID_UNIT_KODES.map((k) => ({
  kode_unit: k,
  nama_unit: getUnitDisplayName(k),
  aktif: true,
}));

const UnitConfigContext = createContext<UnitConfigContextValue>({
  kodeUnit: '',
  namaUnit: '',
  availableUnits: DEFAULT_AVAILABLE_UNITS,
  canSwitchUnit: false,
  switchUnit: () => {},
  modulAktif: DEFAULT_MODUL_AKTIF,
  unitTableAvailable: true,
  unitError: null,
  loadingUnit: false,
  isModuleEnabled: () => true,
  refreshUnitConfig: async () => {},
  setModulAktifLocal: () => {},
});

export function UnitConfigProvider({ children }: { children: React.ReactNode }) {
  const { activeUnit, canSwitchUnit, switchUnit, isAuthenticated } = useAuth();
  const [namaUnit, setNamaUnit] = useState<string>('');
  const [availableUnits, setAvailableUnits] = useState<AvailableUnitOption[]>(DEFAULT_AVAILABLE_UNITS);
  const [modulAktif, setModulAktif] = useState<ModulAktifMap>(DEFAULT_MODUL_AKTIF);
  const [unitError, setUnitError] = useState<SupabaseQueryError | null>(null);
  const [loadingUnit, setLoadingUnit] = useState<boolean>(true);

  const fetchUnitConfig = useCallback(async (targetUnit?: string) => {
    const unitToLoad = normalizeUnitKode(targetUnit ?? activeUnit);
    if (!unitToLoad) {
      setNamaUnit('');
      setUnitError(null);
      setLoadingUnit(false);
      return;
    }

    try {
      const [currentRes, listRes] = await Promise.all([
        supabase
          .from('master_unit_asrama')
          .select('kode_unit, nama_asrama, jenjang, gender, aktif, modul_aktif, created_at, updated_at')
          .eq('kode_unit', unitToLoad)
          .maybeSingle(),
        supabase
          .from('master_unit_asrama')
          .select('kode_unit, nama_asrama, nama_unit, aktif')
          .order('kode_unit', { ascending: true }),
      ]);

      if (!listRes.error && Array.isArray(listRes.data) && listRes.data.length > 0) {
        const mapped = (listRes.data as Array<{
          kode_unit?: string;
          nama_asrama?: string | null;
          nama_unit?: string | null;
          aktif?: boolean | null;
        }>)
          .map((u) => {
            const k = normalizeUnitKode(u.kode_unit);
            if (!k) return null;
            return {
              kode_unit: k,
              nama_unit: String(u.nama_asrama || u.nama_unit || getUnitDisplayName(k)),
              aktif: u.aktif !== false,
            };
          })
          .filter((x): x is AvailableUnitOption => x !== null && x.aktif);
        if (mapped.length > 0) {
          setAvailableUnits(mapped);
        }
      }

      if (currentRes.error) {
        setUnitError({
          code: currentRes.error.code ? String(currentRes.error.code) : undefined,
          message: String(currentRes.error.message || 'Unknown Supabase error'),
        });
        setNamaUnit(getUnitDisplayName(unitToLoad));
        return;
      }

      setUnitError(null);
      if (currentRes.data) {
        const row = currentRes.data as {
          kode_unit?: string;
          nama_asrama?: string | null;
          nama_unit?: string | null;
          aktif?: boolean | null;
          modul_aktif?: unknown;
        };
        setNamaUnit(String(row.nama_asrama || row.nama_unit || getUnitDisplayName(unitToLoad)));
        setModulAktif(normalizeModulAktif(row.modul_aktif));
      } else {
        setNamaUnit(getUnitDisplayName(unitToLoad));
        setModulAktif({ ...DEFAULT_MODUL_AKTIF });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setUnitError({ message: msg });
      setNamaUnit(getUnitDisplayName(unitToLoad));
    } finally {
      setLoadingUnit(false);
    }
  }, [activeUnit]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (isAuthenticated && activeUnit) {
        void fetchUnitConfig(activeUnit);
      } else {
        setNamaUnit(activeUnit ? getUnitDisplayName(activeUnit) : '');
        setLoadingUnit(false);
      }
    }, 0);

    const handleUpdated = (evt: Event) => {
      const custom = evt as CustomEvent<{ kode_unit?: string; modul_aktif?: ModulAktifMap }>;
      if (
        custom.detail?.modul_aktif &&
        (!custom.detail.kode_unit || custom.detail.kode_unit === activeUnit)
      ) {
        setModulAktif(normalizeModulAktif(custom.detail.modul_aktif));
      } else {
        void fetchUnitConfig(custom.detail?.kode_unit || activeUnit);
      }
    };

    const handleUnitChanged = (evt: Event) => {
      const custom = evt as CustomEvent<{ kode_unit?: string }>;
      void fetchUnitConfig(custom.detail?.kode_unit || activeUnit);
    };

    window.addEventListener(UNIT_CONFIG_UPDATED_EVENT, handleUpdated);
    window.addEventListener(ACTIVE_UNIT_CHANGED_EVENT, handleUnitChanged);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(UNIT_CONFIG_UPDATED_EVENT, handleUpdated);
      window.removeEventListener(ACTIVE_UNIT_CHANGED_EVENT, handleUnitChanged);
    };
  }, [activeUnit, isAuthenticated, fetchUnitConfig]);

  const isModuleEnabled = useCallback(
    (appModuleKey: AppModuleKey) => isAppModuleActive(modulAktif, appModuleKey),
    [modulAktif]
  );

  const value = useMemo<UnitConfigContextValue>(
    () => ({
      kodeUnit: activeUnit,
      namaUnit: namaUnit || (activeUnit ? getUnitDisplayName(activeUnit) : ''),
      availableUnits,
      canSwitchUnit,
      switchUnit,
      modulAktif,
      unitTableAvailable: unitError === null,
      unitError,
      loadingUnit,
      isModuleEnabled,
      refreshUnitConfig: () => fetchUnitConfig(activeUnit),
      setModulAktifLocal: (next: ModulAktifMap) => setModulAktif(normalizeModulAktif(next)),
    }),
    [activeUnit, namaUnit, availableUnits, canSwitchUnit, switchUnit, modulAktif, unitError, loadingUnit, isModuleEnabled, fetchUnitConfig]
  );

  return <UnitConfigContext.Provider value={value}>{children}</UnitConfigContext.Provider>;
}

export function useUnitConfig(): UnitConfigContextValue {
  return useContext(UnitConfigContext);
}

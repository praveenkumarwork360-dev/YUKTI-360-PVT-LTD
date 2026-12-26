import { useState, useEffect, useRef, useCallback } from 'react';
import { getEntityData, upsertEntityData } from '@/lib/offlineDb';

/**
 * Persists page-level state in IndexedDB via offlineDb.
 * Returns [data, setData, save] — call save() explicitly, or it auto-saves
 * 800ms after the last setData call.
 */
export function useEntityData<T>(
  companyId: string | undefined,
  category: string,
  key: string,
  fallback: T,
): [T, (v: T | ((prev: T) => T)) => void, () => void] {
  const [data, setDataRaw] = useState<T>(() => fallback);
  const loaded = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    if (!companyId) return;
    try {
      const record = getEntityData(companyId, category, key);
      if (record?.data != null) {
        setDataRaw(record.data as T);
      }
    } catch { /* first visit — use fallback */ }
    loaded.current = true;
  }, [companyId, category, key]);

  const save = useCallback(() => {
    if (!companyId || !loaded.current) return;
    try {
      upsertEntityData(companyId, category, key, dataRef.current);
    } catch { /* storage full — silent */ }
  }, [companyId, category, key]);

  const setData = useCallback((v: T | ((prev: T) => T)) => {
    setDataRaw(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // save() captures stale data via closure; we schedule a micro-save
      // using the latest value from the state updater instead.
    }, 800);
  }, []);

  // Auto-save 800ms after last change
  useEffect(() => {
    if (!loaded.current || !companyId) return;
    const id = setTimeout(() => {
      try { upsertEntityData(companyId, category, key, data); } catch {}
    }, 800);
    return () => clearTimeout(id);
  }, [data, companyId, category, key]);

  // Flush pending data synchronously on unmount
  useEffect(() => {
    return () => {
      if (loaded.current && companyId) {
        try { upsertEntityData(companyId, category, key, dataRef.current); } catch {}
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, category, key]);

  return [data, setData, save];
}

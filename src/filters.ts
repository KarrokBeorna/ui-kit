// filters.ts - UI Kit
// usePersistentFilters — состояние фильтров в localStorage ('filters:<name>'):
// не слетает при смене страницы и обновлении браузера, синхронизируется
// между вкладками.
//
//  • Схема-устойчивое слияние: из сохранённого берутся только ключи, известные
//    defaults, и только совпадающего типа (массив↔массив, строка↔строка…).
//    Добавили новый фильтр в коде — старый стор не ломает форму.
//  • normalize — санитарная обработка при каждом чтении (например, сброс
//    транзиентного 'resubscribing'); validate — полный отказ от битого стора.
//  • reset() — вернуть defaults (кнопка «Сбросить»).

import {
  useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction,
} from 'react';
import { filtersKey, readStoredJson, writeStoredJson } from './storage';

export interface UsePersistentFiltersOptions<F> {
  /** Полная проверка слитого значения. false → defaults. */
  validate?: (value: F) => boolean;
  /** Санитизация при каждом чтении (до validate). */
  normalize?: (value: F) => F;
  /** Синхронизировать между вкладками через storage-событие. @default true */
  syncTabs?: boolean;
}

export function usePersistentFilters<F extends Record<string, any>>(
  name: string,
  defaults: F,
  options: UsePersistentFiltersOptions<F> = {},
): [F, Dispatch<SetStateAction<F>>, () => void] {
  const key = filtersKey(name);
  const defaultsRef = useRef(defaults); defaultsRef.current = defaults;
  const optsRef = useRef(options); optsRef.current = options;

  const read = useCallback((): F => {
    const base: Record<string, any> = { ...defaultsRef.current };
    const stored = readStoredJson<Record<string, any>>(key);
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      for (const k of Object.keys(base)) {
        const dv = base[k];
        const sv = stored[k];
        if (sv === undefined) continue;
        const sameType = Array.isArray(dv) ? Array.isArray(sv) : typeof sv === typeof dv;
        if (sameType) base[k] = sv;
      }
    }
    let out = base as F;
    const o = optsRef.current;
    if (o.normalize) out = o.normalize(out);
    if (o.validate && !o.validate(out)) out = { ...defaultsRef.current } as F;
    return out;
  }, [key]);

  const [value, setValue] = useState<F>(read);

  useEffect(() => { writeStoredJson(key, value); }, [key, value]);

  const syncTabs = options.syncTabs ?? true;
  useEffect(() => {
    if (!syncTabs || typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => { if (e.key === key) setValue(read()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, syncTabs, read]);

  const reset = useCallback(() => { setValue({ ...defaultsRef.current } as F); }, []);

  return [value, setValue, reset];
}
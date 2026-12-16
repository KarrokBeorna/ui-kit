// decor.ts — глобальные настройки оформления: новогодняя шапка (гирлянда +
// шапка Деда Мороза) и анимированный фон темы. Хранятся в localStorage,
// синхронизируются между вкладками. Провайдер не нужен: стор глобальный,
// поэтому работает и в createAppModule, и в «сырых» компонентах библиотеки.
import { useMemo, useSyncExternalStore } from 'react';

export interface DecorState {
  /** Гирлянда и шапка Деда Мороза в шапке. */
  festiveHeader: boolean;
  /** Анимированный фон страниц (сцена зависит от темы). */
  themeBackground: boolean;
}

export interface DecorApi extends DecorState {
  setFestiveHeader: (v: boolean) => void;
  setThemeBackground: (v: boolean) => void;
}

const KEYS: Record<keyof DecorState, string> = {
  festiveHeader: 'kbs-decor-festive',
  themeBackground: 'kbs-decor-background',
};

function readFlag(key: string, def: boolean): boolean {
  if (typeof window === 'undefined') return def;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? def : raw === '1';
  } catch { return def; }
}

let state: DecorState = {
  festiveHeader: readFlag(KEYS.festiveHeader, true),
  themeBackground: readFlag(KEYS.themeBackground, true),
};

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function setFlag(key: keyof DecorState, value: boolean): void {
  if (state[key] === value) return;
  state = { ...state, [key]: value };
  try { window.localStorage.setItem(KEYS[key], value ? '1' : '0'); } catch { /* ignore */ }
  emit();
}

// Синхронизация между вкладками.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEYS.festiveHeader && e.key !== KEYS.themeBackground) return;
    state = {
      festiveHeader: readFlag(KEYS.festiveHeader, true),
      themeBackground: readFlag(KEYS.themeBackground, true),
    };
    emit();
  });
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const getSnapshot = () => state;

/** Настройки оформления + сеттеры. Без провайдера, SSR-safe, без tearing. */
export function useDecor(): DecorApi {
  const s = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => ({
    ...s,
    setFestiveHeader: (v: boolean) => setFlag('festiveHeader', v),
    setThemeBackground: (v: boolean) => setFlag('themeBackground', v),
  }), [s]);
}
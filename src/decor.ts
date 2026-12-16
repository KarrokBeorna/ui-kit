// decor.ts — глобальные настройки оформления.
//
// ДОБАВЛЕНО: tableTransparency (0…60 %) — насколько фон таблиц пропускает
// анимированную сцену темы. Значение живёт рядом с гирляндой и фоном,
// переживает перезагрузку и синхронизируется между вкладками.
import { useMemo, useSyncExternalStore } from 'react';

/** Потолок прозрачности таблиц, %: дальше текст перестаёт читаться. */
export const TABLE_TRANSPARENCY_MAX = 60;

export interface DecorState {
  /** Гирлянда и шапка Деда Мороза в шапке. */
  festiveHeader: boolean;
  /** Анимированный фон страниц (сцена зависит от темы). */
  themeBackground: boolean;
  /** Прозрачность фона таблиц, % (0 — непрозрачная таблица). */
  tableTransparency: number;
}

export interface DecorApi extends DecorState {
  setFestiveHeader: (v: boolean) => void;
  setThemeBackground: (v: boolean) => void;
  setTableTransparency: (v: number) => void;
}

const KEYS: Record<keyof DecorState, string> = {
  festiveHeader: 'kbs-decor-festive',
  themeBackground: 'kbs-decor-background',
  tableTransparency: 'kbs-decor-table-transparency',
};

const clampPct = (v: number): number =>
  Math.max(0, Math.min(TABLE_TRANSPARENCY_MAX, Math.round(Number.isFinite(v) ? v : 0)));

function readFlag(key: string, def: boolean): boolean {
  if (typeof window === 'undefined') return def;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? def : raw === '1';
  } catch { return def; }
}

function readPct(key: string, def: number): number {
  if (typeof window === 'undefined') return def;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? def : clampPct(Number(raw));
  } catch { return def; }
}

const readAll = (): DecorState => ({
  festiveHeader: readFlag(KEYS.festiveHeader, true),
  themeBackground: readFlag(KEYS.themeBackground, true),
  tableTransparency: readPct(KEYS.tableTransparency, 0),
});

let state: DecorState = readAll();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function setFlag(key: 'festiveHeader' | 'themeBackground', value: boolean): void {
  if (state[key] === value) return;
  state = { ...state, [key]: value };
  try { window.localStorage.setItem(KEYS[key], value ? '1' : '0'); } catch { /* ignore */ }
  emit();
}

function setPct(value: number): void {
  const v = clampPct(value);
  if (state.tableTransparency === v) return;
  state = { ...state, tableTransparency: v };
  try { window.localStorage.setItem(KEYS.tableTransparency, String(v)); } catch { /* ignore */ }
  emit();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || !Object.values(KEYS).includes(e.key)) return;
    state = readAll();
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
    setTableTransparency: (v: number) => setPct(v),
  }), [s]);
}
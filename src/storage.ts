// storage.ts - UI Kit
// storage.ts — единые ключи и безопасный доступ к localStorage.
//
// ИЗМЕНЕНИЕ: добавлены FILTERS_PREFIX и filtersKey() — ключи персистентных
// фильтров страниц (filters.ts / usePersistentFilters).

/** Префикс настроек колонок десктопной таблицы (порядок/видимость/зебра). */
export const TABLE_COLUMNS_PREFIX = 'table-columns:';
/** Префикс настроек полей мобильной карточки (независим от десктопа). */
export const TABLE_MOBILE_FIELDS_PREFIX = 'table-mobile-fields:';
/** Префикс персистентных фильтров страниц. */
export const FILTERS_PREFIX = 'filters:';

/** Ключ localStorage для настроек колонок таблицы. */
export const tableColumnsKey = (persistKey: string): string => `${TABLE_COLUMNS_PREFIX}${persistKey}`;
/** Ключ localStorage для настроек полей мобильной карточки. */
export const tableMobileFieldsKey = (persistKey: string): string => `${TABLE_MOBILE_FIELDS_PREFIX}${persistKey}`;
/** Ключ localStorage для фильтров страницы. */
export const filtersKey = (name: string): string => `${FILTERS_PREFIX}${name}`;

/** Доступен ли localStorage (SSR / приватный режим / заблокированный storage). */
export function hasBrowserStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch { return false; }
}

/** Читает и парсит JSON из localStorage. Нет ключа / битый JSON / нет доступа → null. */
export function readStoredJson<T = unknown>(key: string): T | null {
  if (!hasBrowserStorage()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch { return null; }
}

/** Пишет JSON в localStorage. Ошибки квоты/доступа гасятся. */
export function writeStoredJson(key: string, value: unknown): void {
  if (!hasBrowserStorage()) return;
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}
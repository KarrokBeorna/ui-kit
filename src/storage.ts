// storage.ts - UI Kit
// storage.ts — единые ключи и безопасный доступ к localStorage.
//
// НОВЫЙ ФАЙЛ (L10).
// Раньше префикс 'table-columns:' был зашит строкой в ДВУХ местах:
// Table.tsx (запись настроек) и utils.readTableColumns (чтение для экспорта).
// Смена префикса в одном месте молча разрывала связь — экспорт видел дефолт.
// Теперь ключи и префиксы живут здесь, оба потребителя импортируют их.
//
// Заодно общий безопасный JSON-доступ: приватный режим Safari, отключённый
// storage и битый JSON не бросают исключение наружу.

/** Префикс настроек колонок десктопной таблицы (порядок/видимость/зебра). */
export const TABLE_COLUMNS_PREFIX = 'table-columns:';
/** Префикс настроек полей мобильной карточки (независим от десктопа). */
export const TABLE_MOBILE_FIELDS_PREFIX = 'table-mobile-fields:';

/** Ключ localStorage для настроек колонок таблицы. */
export const tableColumnsKey = (persistKey: string): string => `${TABLE_COLUMNS_PREFIX}${persistKey}`;
/** Ключ localStorage для настроек полей мобильной карточки. */
export const tableMobileFieldsKey = (persistKey: string): string => `${TABLE_MOBILE_FIELDS_PREFIX}${persistKey}`;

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
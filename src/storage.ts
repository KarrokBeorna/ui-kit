// storage.ts — единые ключи, версионирование и миграции localStorage.
//
// ИЗМЕНЕНИЕ (идея 7): значения переезжают в конверт { __kbs_v, data }.
//  • Для ключа можно зарегистрировать схему: version + migrate + validate.
//  • Старое «сырое» значение читается как версия 0 и прогоняется через
//    migrate(raw, 0) — переименованные колонки/фильтры чинятся на месте,
//    мусор возвращается null и удаляется, а не ломает форму.
//  • Значение новее кода (откат версии) отбрасывается, а не читается наугад.
//  • legacyKeys позволяет переехать со старого имени ключа.
//  • Без зарегистрированной схемы поведение прежнее (сырой JSON) —
//    проекты, которые не объявляли схем, не меняются.
//
// Потребители (Table, filters, utils.readTableColumns) не правятся:
// конверт разбирается внутри readStoredJson / writeStoredJson.

/** Префикс настроек колонок десктопной таблицы (порядок/видимость/зебра). */
export const TABLE_COLUMNS_PREFIX = 'table-columns:';
/** Префикс настроек полей мобильной карточки (независим от десктопа). */
export const TABLE_MOBILE_FIELDS_PREFIX = 'table-mobile-fields:';
/** Префикс персистентных фильтров страниц. */
export const FILTERS_PREFIX = 'filters:';

export const tableColumnsKey = (persistKey: string): string => `${TABLE_COLUMNS_PREFIX}${persistKey}`;
export const tableMobileFieldsKey = (persistKey: string): string => `${TABLE_MOBILE_FIELDS_PREFIX}${persistKey}`;
export const filtersKey = (name: string): string => `${FILTERS_PREFIX}${name}`;

/* ───────────────────────── Схемы ───────────────────────── */

export interface StorageSchema<T = any> {
  /** Текущая версия раскладки значения. */
  version: number;
  /**
   * Приведение значения старой версии к текущей.
   * from = 0 — «сырое» значение до внедрения версионирования.
   * null — значение негодное: ключ удаляется.
   */
  migrate?: (raw: any, from: number) => T | null;
  /** Полная проверка после миграции. false → ключ удаляется. */
  validate?: (value: unknown) => boolean;
  /** Старые имена ключа: читаем один раз, переносим, удаляем. */
  legacyKeys?: (key: string) => string[];
}

const schemas = new Map<string, StorageSchema>();

/** Регистрирует схему для префикса ключей ('table-columns:'). */
export function registerStorageSchema(prefix: string, schema: StorageSchema): void {
  if (!prefix) return;
  schemas.set(prefix, { ...schema, version: Math.max(1, Math.floor(schema.version || 1)) });
}

/** Пакетная регистрация (опция storageSchemas модуля приложения). */
export function registerStorageSchemas(map: Record<string, StorageSchema> | undefined): void {
  if (!map) return;
  for (const [prefix, schema] of Object.entries(map)) registerStorageSchema(prefix, schema);
}

/** Схема с самым длинным совпадающим префиксом. */
export function storageSchemaFor(key: string): StorageSchema | null {
  let best: StorageSchema | null = null;
  let bestLen = -1;
  for (const [prefix, schema] of schemas) {
    if (key.startsWith(prefix) && prefix.length > bestLen) { best = schema; bestLen = prefix.length; }
  }
  return best;
}

/* ───────────────────────── Доступ ───────────────────────── */

export function hasBrowserStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch { return false; }
}

/** Удаляет ключ. Ошибки доступа гасятся. */
export function removeStoredKey(key: string): void {
  if (!hasBrowserStorage()) return;
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}

const VERSION_FIELD = '__kbs_v';

interface Envelope { [VERSION_FIELD]: number; data: unknown }

const isEnvelope = (v: unknown): v is Envelope =>
  !!v && typeof v === 'object' && !Array.isArray(v)
  && typeof (v as any)[VERSION_FIELD] === 'number'
  && 'data' in (v as any);

function parseRaw(key: string): { found: boolean; value: unknown } {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { found: false, value: null };
    return { found: true, value: JSON.parse(raw) };
  } catch { return { found: false, value: null }; }
}

function persist(key: string, value: unknown, schema: StorageSchema | null): void {
  try {
    const payload = schema ? { [VERSION_FIELD]: schema.version, data: value } : value;
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch { /* quota / private mode */ }
}

/**
 * Читает значение с учётом версии и миграций.
 * Нет ключа / битый JSON / негодная версия → null (ключ при этом чистится).
 */
export function readStoredJson<T = unknown>(key: string): T | null {
  if (!hasBrowserStorage()) return null;
  const schema = storageSchemaFor(key);
  let { found, value } = parseRaw(key);

  // Переезд со старого имени ключа.
  if (!found && schema?.legacyKeys) {
    for (const legacy of schema.legacyKeys(key)) {
      const prev = parseRaw(legacy);
      if (!prev.found) continue;
      found = true; value = prev.value;
      removeStoredKey(legacy);
      break;
    }
  }
  if (!found) return null;

  if (!schema) return (value ?? null) as T | null;

  const from = isEnvelope(value) ? value[VERSION_FIELD] : 0;
  const data = isEnvelope(value) ? value.data : value;

  if (from > schema.version) { removeStoredKey(key); return null; }

  let next = data;
  if (from < schema.version) {
    next = schema.migrate ? schema.migrate(data, from) : data;
    if (next === null || next === undefined) { removeStoredKey(key); return null; }
  }
  if (schema.validate && !schema.validate(next)) { removeStoredKey(key); return null; }

  // Дописываем конверт/мигрированное значение один раз, а не на каждом чтении.
  if (from !== schema.version || !isEnvelope(value)) persist(key, next, schema);
  return (next ?? null) as T | null;
}

/** Пишет значение (в конверте, если для ключа зарегистрирована схема). */
export function writeStoredJson(key: string, value: unknown): void {
  if (!hasBrowserStorage()) return;
  persist(key, value, storageSchemaFor(key));
}

/* ───────────────────────── Схемы по умолчанию ───────────────────────── */
// Версия 1: прежняя раскладка как есть, но уже в конверте. Сервисы поднимают
// версию через storageSchemas модуля и получают миграцию поверх этой базы.

const columnsShape = (v: unknown): boolean => {
  const o = v as any;
  return !!o && Array.isArray(o.order) && Array.isArray(o.visible);
};

registerStorageSchemas({
  [TABLE_COLUMNS_PREFIX]: { version: 1, validate: columnsShape },
  [TABLE_MOBILE_FIELDS_PREFIX]: { version: 1, validate: columnsShape },
  [FILTERS_PREFIX]: {
    version: 1,
    validate: (v) => !!v && typeof v === 'object' && !Array.isArray(v),
  },
});
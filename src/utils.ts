// utils.ts - UI Kit
// utils.ts — переиспользуемые утилиты: даты, query-params, чипсы фильтров,
// цвет, чтение состояния колонок таблицы, скачивание файлов + трекер сессии.
//
// ИЗМЕНЕНИЯ (L1 — сессии больше не множатся от F5):
//  • useSessionTracker БОЛЬШЕ НЕ закрывает сессию на beforeunload.
//    Каждый рефреш закрывал сессию и открывал новую (серверное окно
//    переиспользования требует ended_at IS NULL) — счётчик «Сессий»
//    в статистике завышался в разы.
//    Теперь уход со страницы (pagehide, включая bfcache) шлёт HEARTBEAT:
//    last_seen_at обновляется, сессия остаётся открытой и переиспользуется
//    при следующей загрузке. Закрытие — только явный logout (AppContext)
//    или endOnUnload: true для сервисов со старым поведением.
//  • beforeunload заменён на pagehide: он fires и при уходе, и при уходе
//    в bfcache, и на iOS Safari, где beforeunload ненадёжен.
//  • sendBeacon с fallback на fetch(keepalive) — время не теряется,
//    если beacon недоступен или отклонён.
//  • Защита от двойного start (React StrictMode / повторный монтаж):
//    повторный вызов с тем же ключом в пределах startDedupeMs пропускается.
//
// ИЗМЕНЕНИЯ (L10):
//  • readTableColumns читает ключ через storage.tableColumnsKey — общий
//    источник с Table.tsx, дубль строки 'table-columns:' удалён.
//
// Ранее: разбор дат (ISO / «YYYY.MM.DD» / «DD.MM.YYYY» / Date / timestamp),
// стабильные formatDate/formatDateTime, наивные дата-время строки для пикера,
// VIN-нормализация и сборка QR-строки ASSYREQ.
import { useContext, useEffect, useRef } from 'react';
import axios, { type AxiosInstance } from 'axios';
import { FetchClientContext } from './hooks';
import { tableColumnsKey, readStoredJson } from './storage';

/* ───────────────────────── Даты и время ───────────────────────── */

/** YYYY-MM-DD в локальной зоне (без TZ-сдвига toISOString). */
export function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** YYYY-MM-DDTHH:mm в локальной зоне — формат <input type="datetime-local">. */
export function isoLocalDateTime(d: Date = new Date()): string {
  return `${isoLocal(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Строка начинается с ISO-даты «YYYY-MM-DD». */
const ISO_HEAD = /^\d{4}-\d{2}-\d{2}/;
/** «2026.11.11», «2026-11-11» + опциональное время. */
const YMD_LOOSE = /^(\d{4})[./](\d{1,2})[./](\d{1,2})(?:[\sT,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/;
/** «11.11.2026», «11/11/2026», «11-11-2026» + опциональное время. */
const DMY_LOOSE = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[\sT,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/;

function dateFromParts(
  y: number, m: number, d: number, hh = 0, mi = 0, ss = 0,
): Date | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mi > 59 || ss > 59) return null;
  const dt = new Date(y, m - 1, d, hh, mi, ss);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? dt : null;
}

/**
 * Разбирает ISO, «YYYY-MM-DD HH:mm:ss», «YYYY.MM.DD HH:mm:ss», «DD.MM.YYYY HH:mm»,
 * «DD/MM/YYYY», Date, timestamp и текстовые даты. Невалидное → null.
 */
export function toDate(value: unknown): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') { const d = new Date(value); return isNaN(d.getTime()) ? null : d; }
  const s = String(value).trim();
  if (!s) return null;
  if (ISO_HEAD.test(s)) {
    const d = new Date(s.includes('T') || s.includes('Z') ? s : s.replace(' ', 'T'));
    return isNaN(d.getTime()) ? null : d;
  }
  let m = YMD_LOOSE.exec(s);
  if (m) return dateFromParts(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  m = DMY_LOOSE.exec(s);
  if (m) return dateFromParts(+m[3], +m[2], +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/** «DD.MM» (текущий год) или «DD.MM.YYYY». Пусто/мусор → исходная строка. */
export function fmtDay(iso: string): string {
  if (!iso) return '';
  const d = toDate(iso);
  if (!d) return String(iso);
  const day = `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`;
  return d.getFullYear() === new Date().getFullYear() ? day : `${day}.${d.getFullYear()}`;
}

const MONTHS: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };

/** Метка дня для осей графиков → «DD.MM». */
export function formatDayLabel(day: unknown): string {
  const d = toDate(day);
  if (d) return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`;
  const s = String(day ?? '');
  const loc = s.match(/\b([A-Z][a-z]{2})\s+(\d{1,2})/);
  if (loc && MONTHS[loc[1]]) return `${loc[2].padStart(2, '0')}.${MONTHS[loc[1]]}`;
  return s;
}

/** «DD.MM.YYYY». Невалидное → ''. */
export function formatDate(value: unknown): string {
  const d = toDate(value);
  return d ? `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}` : '';
}

/** «DD.MM.YYYY, HH:mm». Невалидное → ''. */
export function formatDateTime(value: unknown): string {
  const d = toDate(value);
  return d ? `${formatDate(d)}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : '';
}

/** Дата для чипа: «DD.MM.YYYY» или «DD.MM.YYYY HH:mm». Невалидное → исходная строка. */
export function formatDateForChip(value: string, withTime = false): string {
  if (!value) return value;
  const d = toDate(value);
  if (!d) return value;
  const date = `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
  if (!withTime) return date;
  return `${date} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Секунды → «3 ч 05 мин» / «12 мин».
 * compact=true → «1д 2ч 3м 4с»; 0 → '—'.
 */
export function formatDuration(seconds: number, compact = false): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  if (compact) {
    if (s <= 0) return '—';
    const days = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60), sec = s % 60;
    const parts: string[] = [];
    if (days > 0) parts.push(`${days}д`);
    if (h > 0) parts.push(`${h}ч`);
    if (m > 0) parts.push(`${m}м`);
    if ((sec > 0 && days === 0 && h === 0) || parts.length === 0) parts.push(`${sec}с`);
    return parts.join(' ');
  }
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h} ч ${String(m).padStart(2, '0')} мин` : `${m} мин`;
}

/** Число с разделителями разрядов. @default locale 'ru-RU' */
export function formatNumber(n: number, locale = 'ru-RU'): string {
  return Number(n || 0).toLocaleString(locale);
}

/** Диапазон «последние N дней + сегодня». @default days 13 */
export function defaultDateRange(days = 13, withTime = false): { from: string; to: string } {
  const to = new Date();
  const from = new Date(Date.now() - days * 86_400_000);
  return withTime
    ? { from: `${isoLocal(from)}T00:00`, to: `${isoLocal(to)}T23:59` }
    : { from: isoLocal(from), to: isoLocal(to) };
}

/** «H:MM» / «HH:MM:SS» / ISO → «HH:MM»; пусто → null. */
export function normalizeTime(val: string | null | undefined): string | null {
  if (!val) return null;
  const s = String(val);
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  const d = toDate(s);
  if (d) return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return s;
}

/* ─────────────── Наивные дата-время строки: пикер ↔ БД ─────────────── */

const HAS_TZ = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;
const NAIVE_DT = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/;

/**
 * Значение из БД или ISO → строка для `<CustomInput type="datetime">`.
 * Наивные строки берутся как есть (локальное время цеха), строки с зоной
 * и Date переводятся в локальное время браузера. Невалидное → ''.
 */
export function toDateTimeInputValue(value: unknown): string {
  if (value == null || value === '') return '';
  if (value instanceof Date) return isNaN(value.getTime()) ? '' : isoLocalDateTime(value);
  const s = String(value).trim();
  if (!s) return '';
  if (HAS_TZ.test(s)) {
    const d = toDate(s);
    return d ? isoLocalDateTime(d) : '';
  }
  const m = NAIVE_DT.exec(s);
  if (m) return `${m[1]}T${m[2] ?? '00'}:${m[3] ?? '00'}`;
  const d = toDate(s);
  return d ? isoLocalDateTime(d) : '';
}

/** Значение пикера → «YYYY-MM-DD HH:mm:ss» для бэкенда (без TZ-сдвига). */
export function toBackendDateTime(value: string): string {
  if (!value) return '';
  const s = String(value).trim();
  if (!s) return '';
  const fromLocal = (d: Date) =>
    `${isoLocal(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  if (HAS_TZ.test(s)) {
    const d = toDate(s);
    if (d) return fromLocal(d);
  }
  const m = NAIVE_DT.exec(s);
  if (m) return `${m[1]} ${m[2] ?? '00'}:${m[3] ?? '00'}:${m[4] ?? '00'}`;
  const d = toDate(s);
  return d ? fromLocal(d) : s;
}

/* ───────────────────────── Query params ───────────────────────── */

export type QueryArrayFormat = 'repeat' | 'comma' | 'bracket';

/**
 * Собирает URLSearchParams из объекта фильтров.
 * Пустые строки / null / undefined / пустые массивы пропускаются.
 */
export function buildQueryParams(
  filters: object,
  options: { arrayFormat?: QueryArrayFormat } = {},
): URLSearchParams {
  const { arrayFormat = 'repeat' } = options;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(filters) as Array<[string, unknown]>) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      const items = v.filter((x) => x !== undefined && x !== null && x !== '');
      if (!items.length) continue;
      if (arrayFormat === 'comma') p.set(k, items.join(','));
      else items.forEach((x) => p.append(arrayFormat === 'bracket' ? `${k}[]` : k, String(x)));
    } else p.append(k, String(v));
  }
  return p;
}

/* ───────────────────────── Чипсы фильтров ───────────────────────── */

/** «Label: value»; пусто → ''. */
export function buildTextChip(label: string, value: string): string {
  return value ? `${label}: ${value}` : '';
}

/** «Label: A, B, C +N»; пустой массив → ''. @default maxShown 3 */
export function buildMultiChip(label: string, values: string[], maxShown = 3): string {
  if (!values?.length) return '';
  return values.length <= maxShown
    ? `${label}: ${values.join(', ')}`
    : `${label}: ${values.slice(0, maxShown).join(', ')} +${values.length - maxShown}`;
}

/** Диапазон дат: «Дата: 01.10 – 08.10» / «Дата: с 01.10» / «Дата: до 08.10». */
export function buildDateChip(from: string, to: string, label = 'Дата', withTime = false): string {
  if (!from && !to) return '';
  const fmt = (v: string) => (withTime ? formatDateForChip(v, true) : fmtDay(v));
  if (from && !to) return `${label}: с ${fmt(from)}`;
  if (!from && to) return `${label}: до ${fmt(to)}`;
  const f = fmt(from), t = fmt(to);
  return f === t ? `${label}: ${f}` : `${label}: ${f} – ${t}`;
}

/** «Label: Да/Нет» для 'true' | 'false' | boolean. */
export function buildBoolChip(label: string, value: string | boolean | null | undefined): string {
  if (value === true || value === 'true') return `${label}: Да`;
  if (value === false || value === 'false') return `${label}: Нет`;
  return '';
}

/** «Label: подпись опции» — для селекта со списком options. */
export function buildSelectChip(label: string, value: string, options: { value: string; label: string }[]): string {
  if (!value) return '';
  return buildTextChip(label, options.find((o) => o.value === value)?.label ?? value);
}

/** Отбрасывает пустые чипсы. */
export function buildChips(...chips: Array<string | null | undefined | false>): string[] {
  return chips.filter((c): c is string => typeof c === 'string' && c.length > 0);
}

/** Считает активные фильтры. arrayCount: 'one' | 'items'. */
export function countActiveFilters(
  filters: object,
  options: { arrayCount?: 'one' | 'items' } = {},
): number {
  const { arrayCount = 'one' } = options;
  let n = 0;
  for (const v of Object.values(filters) as unknown[]) {
    if (Array.isArray(v)) n += arrayCount === 'items' ? v.length : v.length ? 1 : 0;
    else if (v !== undefined && v !== null && String(v).trim() !== '') n += 1;
  }
  return n;
}

/* ───────────────────────── Цвет ───────────────────────── */

function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** Стабильная пара цветов (текст + подложка) по id. */
export function generateTemplateColor(id: number | string): { color: string; backgroundColor: string } {
  const seed = typeof id === 'number' ? id : hashString(id);
  const hue = Math.round(((seed * 0.618033988749895) % 1) * 360 + 360) % 360;
  return { color: `hsl(${hue}, 70%, 55%)`, backgroundColor: `hsla(${hue}, 70%, 65%, 0.25)` };
}

/* ───────────────────────── Файлы ───────────────────────── */

/** Скачивает Blob как файл. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ───────────────────────── VIN / QR ───────────────────────── */

const CYR_TO_LAT: Record<string, string> = {
  'й': 'q', 'ц': 'w', 'у': 'e', 'к': 'r', 'е': 't', 'н': 'y', 'г': 'u', 'ш': 'i', 'щ': 'o', 'з': 'p', 'х': '[', 'ъ': ']',
  'ф': 'a', 'ы': 's', 'в': 'd', 'а': 'f', 'п': 'g', 'р': 'h', 'о': 'j', 'л': 'k', 'д': 'l', 'ж': ';', 'э': "'",
  'я': 'z', 'ч': 'x', 'с': 'c', 'м': 'v', 'и': 'b', 'т': 'n', 'ь': 'm', 'б': ',', 'ю': '.', 'ё': '`',
  'Й': 'Q', 'Ц': 'W', 'У': 'E', 'К': 'R', 'Е': 'T', 'Н': 'Y', 'Г': 'U', 'Ш': 'I', 'Щ': 'O', 'З': 'P', 'Х': '[', 'Ъ': ']',
  'Ф': 'A', 'Ы': 'S', 'В': 'D', 'А': 'F', 'П': 'G', 'Р': 'H', 'О': 'J', 'Л': 'K', 'Д': 'L', 'Ж': ';', 'Э': "'",
  'Я': 'Z', 'Ч': 'X', 'С': 'C', 'М': 'V', 'И': 'B', 'Т': 'N', 'Ь': 'M', 'Б': ',', 'Ю': '.', 'Ё': '`',
};

/** Кириллица → латиница по физической клавише QWERTY/ЙЦУКЕН. */
export function convertCyrillicToLatin(text: string): string {
  return String(text ?? '').split('').map((ch) => CYR_TO_LAT[ch] ?? ch).join('');
}

/** Нормализация VIN: раскладка, без пробелов, верхний регистр. */
export function normalizeVin(raw: unknown): string {
  return convertCyrillicToLatin(String(raw ?? '')).replace(/\s+/g, '').toUpperCase();
}

/** Полезная нагрузка QR компонента: «10#<partno>$11#ASSYREQ$12#<serial:12>$». */
export function buildQrAssemblyString(partno: string, serial: number): string {
  const n = Number(serial);
  const safe = Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
  return `10#${String(partno ?? '')}$11#ASSYREQ$12#${String(safe).padStart(12, '0')}$`;
}

/* ───────────────────────── Колонки таблицы ───────────────────────── */

/**
 * Читает сохранённые `<Table persistKey>` порядок/видимость колонок.
 * Ключ — из storage.ts (L10): тот же, что пишет Table.
 */
export function readTableColumns(
  persistKey: string,
  allKeys: string[],
  pinnedKeys: string[] = [],
): { order: string[]; visible: string[] } {
  const pinned = new Set(pinnedKeys);
  const base = allKeys.filter((k) => !pinned.has(k));
  let order = [...base], visible = [...base];

  const parsed = readStoredJson<any>(tableColumnsKey(persistKey));
  if (Array.isArray(parsed?.order)) {
    const set = new Set(base);
    const stored = new Set<string>(parsed.order);
    order = parsed.order.filter((k: string) => set.has(k));
    const added = base.filter((k) => !stored.has(k));
    order.push(...added);
    if (Array.isArray(parsed?.visible)) {
      visible = parsed.visible.filter((k: string) => set.has(k));
      visible.push(...added.filter((k) => !visible.includes(k)));
    } else visible = [...order];
  }
  return { order: [...order, ...pinnedKeys], visible: [...visible, ...pinnedKeys] };
}

/* ───────────────────────── Трекер сессии ───────────────────────── */

export interface UseSessionTrackerOptions {
  /** Axios-клиент. По умолчанию — клиент модуля или глобальный axios. */
  client?: AxiosInstance;
  /** URL открытия сессии. @default '/api/usage/session/start' */
  startUrl?: string;
  /** URL heartbeat. @default '/api/usage/session/heartbeat' */
  heartbeatUrl?: string;
  /** URL закрытия сессии. @default '/api/usage/session/end' */
  endUrl?: string;
  /** Интервал heartbeat, мс. @default 60_000 */
  heartbeatMs?: number;
  /** Сколько «молчания» перестаёт считаться активностью, мс. @default 300_000 */
  idleMs?: number;
  /** Внешнее отключение. @default true */
  enabled?: boolean;
  /**
   * Закрывать сессию при уходе со страницы (старое поведение).
   * По умолчанию false: уход шлёт heartbeat, сессия остаётся открытой
   * и переиспользуется после F5 — счётчик сессий не завышается.
   * Закрытие делает logout. @default false
   */
  endOnUnload?: boolean;
  /**
   * Окно подавления повторного start (StrictMode / повторный монтаж), мс.
   * @default 2000
   */
  startDedupeMs?: number;
}

/** Ключ → время последнего start: гасит двойной вызов в StrictMode. */
const sessionStartAt = new Map<string, number>();

/** POST «на уходе»: sendBeacon, при отказе — fetch(keepalive). */
function beaconPost(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      if (navigator.sendBeacon(url)) return;
    }
  } catch { /* ignore */ }
  try {
    void fetch(url, { method: 'POST', credentials: 'include', keepalive: true }).catch(() => {});
  } catch { /* ignore */ }
}

/**
 * Открывает сессию, шлёт heartbeat и корректно переживает перезагрузку.
 * Heartbeat — только при видимой вкладке и активности за последние idleMs.
 * Смена userKey (вход/выход) переоткрывает сессию.
 */
export function useSessionTracker(
  userKey: string | number | null,
  {
    client, startUrl = '/api/usage/session/start', heartbeatUrl = '/api/usage/session/heartbeat',
    endUrl = '/api/usage/session/end', heartbeatMs = 60_000, idleMs = 300_000, enabled = true,
    endOnUnload = false, startDedupeMs = 2000,
  }: UseSessionTrackerOptions = {},
): void {
  const ctxClient = useContext(FetchClientContext);
  const http = client ?? ctxClient ?? axios;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    let last = Date.now();
    const onActivity = () => { last = Date.now(); };
    const activeRecently = () => Date.now() - last <= idleMs;

    const onVisibility = () => {
      if (document.visibilityState === 'visible') { last = Date.now(); return; }
      if (activeRecently()) beaconPost(heartbeatUrl);
    };

    // L1: pagehide вместо beforeunload; heartbeat вместо end — сессия
    // остаётся открытой и переиспользуется после перезагрузки страницы.
    const onPageHide = () => {
      if (endOnUnload) { beaconPost(endUrl); return; }
      if (activeRecently()) beaconPost(heartbeatUrl);
    };

    window.addEventListener('mousemove', onActivity);
    window.addEventListener('keydown', onActivity);
    window.addEventListener('click', onActivity);
    window.addEventListener('scroll', onActivity, true);
    window.addEventListener('touchstart', onActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    const key = `${String(userKey ?? 'anon')}|${startUrl}`;
    const now = Date.now();
    if (now - (sessionStartAt.get(key) ?? 0) > startDedupeMs) {
      if (sessionStartAt.size > 20) sessionStartAt.clear();
      sessionStartAt.set(key, now);
      void http.post(startUrl).catch(() => {});
    }

    const hb = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || !activeRecently()) return;
      void http.post(heartbeatUrl).catch(() => {});
    }, heartbeatMs);

    return () => {
      window.clearInterval(hb);
      window.removeEventListener('mousemove', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('click', onActivity);
      window.removeEventListener('scroll', onActivity, true);
      window.removeEventListener('touchstart', onActivity);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [userKey, enabled, http, startUrl, heartbeatUrl, endUrl, heartbeatMs, idleMs, endOnUnload, startDedupeMs]);
}
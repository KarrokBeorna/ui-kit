// hooks.ts - UI Kit
// hooks.ts — публичные хуки общего назначения + внутренние утилиты библиотеки.
//
// ИЗМЕНЕНИЯ (L2 — текст ошибки не теряется):
//  • describeFetchError / describeFetchErrorAsync больше НЕ выбрасывают
//    серверный текст длиннее 200 символов. Он нормализуется (пробелы, trim)
//    и усекается с «…» — смысл сообщения доходит до пользователя.
//    HTML-страницы ошибок (Express default) по-прежнему отсеиваются.
//  • Добавлен разбор обычного Error (не axios): mutationFn, бросивший
//    Error('Формат .xls не поддерживается'), теперь показывает это текст,
//    а не безликую заглушку.
//
// ИЗМЕНЕНИЯ (L3 — отмена ≠ ошибка):
//  • useMutation получил AbortController: сигнал автоматически подмешивается
//    в config всех запросов клиента (Proxy), поэтому сигнатура
//    mutationFn(client, ...args) НЕ изменилась — 14 проектов не правятся.
//  • run() возвращает { ok, data, error, canceled, superseded }: отменённый
//    или вытесненный более новым вызов больше не выглядит как ошибка —
//    тост не показывается, onError не вызывается, модалка не «успешно закрывается».
//  • Добавлены abort(), reset(), опции abortPrevious / abortOnUnmount / onCancel.
//    Размонтирование отменяет in-flight и не пишет состояние в мёртвый компонент.
//
// ИЗМЕНЕНИЯ (L9 — автофокус не воюет с пользователем):
//  • useAutofocus паузится при активном выделении текста и в течение
//    activityPauseMs после скролла/колеса/нажатия — фокус не вырывает
//    у человека, который читает таблицу или копирует значение.
//    Плюс не фокусируем скрытую вкладку.
//
// Ранее: FetchClientContext / useHttpClient, useModalForm, useAutoRefresh,
// useDebouncedValue, useResizeObserver, useStyleTag, useIsoLayoutEffect,
// watchLayout, isOverlayOpen, useScrollGuard, useFullscreen, useOverlayLayer,
// useHistoryBackClose, usePageVisibility, useDebouncedCallback, useFetch.
import {
  createContext, useCallback, useContext, useEffect, useInsertionEffect, useLayoutEffect,
  useRef, useState, type RefObject,
} from 'react';
import axios, { type AxiosInstance } from 'axios';

/* ───────────────────────── HTTP-клиент ───────────────────────── */

/**
 * Клиент axios, заданный провайдером приложения (createAppModule → AppProvider).
 * null → глобальный axios.
 */
export const FetchClientContext = createContext<AxiosInstance | null>(null);

/**
 * HTTP-клиент для ручных запросов.
 * Цепочка: options.client → клиент модуля (AppProvider) → глобальный axios.
 */
export function useHttpClient(client?: AxiosInstance): AxiosInstance {
  const ctxClient = useContext(FetchClientContext);
  return client ?? ctxClient ?? axios;
}

/* ───────────────────────── Инъекция стилей ───────────────────────── */

/** Идемпотентно инжектит <style id> в <head>. */
export function useStyleTag(id: string, css: string): void {
  useInsertionEffect(() => {
    if (typeof document === 'undefined' || document.getElementById(id)) return;
    const el = document.createElement('style');
    el.id = id; el.textContent = css;
    document.head.appendChild(el);
  }, [id, css]);
}

/** useLayoutEffect на клиенте, useEffect на сервере. */
export const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/* ───────────────────────── Наблюдатель геометрии ───────────────────────── */

/**
 * Вызывает cb при изменении размера ИЛИ позиции элемента: ResizeObserver
 * на элементе и предках, scroll (capture), resize, visualViewport, конец
 * CSS-переходов/анимаций. Возвращает функцию отписки.
 */
export function watchLayout(el: HTMLElement, cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => cb()) : null;
  if (ro) { let p: HTMLElement | null = el; while (p) { ro.observe(p); p = p.parentElement; } }
  const onScroll = () => cb();
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', cb);
  const vv = window.visualViewport;
  vv?.addEventListener('resize', cb);
  vv?.addEventListener('scroll', cb);
  document.addEventListener('transitionend', onScroll, true);
  document.addEventListener('animationend', onScroll, true);
  return () => {
    ro?.disconnect();
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', cb);
    vv?.removeEventListener('resize', cb);
    vv?.removeEventListener('scroll', cb);
    document.removeEventListener('transitionend', onScroll, true);
    document.removeEventListener('animationend', onScroll, true);
  };
}

/* ───────────────────────── Scroll lock (со счётчиком) ───────────────────────── */

let scrollLockCount = 0;
let scrollLockPrevOverflow = '';
let scrollLockPrevPadding = '';

/** Блокирует прокрутку body, пока активен хотя бы один оверлей. */
export function useBodyScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    if (scrollLockCount === 0) {
      scrollLockPrevOverflow = document.body.style.overflow;
      scrollLockPrevPadding = document.body.style.paddingRight;
      const scrollbar = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = 'hidden';
      if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    }
    scrollLockCount += 1;
    return () => {
      scrollLockCount = Math.max(0, scrollLockCount - 1);
      if (scrollLockCount === 0) {
        document.body.style.overflow = scrollLockPrevOverflow;
        document.body.style.paddingRight = scrollLockPrevPadding;
      }
    };
  }, [active]);
}

/* ───────────────────────── Единый стек оверлеев ───────────────────────── */

export const OVERLAY_BASE_Z = 1000;
export const OVERLAY_Z_STEP = 10;

let overlaySeq = 0;
const overlayStack: number[] = [];
const overlaySubscribers = new Set<() => void>();
const notifyOverlayStack = () => { overlaySubscribers.forEach((fn) => fn()); };

export interface OverlayLayer {
  zIndex: number;
  depth: number;
  isTopmost: () => boolean;
}

/** Регистрирует оверлей в общем стеке и выдаёт его z-index. */
export function useOverlayLayer(isOpen: boolean): OverlayLayer {
  const idRef = useRef(0);
  if (idRef.current === 0) idRef.current = ++overlaySeq;
  const [layer, setLayer] = useState({ zIndex: OVERLAY_BASE_Z, depth: 0 });

  useEffect(() => {
    const id = idRef.current;
    const sync = () => {
      const idx = overlayStack.indexOf(id);
      const next = {
        zIndex: OVERLAY_BASE_Z + Math.max(0, idx) * OVERLAY_Z_STEP,
        depth: Math.max(0, idx),
      };
      setLayer((prev) => (prev.zIndex === next.zIndex && prev.depth === next.depth ? prev : next));
    };
    overlaySubscribers.add(sync);
    if (isOpen) { overlayStack.push(id); notifyOverlayStack(); }
    sync();
    return () => {
      overlaySubscribers.delete(sync);
      const i = overlayStack.lastIndexOf(id);
      if (i !== -1) { overlayStack.splice(i, 1); notifyOverlayStack(); }
    };
  }, [isOpen]);

  const isTopmost = useCallback(
    () => overlayStack[overlayStack.length - 1] === idRef.current,
    [],
  );
  return { zIndex: layer.zIndex, depth: layer.depth, isTopmost };
}

/* ───────────────────────── Оверлеи / авто-refresh ───────────────────────── */

const OVERLAY_SELECTORS = '[data-modal="true"],[data-dropdown="true"],[role="dialog"],[aria-modal="true"],dialog[open]';

/** Открыт ли сейчас модал / дропдаун / любой другой оверлей. */
export function isOverlayOpen(): boolean {
  return typeof document !== 'undefined' && !!document.querySelector(OVERLAY_SELECTORS);
}

export interface UseAutoRefreshOptions {
  /** Интервал между обновлениями, мс. @default 30_000 */
  intervalMs?: number;
  /** Внешняя пауза. */
  paused?: boolean;
  /** Джиттер [0, jitterMs] — против синхронных залпов. @default 1000 */
  jitterMs?: number;
}

/** Периодически вызывает refetch, пока вкладка видима и нет оверлеев. */
export function useAutoRefresh(
  refetch: () => void | Promise<void>,
  { intervalMs = 30_000, paused = false, jitterMs = 1000 }: UseAutoRefreshOptions = {},
): void {
  const ref = useRef(refetch);
  ref.current = refetch;
  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      if (document.hidden || isOverlayOpen()) return;
      void ref.current();
    }, intervalMs + Math.random() * jitterMs);
    return () => window.clearInterval(id);
  }, [intervalMs, paused, jitterMs]);
}

/* ───────────────────────── Автофокус ───────────────────────── */

export interface UseAutofocusOptions {
  /** Интервал попыток вернуть фокус, мс. @default 5000 */
  intervalMs?: number;
  /** Не перехватывать фокус, пока пользователь печатает в другом поле. @default true */
  skipWhenEditing?: boolean;
  /** Не перехватывать фокус при активном выделении текста. @default true */
  respectSelection?: boolean;
  /**
   * Пауза после скролла / колеса / нажатия клавиши / касания, мс.
   * Пока человек листает таблицу, фокус не вырывается. 0 — выключить.
   * @default 1500
   */
  activityPauseMs?: number;
  /** Внешняя пауза. */
  paused?: boolean;
}

/**
 * Возвращает фокус на input (сканер штрихкодов, кассовый ввод),
 * но не воюет с пользователем: пропускает оверлеи, контекстное меню,
 * чужой ввод, выделение текста, недавний скролл и скрытую вкладку.
 */
export function useAutofocus(
  inputRef: RefObject<HTMLInputElement | null>,
  {
    intervalMs = 5000, skipWhenEditing = true, respectSelection = true,
    activityPauseMs = 1500, paused = false,
  }: UseAutofocusOptions = {},
): void {
  useEffect(() => {
    if (paused) return;
    let contextMenuOpen = false;
    let lastActivity = 0;

    const onCtx = () => { contextMenuOpen = true; };
    const reset = () => { contextMenuOpen = false; };
    const onActivity = () => { lastActivity = Date.now(); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') contextMenuOpen = false;
      lastActivity = Date.now();
    };
    const onScroll = () => { contextMenuOpen = false; lastActivity = Date.now(); };

    window.addEventListener('contextmenu', onCtx);
    window.addEventListener('mousedown', reset);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('wheel', onActivity, { passive: true });
    window.addEventListener('pointerdown', onActivity, true);
    window.addEventListener('touchstart', onActivity, { passive: true });

    const hasTextSelection = (): boolean => {
      if (!respectSelection || typeof document === 'undefined') return false;
      const sel = document.getSelection?.();
      return !!sel && !sel.isCollapsed && sel.toString().trim().length > 0;
    };

    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (activityPauseMs > 0 && Date.now() - lastActivity < activityPauseMs) return;
      if (hasTextSelection()) return;

      const input = inputRef.current;
      if (contextMenuOpen || isOverlayOpen() || !input || input.disabled || input.readOnly) return;
      if (document.activeElement === input) return;

      if (skipWhenEditing) {
        const a = document.activeElement as HTMLElement | null;
        const tag = a?.tagName?.toLowerCase();
        if (a && a !== document.body && (tag === 'input' || tag === 'textarea' || tag === 'select' || a.isContentEditable)) return;
      }
      input.focus();
    }, intervalMs);

    return () => {
      window.clearInterval(id);
      window.removeEventListener('contextmenu', onCtx);
      window.removeEventListener('mousedown', reset);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('wheel', onActivity);
      window.removeEventListener('pointerdown', onActivity, true);
      window.removeEventListener('touchstart', onActivity);
    };
  }, [inputRef, intervalMs, skipWhenEditing, respectSelection, activityPauseMs, paused]);
}

/* ───────────────────────── Дебаунс значения ───────────────────────── */

/** Значение, «успокаивающееся» через delayMs. Для запросов — useFetch({ debounceMs }). */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (delayMs <= 0) { setDebounced(value); return; }
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

/* ───────────────────────── Размер элемента ───────────────────────── */

/** Отслеживает размер DOM-элемента (SSR-safe). До первого измерения — { 0, 0 }. */
export function useResizeObserver<T extends HTMLElement>(
  ref: RefObject<T | null>, debounceMs = 100,
): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const { width, height } = entry.contentRect;
        setSize((p) => (p.width === width && p.height === height ? p : { width, height }));
      }, debounceMs);
    });
    ro.observe(node);
    const r = node.getBoundingClientRect();
    setSize({ width: r.width, height: r.height });
    return () => { if (timer) clearTimeout(timer); ro.disconnect(); };
  }, [ref, debounceMs]);
  return size;
}

/* ───────────────────────── Форма в модалке ───────────────────────── */

/**
 * Состояние формы внутри модалки: сброс при открытии и при смене содержимого
 * initialData, isDirty, reset. Ссылочная нестабильность initialData не сбрасывает ввод.
 */
export function useModalForm<T extends Record<string, any>>(
  isOpen: boolean, initialData: Partial<T> | null, defaults: T,
) {
  const defaultsRef = useRef(defaults); defaultsRef.current = defaults;
  const initialRef = useRef(initialData); initialRef.current = initialData;

  const build = useCallback((): T => {
    const base = defaultsRef.current;
    const src = initialRef.current;
    const out: Record<string, any> = { ...base };
    if (src) for (const k of Object.keys(base)) if (k in src) out[k] = (src as any)[k];
    return out as T;
  }, []);

  const [form, setForm] = useState<T>(build);
  const [snapshot, setSnapshot] = useState<T>(build);
  const initialKey = JSON.stringify(initialData ?? null);

  useEffect(() => {
    if (!isOpen) return;
    const next = build();
    setForm(next); setSnapshot(next);
  }, [isOpen, initialKey, build]);

  const setField = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  const reset = useCallback(() => { const next = build(); setForm(next); setSnapshot(next); }, [build]);
  const isDirty = JSON.stringify(form) !== JSON.stringify(snapshot);
  return { form, setForm, setField, reset, isDirty };
}

/* ───────────────────────── Ошибки запросов ───────────────────────── */

export interface FetchErrorInfo {
  url: string;
  status: number | null;
}

type FetchErrorHandler = (message: string, info: FetchErrorInfo) => void;
let fetchErrorHandler: FetchErrorHandler | null = null;

/** Глобальный показ ошибок загрузки. Возвращает функцию отписки. */
export function setFetchErrorHandler(handler: FetchErrorHandler | null): () => void {
  fetchErrorHandler = handler;
  return () => { if (fetchErrorHandler === handler) fetchErrorHandler = null; };
}

/** Максимальная длина серверного текста в тосте (обрезаем с «…», не выбрасываем). */
const SERVER_TEXT_MAX = 240;

/** Технические строки axios, которые пользователю показывать бессмысленно. */
const TECHNICAL_ERROR = /^(network error|request failed with status code \d+|timeout of \d+ms exceeded|canceled|aborted)$/i;

/**
 * Нормализует серверный/пользовательский текст ошибки:
 * схлопывает пробелы, отсеивает HTML-страницы и усекает длинное с «…».
 * Раньше текст > 200 символов выбрасывался целиком — пользователь видел заглушку.
 */
function cleanErrorText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/^<!doctype html|^<html|^<\?xml/i.test(s)) return '';
  if (TECHNICAL_ERROR.test(s)) return '';
  return s.length > SERVER_TEXT_MAX ? `${s.slice(0, SERVER_TEXT_MAX - 1).trimEnd()}…` : s;
}

/** Текст ошибки из тела ответа axios (объект, строка). */
function serverTextOf(data: unknown): string {
  if (typeof data === 'string') return cleanErrorText(data);
  if (data && typeof data === 'object') {
    const d = data as { error?: unknown; message?: unknown };
    return cleanErrorText(d.error) || cleanErrorText(d.message);
  }
  return '';
}

/** Разбор ошибки запроса в понятное сообщение + HTTP-статус. */
export function describeFetchError(e: unknown): { message: string; status: number | null } {
  if (axios.isAxiosError(e)) {
    const status = e.response?.status ?? null;
    const serverText = serverTextOf(e.response?.data);
    if (serverText) return { message: serverText, status };

    if (e.code === 'ECONNABORTED') return { message: 'Сервер не отвечает — превышено время ожидания', status };
    if (!e.response) return { message: 'Нет соединения с сервером', status: null };
    if (status === 401) return { message: 'Сессия истекла — войдите заново', status };
    if (status === 403) return { message: 'Недостаточно прав для загрузки данных', status };
    if (status === 404) return { message: 'Данные не найдены (404)', status };
    if (status === 429) return { message: 'Слишком много запросов — повторите через минуту', status };
    if (status && status >= 500) return { message: `Ошибка сервера (${status}). Попробуйте позже`, status };
    return { message: `Не удалось загрузить данные (${status ?? 'сеть'})`, status };
  }

  // Обычный Error из mutationFn (парсинг файла, валидация) — текст сохраняем.
  if (e instanceof Error) {
    const text = cleanErrorText(e.message);
    if (text) return { message: text, status: null };
  }
  return { message: 'Не удалось загрузить данные', status: null };
}

/**
 * Асинхронная версия: умеет читать серверную ошибку из Blob-ответа
 * (экспорт с responseType: 'blob'). Длинный текст усекается, а не теряется.
 */
export async function describeFetchErrorAsync(
  e: unknown,
): Promise<{ message: string; status: number | null }> {
  if (axios.isAxiosError(e)) {
    const status = e.response?.status ?? null;
    const data = e.response?.data;
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      try {
        const text = await data.text();
        if (text) {
          try {
            const json = JSON.parse(text);
            const fromJson = serverTextOf(json);
            if (fromJson) return { message: fromJson, status };
          } catch { /* не JSON — показываем текст как есть */ }
          const plain = cleanErrorText(text);
          if (plain) return { message: plain, status };
        }
      } catch { /* не удалось прочитать Blob */ }
    }
  }
  return describeFetchError(e);
}

/* ───────────────────────── GET-запросы ───────────────────────── */

export interface UseFetchOptions<T> {
  /** Дебаунс изменения url/params, мс. Первый запрос — сразу. @default 0 */
  debounceMs?: number;
  /** Начальное значение data до первого ответа. */
  initialData?: T | null;
  /** Не делать автоматический запрос — только через refetch(). */
  skip?: boolean;
  /** Преобразование ответа. */
  select?: (raw: T) => T;
  /** Сбрасывать data при url === null. @default false */
  resetOnNull?: boolean;
  /** Явный axios-клиент. */
  client?: AxiosInstance;
  /** Не показывать ошибку глобально (тостом). @default false */
  silent?: boolean;
}

export interface UseFetchResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  status: number | null;
  /** Принудительный запрос без дебаунса; отменяет текущий in-flight. */
  refetch: () => Promise<void>;
}

function serializeParams(params?: Record<string, any> | URLSearchParams | null): string {
  if (!params) return '';
  if (params instanceof URLSearchParams) return params.toString();
  const parts: string[] = [];
  for (const k of Object.keys(params).sort()) {
    const v = params[k];
    if (v === undefined || v === null) continue;
    for (const item of Array.isArray(v) ? v : [v]) {
      if (item === undefined || item === null) continue;
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(item))}`);
    }
  }
  return parts.join('&');
}

function isAbortError(e: unknown): boolean {
  if (axios.isCancel(e)) return true;
  const a = e as any;
  return !!a && (a.code === 'ERR_CANCELED' || a.name === 'AbortError' || a.name === 'CanceledError');
}

/**
 * GET-запрос с защитой от гонок, отменой in-flight, дебаунсом и состоянием загрузки.
 * Ошибка попадает в error/status И в глобальный обработчик (тост), если не silent.
 */
export function useFetch<T = any>(
  url: string | null,
  params?: Record<string, any> | URLSearchParams,
  options: UseFetchOptions<T> = {},
): UseFetchResult<T> {
  const { debounceMs = 0, initialData, skip = false, select, resetOnNull = false, client, silent = false } = options;
  const ctxClient = useContext(FetchClientContext);
  const http = client ?? ctxClient ?? axios;

  const [data, setData] = useState<T | null>(initialData !== undefined ? initialData : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);

  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const paramsRef = useRef(params); paramsRef.current = params;
  const selectRef = useRef(select); selectRef.current = select;
  const initialRef = useRef(initialData); initialRef.current = initialData;
  const silentRef = useRef(silent); silentRef.current = silent;

  const paramsKey = serializeParams(params);
  const urlKey = url ?? '';

  const fetchData = useCallback(async (signal?: AbortSignal) => {
    if (!urlKey) return;
    const reqId = ++reqIdRef.current;
    setLoading(true); setError(null); setStatus(null);
    try {
      const res = await http.get<T>(urlKey, { params: paramsRef.current, signal });
      if (reqId !== reqIdRef.current) return;
      setData(selectRef.current ? selectRef.current(res.data) : res.data);
    } catch (e) {
      if (isAbortError(e) || reqId !== reqIdRef.current) return;
      const { message, status: st } = describeFetchError(e);
      setError(message); setStatus(st);
      if (!silentRef.current) {
        try { fetchErrorHandler?.(message, { url: urlKey, status: st }); } catch { /* ignore */ }
      }
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [urlKey, http]);

  const firstRun = useRef(true);
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (!url) {
      setLoading(false); setError(null); setStatus(null);
      if (resetOnNull) setData(initialRef.current !== undefined ? initialRef.current : null);
      return;
    }
    if (skip) return;
    const delay = firstRun.current ? 0 : debounceMs;
    firstRun.current = false;
    const controller = new AbortController();
    const run = () => { abortRef.current = controller; void fetchData(controller.signal); };
    if (delay > 0) {
      const timer = window.setTimeout(run, delay);
      return () => { window.clearTimeout(timer); controller.abort(); };
    }
    run();
    return () => controller.abort();
  }, [url, paramsKey, debounceMs, skip, resetOnNull, fetchData]);

  const refetch = useCallback(async () => {
    if (!url) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    await fetchData(controller.signal);
  }, [url, fetchData]);

  return { data, loading, error, status, refetch };
}

/* ───────────────────────── Защита от ложного тача при скролле ───────────────────────── */

export interface ScrollGuardResult {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: (e: React.PointerEvent) => void;
  isScrolling: () => boolean;
  reset: () => void;
}

/** Отличает скролл-жест от тапа по порогу смещения. */
export function useScrollGuard(threshold = 10): ScrollGuardResult {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const scrolling = useRef(false);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    scrolling.current = false;
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!start.current || e.pointerId !== start.current.id) return;
    const dx = Math.abs(e.clientX - start.current.x);
    const dy = Math.abs(e.clientY - start.current.y);
    if (dx > threshold || dy > threshold) scrolling.current = true;
  }, [threshold]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (e.pointerId !== start.current?.id) return;
    requestAnimationFrame(() => { scrolling.current = false; start.current = null; });
  }, []);

  const isScrolling = useCallback(() => scrolling.current, []);
  const reset = useCallback(() => { scrolling.current = false; start.current = null; }, []);
  return { onPointerDown, onPointerMove, onPointerUp, isScrolling, reset };
}

/* ───────────────────────── Полноэкранный режим ───────────────────────── */

export interface UseFullscreenResult {
  isFullscreen: boolean;
  isSupported: boolean;
  enter: () => Promise<void>;
  exit: () => Promise<void>;
  toggle: () => Promise<void>;
}

function currentFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const d = document as any;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? d.msFullscreenElement ?? null;
}

/** Управление полноэкранным режимом браузера с учётом префиксов. */
export function useFullscreen(): UseFullscreenResult {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => !!currentFullscreenElement());
  const isSupported = typeof document !== 'undefined' && (() => {
    const el = document.documentElement as any;
    return !!(el.requestFullscreen ?? el.webkitRequestFullscreen ?? el.msRequestFullscreen);
  })();

  const enter = useCallback(async () => {
    if (typeof document === 'undefined') return;
    const el = document.documentElement as any;
    const rfs = el.requestFullscreen ?? el.webkitRequestFullscreen ?? el.msRequestFullscreen;
    if (!rfs) return;
    try { await rfs.call(el); } catch { /* ignore */ }
    setIsFullscreen(!!currentFullscreenElement());
  }, []);

  const exit = useCallback(async () => {
    if (typeof document === 'undefined') return;
    const doc = document as any;
    if (currentFullscreenElement()) {
      const efs = document.exitFullscreen ?? doc.webkitExitFullscreen ?? doc.msExitFullscreen;
      try { if (efs) await efs.call(document); } catch { /* ignore */ }
    }
    setIsFullscreen(!!currentFullscreenElement());
  }, []);

  const toggle = useCallback(async () => {
    if (currentFullscreenElement()) await exit(); else await enter();
  }, [enter, exit]);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!currentFullscreenElement());
    handler();
    document.addEventListener('fullscreenchange', handler);
    document.addEventListener('webkitfullscreenchange', handler);
    document.addEventListener('MSFullscreenChange', handler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      document.removeEventListener('webkitfullscreenchange', handler);
      document.removeEventListener('MSFullscreenChange', handler);
    };
  }, []);

  return { isFullscreen, isSupported, enter, exit, toggle };
}

/* ───────────────────── Кнопка «Назад» и модалки ───────────────────── */

const backStack: string[] = [];
const backHandlers = new Map<string, () => void>();
let backArmed = false;
let backIgnorePop = 0;
let backDisarmTimer: number | null = null;
let backSeq = 0;
let backListenerInstalled = false;

function armBackEntry(): void {
  if (typeof window === 'undefined' || backArmed) return;
  window.history.pushState({ kbsModal: true }, '');
  backArmed = true;
}
function cancelBackDisarm(): void {
  if (backDisarmTimer !== null) { window.clearTimeout(backDisarmTimer); backDisarmTimer = null; }
}
function scheduleBackDisarm(): void {
  cancelBackDisarm();
  backDisarmTimer = window.setTimeout(() => {
    backDisarmTimer = null;
    if (backStack.length === 0 && backArmed) {
      backArmed = false;
      backIgnorePop += 1;
      window.history.back();
    }
  }, 0);
}
function installBackListener(): void {
  if (backListenerInstalled || typeof window === 'undefined') return;
  backListenerInstalled = true;
  window.addEventListener('popstate', () => {
    if (backIgnorePop > 0) { backIgnorePop -= 1; backArmed = false; return; }
    backArmed = false;
    const id = backStack[backStack.length - 1];
    if (!id) return;
    backStack.pop();
    const handler = backHandlers.get(id);
    backHandlers.delete(id);
    handler?.();
    if (backStack.length > 0) armBackEntry();
  });
}

/** Аппаратная «Назад» закрывает верхнюю модалку вместо ухода со страницы. */
export function useHistoryBackClose(isOpen: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const idRef = useRef('');
  if (!idRef.current) idRef.current = `kbs-back-${++backSeq}`;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    installBackListener();
    cancelBackDisarm();
    const id = idRef.current;
    backHandlers.set(id, () => onCloseRef.current());
    backStack.push(id);
    armBackEntry();
    return () => {
      const i = backStack.lastIndexOf(id);
      if (i !== -1) backStack.splice(i, 1);
      backHandlers.delete(id);
      if (backStack.length === 0) scheduleBackDisarm();
    };
  }, [isOpen]);
}

/** true, когда вкладка видима. Для паузы поллинга в фоне. */
export function usePageVisibility(): boolean {
  const [visible, setVisible] = useState(() =>
    typeof document !== 'undefined' ? !document.hidden : true,
  );
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handler = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', handler);
    handler();
    return () => document.removeEventListener('visibilitychange', handler);
  }, []);
  return visible;
}

/** Дебаунс ФУНКЦИИ с cancel() и flush(). */
export function useDebouncedCallback<T extends (...args: any[]) => any>(
  fn: T,
  delayMs = 300,
): ((...args: Parameters<T>) => void) & { cancel: () => void; flush: () => void } {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const timerRef = useRef<number | null>(null);
  const argsRef = useRef<Parameters<T> | null>(null);

  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const flush = useCallback(() => {
    if (timerRef.current !== null && argsRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
      fnRef.current(...argsRef.current);
      argsRef.current = null;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  const debounced = useCallback(
    (...args: Parameters<T>) => {
      argsRef.current = args;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (delayMs <= 0) {
        fnRef.current(...args);
        argsRef.current = null;
        return;
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (argsRef.current) {
          fnRef.current(...argsRef.current);
          argsRef.current = null;
        }
      }, delayMs);
    },
    [delayMs],
  );

  return Object.assign(debounced, { cancel, flush });
}

/* ───────────────────────── Мутации ───────────────────────── */

/** Позиция config в аргументах методов axios. */
const SIGNAL_CONFIG_INDEX: Record<string, number> = {
  request: 0,
  get: 1, delete: 1, head: 1, options: 1,
  post: 2, put: 2, patch: 2, postForm: 2, putForm: 2, patchForm: 2,
};

function mergeSignal(config: unknown, signal: AbortSignal): any {
  const cfg = config && typeof config === 'object' ? (config as Record<string, unknown>) : {};
  // Явный сигнал потребителя приоритетнее — он управляет отменой сам.
  return cfg.signal ? cfg : { ...cfg, signal };
}

/**
 * Клиент с автоматически подмешанным AbortSignal во все запросы.
 * Сигнатура mutationFn(client, ...args) не меняется — существующий код
 * получает отмену «бесплатно», без правок на страницах.
 */
function withRequestSignal(client: AxiosInstance, signal: AbortSignal): AxiosInstance {
  if (typeof Proxy === 'undefined') return client;
  return new Proxy(client, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== 'function') return value;
      const key = String(prop);
      const idx = SIGNAL_CONFIG_INDEX[key];
      if (idx === undefined) return value.bind(target);
      return (...args: any[]) => {
        const next = [...args];
        if (key === 'request') {
          if (next[0] && typeof next[0] === 'object') next[0] = mergeSignal(next[0], signal);
          else next[1] = mergeSignal(next[1], signal);
        } else {
          next[idx] = mergeSignal(next[idx], signal);
        }
        return value.apply(target, next);
      };
    },
    apply(target, _thisArg, args) {
      const next = [...args];
      if (next[0] && typeof next[0] === 'object') next[0] = mergeSignal(next[0], signal);
      else next[1] = mergeSignal(next[1], signal);
      return Reflect.apply(target, target, next);
    },
  }) as AxiosInstance;
}

/** Почему мутация была отменена. */
export type MutationCancelReason = 'abort' | 'superseded' | 'unmount';

export interface UseMutationOptions<TData = any, TArgs extends any[] = any[]> {
  /** Явный клиент — приоритетнее клиента модуля и глобального axios. */
  client?: AxiosInstance;
  /** Не показывать ошибку глобальным обработчиком (тостом). @default false */
  silent?: boolean;
  /** Колбэк успеха. */
  onSuccess?: (data: TData) => void;
  /** Колбэк ошибки (для отменённых НЕ вызывается). */
  onError?: (error: unknown, info: { message: string; status: number | null }) => void;
  /** Колбэк отмены: abort() / более новый вызов / размонтирование. */
  onCancel?: (reason: MutationCancelReason) => void;
  /** Вызывается после успешной мутации (например, refetch списка). */
  refetch?: () => void | Promise<void>;
  /** Сбрасывать error/status при новом вызове. @default true */
  resetOnRun?: boolean;
  /**
   * Отменять предыдущий незавершённый вызов при новом.
   * Для POST/DELETE по умолчанию выключено — двойная отправка не должна
   * обрывать уже ушедший на сервер запрос. @default false
   */
  abortPrevious?: boolean;
  /** Отменять незавершённый запрос при размонтировании. @default true */
  abortOnUnmount?: boolean;
}

export interface MutationRunResult<TData> {
  ok: boolean;
  data: TData | null;
  error: unknown;
  /** Запрос отменён — это НЕ ошибка. */
  canceled: boolean;
  /** Существует более новый вызов этой же мутации (результат устарел). */
  superseded: boolean;
}

export interface UseMutationResult<TData = any, TArgs extends any[] = any[]> {
  run: (...args: TArgs) => Promise<MutationRunResult<TData>>;
  /** Отменить текущий запрос. */
  abort: () => void;
  /** Сбросить data / error / status. */
  reset: () => void;
  data: TData | null;
  error: string | null;
  status: number | null;
  loading: boolean;
}

/**
 * Мутация (POST / PUT / DELETE) с загрузкой, автоматическим тостом ошибки
 * и корректной отменой.
 *
 * Отмена (abort / более новый вызов / размонтирование) НЕ считается ошибкой:
 * тост не показывается, onError не вызывается, run() возвращает
 * { ok: false, canceled: true } — страница не закрывает модалку «как при успехе».
 *
 * @example
 * const save = useMutation((client, payload) => client.put('/api/x', payload), {
 *   refetch: list.refetch,
 * });
 * const { ok, canceled } = await save.run(payload);
 * if (ok) { setModalOpen(false); toast.success('Сохранено'); }
 */
export function useMutation<TData = any, TArgs extends any[] = any[]>(
  mutationFn: (client: AxiosInstance, ...args: TArgs) => Promise<TData>,
  options: UseMutationOptions<TData, TArgs> = {},
): UseMutationResult<TData, TArgs> {
  const { client: explicitClient } = options;
  const ctxClient = useContext(FetchClientContext);
  const client = explicitClient ?? ctxClient ?? axios;

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<TData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);

  const runIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const fnRef = useRef(mutationFn);
  fnRef.current = mutationFn;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (optionsRef.current.abortOnUnmount !== false && controllerRef.current) {
        controllerRef.current.abort();
        optionsRef.current.onCancel?.('unmount');
      }
      controllerRef.current = null;
    };
  }, []);

  const abort = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controllerRef.current = null;
    controller.abort();
  }, []);

  const reset = useCallback(() => {
    if (!mountedRef.current) return;
    setData(null); setError(null); setStatus(null);
  }, []);

  const run = useCallback(async (...args: TArgs): Promise<MutationRunResult<TData>> => {
    const runId = ++runIdRef.current;
    const opts = optionsRef.current;

    if (opts.abortPrevious && controllerRef.current) controllerRef.current.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    if (opts.resetOnRun !== false) { setError(null); setStatus(null); }
    setLoading(true);

    const cancelResult = (e: unknown): MutationRunResult<TData> => {
      const superseded = runId !== runIdRef.current;
      const reason: MutationCancelReason = !mountedRef.current ? 'unmount'
        : superseded ? 'superseded' : 'abort';
      if (controllerRef.current === controller) controllerRef.current = null;
      // loading снимает только актуальный вызов.
      if (mountedRef.current && !superseded) setLoading(false);
      optionsRef.current.onCancel?.(reason);
      return { ok: false, data: null, error: e, canceled: true, superseded };
    };

    try {
      const scoped = withRequestSignal(client, controller.signal);
      const result = await fnRef.current(scoped, ...args);

      if (controller.signal.aborted || isAbortError(result)) return cancelResult(null);
      if (!mountedRef.current) {
        return { ok: false, data: result ?? null, error: null, canceled: true, superseded: false };
      }
      if (runId !== runIdRef.current) {
        // Поздний ответ вытесненного вызова — не ошибка, но и не успех.
        return { ok: false, data: result ?? null, error: null, canceled: false, superseded: true };
      }

      setData(result);
      setLoading(false);
      if (controllerRef.current === controller) controllerRef.current = null;
      optionsRef.current.onSuccess?.(result);
      if (optionsRef.current.refetch) await optionsRef.current.refetch();
      return { ok: true, data: result, error: null, canceled: false, superseded: false };
    } catch (e) {
      if (isAbortError(e) || controller.signal.aborted) return cancelResult(e);
      if (!mountedRef.current) {
        return { ok: false, data: null, error: e, canceled: true, superseded: false };
      }
      if (runId !== runIdRef.current) {
        return { ok: false, data: null, error: e, canceled: false, superseded: true };
      }

      const info = await describeFetchErrorAsync(e);
      if (!mountedRef.current || runId !== runIdRef.current) {
        return { ok: false, data: null, error: e, canceled: false, superseded: true };
      }
      setError(info.message);
      setStatus(info.status);
      setLoading(false);
      if (controllerRef.current === controller) controllerRef.current = null;

      if (!optionsRef.current.silent) {
        try { fetchErrorHandler?.(info.message, { url: 'mutation', status: info.status }); } catch { /* ignore */ }
      }
      optionsRef.current.onError?.(e, info);
      return { ok: false, data: null, error: e, canceled: false, superseded: false };
    }
  }, [client]);

  return { run, abort, reset, data, error, status, loading };
}
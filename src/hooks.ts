// hooks.ts - UI Kit
// hooks.ts — публичные хуки общего назначения + внутренние утилиты библиотеки.
//
// ИЗМЕНЕНИЯ:
//  • useHttpClient — хук для ручных запросов (мутации вне useFetch):
//    та же цепочка клиента, что у useFetch (options.client → клиент модуля
//    из AppProvider → глобальный axios). Ручные вызовы идут через те же
//    интерцепторы, что и авторизация.
//  • useBodyScrollLock — счётчик вложенных блокировок: закрытие внешнего
//    оверлея больше не разблокирует скролл под внутренним (+ компенсация
//    ширины скроллбара, чтобы страница не «прыгала»).
//  • useHistoryBackClose — одна запись истории на весь стек модалок вместо
//    записи на каждую: нет «осиротевших» записей, кнопка «Назад» закрывает
//    строго верхнюю, StrictMode-двойной mount не плодит записи.
//  • useOverlayLayer — единый стек оверлеев (Modal, PhotoViewerModal):
//    z-index растёт с порядком открытия, isTopmost() больше не зависит от
//    DOM-порядка. Confirm поверх просмотра фото всегда выше.
//  • useFetch — человекочитаемые ошибки (вместо сырого axios-текста),
//    глобальный обработчик ошибок (FeedbackProvider показывает тосты),
//    опция silent и поле status в результате.
//  • useFullscreen — читает начальное состояние и webkit-варианты,
//    сообщает isSupported.
//
// Ранее:
//  • FetchClientContext, useModalForm, useAutoRefresh, useAutofocus,
//    useDebouncedValue, useResizeObserver, useStyleTag,
//    useIsoLayoutEffect, watchLayout, isOverlayOpen, useScrollGuard.
import {
  createContext, useCallback, useContext, useEffect, useInsertionEffect, useLayoutEffect,
  useRef, useState, type RefObject,
} from 'react';
import axios, { type AxiosInstance } from 'axios';

/* ───────────────────────── HTTP-клиент ───────────────────────── */
/**
 * Клиент axios, заданный провайдером приложения (createAppModule → AppProvider).
 * null → глобальный axios. Позволяет useFetch работать тем же клиентом, что и auth.
 */
export const FetchClientContext = createContext<AxiosInstance | null>(null);

/**
 * HTTP-клиент для ручных запросов (мутации вне useFetch).
 * Цепочка та же, что у useFetch: options.client → клиент модуля (AppProvider)
 * → глобальный axios. Все ручные вызовы (POST/PUT/DELETE) идут через те же
 * интерцепторы (например, 401 → обнуление пользователя), что и авторизация.
 *
 * @example
 * const http = useHttpClient();
 * await http.put('/api/roles/5', payload);
 *
 * @param client явный клиент — приоритетнее клиент модуля и глобального.
 */
export function useHttpClient(client?: AxiosInstance): AxiosInstance {
  const ctxClient = useContext(FetchClientContext);
  return client ?? ctxClient ?? axios;
}

/* ───────────────────────── Инъекция стилей ───────────────────────── */
/** Идемпотентно инжектит <style id> в <head> (без отдельных CSS-файлов). */
export function useStyleTag(id: string, css: string): void {
  useInsertionEffect(() => {
    if (typeof document === 'undefined' || document.getElementById(id)) return;
    const el = document.createElement('style');
    el.id = id; el.textContent = css;
    document.head.appendChild(el);
  }, [id, css]);
}

/** useLayoutEffect на клиенте, useEffect на сервере (без SSR-warning). */
export const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/* ───────────────────────── Наблюдатель геометрии ───────────────────────── */
/**
 * Вызывает cb, когда элемент изменил размер ИЛИ позицию: ResizeObserver на
 * элементе и всех его предках (рост соседнего блока сдвигает элемент без
 * изменения его собственного размера), scroll (capture), resize, visualViewport,
 * а также завершение CSS-переходов/анимаций. Возвращает функцию отписки.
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
/**
 * Блокирует прокрутку body, пока активен хотя бы один оверлей.
 * Вложенные модалки/дроверы/bottom-sheet считаются счётчиком: исходный
 * overflow восстанавливается только после закрытия последнего.
 */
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
/** Базовый z-index модалок. Каждый следующий оверлей выше на OVERLAY_Z_STEP. */
export const OVERLAY_BASE_Z = 1000;
export const OVERLAY_Z_STEP = 10;
let overlaySeq = 0;
const overlayStack: number[] = [];
const overlaySubscribers = new Set<() => void>();
const notifyOverlayStack = () => { overlaySubscribers.forEach((fn) => fn()); };

export interface OverlayLayer {
  /** z-index корневого слоя оверлея. */
  zIndex: number;
  /** Позиция в стеке (0 — самый нижний). */
  depth: number;
  /** true, если оверлей верхний в стеке (для Escape/Enter/focus-trap). */
  isTopmost: () => boolean;
}

/**
 * Регистрирует оверлей в общем стеке и выдаёт его z-index.
 * Порядок определяется порядком открытия, а не положением в DOM:
 * confirm-диалог, открытый из просмотра фото, всегда рисуется выше.
 */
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
  /** Внешняя пауза (например, на время редактирования). */
  paused?: boolean;
  /** Случайный джиттер [0, jitterMs] — против синхронных залпов. @default 1000 */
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
  /** Внешняя пауза. */
  paused?: boolean;
}
/** Возвращает фокус на input, если нет оверлеев/контекстного меню и (опц.) никто не печатает. */
export function useAutofocus(
  inputRef: RefObject<HTMLInputElement | null>,
  { intervalMs = 5000, skipWhenEditing = true, paused = false }: UseAutofocusOptions = {},
): void {
  useEffect(() => {
    if (paused) return;
    let contextMenuOpen = false;
    const onCtx = () => { contextMenuOpen = true; };
    const reset = () => { contextMenuOpen = false; };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') contextMenuOpen = false; };
    window.addEventListener('contextmenu', onCtx);
    window.addEventListener('mousedown', reset);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', reset, true);
    const id = window.setInterval(() => {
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
      window.removeEventListener('scroll', reset, true);
    };
  }, [inputRef, intervalMs, skipWhenEditing, paused]);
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
 * initialData, isDirty, reset. Ссылочная нестабильность initialData (inline-объект
 * на каждом рендере) больше НЕ сбрасывает введённые пользователем данные.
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
  /** URL запроса. */
  url: string;
  /** HTTP-статус, если ответ был получен. */
  status: number | null;
}
type FetchErrorHandler = (message: string, info: FetchErrorInfo) => void;
let fetchErrorHandler: FetchErrorHandler | null = null;
/**
 * Глобальный показ ошибок загрузки. FeedbackProvider регистрирует тосты —
 * страницам не нужно читать error вручную. Возвращает функцию отписки.
 */
export function setFetchErrorHandler(handler: FetchErrorHandler | null): () => void {
  fetchErrorHandler = handler;
  return () => { if (fetchErrorHandler === handler) fetchErrorHandler = null; };
}
/** Разбор ошибки запроса в понятное сообщение + HTTP-статус. */
export function describeFetchError(e: unknown): { message: string; status: number | null } {
  if (axios.isAxiosError(e)) {
    const status = e.response?.status ?? null;
    const data = e.response?.data as { error?: string; message?: string } | undefined;
    const serverText = typeof data?.error === 'string' ? data.error
      : typeof data?.message === 'string' ? data.message : '';
    if (serverText && serverText.length <= 200) return { message: serverText, status };
    if (e.code === 'ECONNABORTED') return { message: 'Сервер не отвечает — превышено время ожидания', status };
    if (!e.response) return { message: 'Нет соединения с сервером', status: null };
    if (status === 401) return { message: 'Сессия истекла — войдите заново', status };
    if (status === 403) return { message: 'Недостаточно прав для загрузки данных', status };
    if (status === 404) return { message: 'Данные не найдены (404)', status };
    if (status === 429) return { message: 'Слишком много запросов — повторите через минуту', status };
    if (status && status >= 500) return { message: `Ошибка сервера (${status}). Попробуйте позже`, status };
    return { message: `Не удалось загрузить данные (${status ?? 'сеть'})`, status };
  }
  return { message: 'Не удалось загрузить данные', status: null };
}

/* ───────────────────────── GET-запросы ───────────────────────── */
export interface UseFetchOptions<T> {
  /** Дебаунс изменения url/params, мс. Первый запрос — сразу. @default 0 */
  debounceMs?: number;
  /** Начальное значение data до первого ответа. */
  initialData?: T | null;
  /** Не делать автоматический запрос — только через refetch(). */
  skip?: boolean;
  /** Преобразование ответа. Identity не перезапрашивает — читается через ref. */
  select?: (raw: T) => T;
  /** Сбрасывать data при url === null. @default false */
  resetOnNull?: boolean;
  /** Явный axios-клиент. По умолчанию — клиент модуля (AppProvider) или глобальный axios. */
  client?: AxiosInstance;
  /** Не показывать ошибку глобально (тостом). @default false */
  silent?: boolean;
}
export interface UseFetchResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  /** HTTP-статус последней ошибки (null — сеть/отмена/успех). */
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
 * Клиент: options.client → FetchClientContext (createAppModule) → axios.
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
  /** Повесить на контейнер как onPointerDown. */
  onPointerDown: (e: React.PointerEvent) => void;
  /** Повесить на контейнер как onPointerMove. */
  onPointerMove: (e: React.PointerEvent) => void;
  /** Повесить на контейнер как onPointerUp. */
  onPointerUp: (e: React.PointerEvent) => void;
  /** true если текущий жест — скролл (смещение > порога). */
  isScrolling: () => boolean;
  /** Сброс состояния. */
  reset: () => void;
}
/**
 * Отличает скролл-жест от тапа: если вертикальное/горизонтальное смещение
 * между pointerdown и pointerup превышает threshold, жест считается скроллом.
 * Используется в полях и селектах, чтобы свайп по списку не открывал дропдаун
 * и не фокусировал инпут.
 */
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
    // Не сбрасываем сразу — даём прочитать состояние в обработчиках клика/фокуса
    requestAnimationFrame(() => { scrolling.current = false; start.current = null; });
  }, []);
  const isScrolling = useCallback(() => scrolling.current, []);
  const reset = useCallback(() => { scrolling.current = false; start.current = null; }, []);
  return { onPointerDown, onPointerMove, onPointerUp, isScrolling, reset };
}

/* ───────────────────────── Полноэкранный режим ───────────────────────── */
export interface UseFullscreenResult {
  /** true если документ сейчас в полноэкранном режиме. */
  isFullscreen: boolean;
  /** Поддерживает ли браузер Fullscreen API для документа. */
  isSupported: boolean;
  /** Войти в полноэкранный режим. */
  enter: () => Promise<void>;
  /** Выйти из полноэкранного режима. */
  exit: () => Promise<void>;
  /** Переключить. */
  toggle: () => Promise<void>;
}
/** Текущий fullscreen-элемент с учётом префиксов (Safari/iOS). */
function currentFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const d = document as any;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? d.msFullscreenElement ?? null;
}
/**
 * Управление полноэкранным режимом браузера (скрывает адресную строку,
 * нижнюю навигацию и вкладки). Состояние синхронизируется с реальным,
 * включая выход системной кнопкой и webkit-реализации.
 */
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
/**
 * Стек открытых модалок. В истории браузера держим РОВНО ОДНУ запись на весь
 * стек: «Назад» закрывает верхнюю модалку и, если стек не пуст, переустанавливает
 * запись для следующей. Никаких «осиротевших» записей и лишних нажатий «Назад».
 */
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
/** Отложенный возврат: StrictMode-повторный mount успевает его отменить. */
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
/**
 * Интеграция с аппаратной/браузерной кнопкой «Назад»: нажатие закрывает
 * верхнюю модалку вместо перехода на предыдущую страницу.
 * При программном закрытии запись аккуратно убирается из истории.
 *
 * @param isOpen  открыта ли модалка
 * @param onClose колбэк закрытия
 */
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

/**
 * Возвращает `true`, когда вкладка видима. Используется для паузы поллинга
 * и автообновления в скрытой вкладке: сетевые запросы не выполняются в фоне,
 * при возврате на вкладку наблюдение возобновляется. Экономит запросы и батарею.
 */
export function usePageVisibility(): boolean {
  const [visible, setVisible] = useState(() =>
    typeof document !== 'undefined' ? !document.hidden : true,
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handler = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', handler);
    handler(); // синхронизируемся при монтировании
    return () => document.removeEventListener('visibilitychange', handler);
  }, []);

  return visible;
}

/**
 * Дебаунс ФУНКЦИИ, а не значения: возвращает обёртку, откладывающую вызов на
 * `delayMs`. `cancel()` отменяет отложенный вызов, `flush()` выполняет его немедленно.
 * Полезно для поиска/фильтрации и любых сценариев, где нужно дебаунсить сам вызов.
 */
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

  // Сбрасываем таймер при размонтировании.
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

/**
 * Асинхронная версия `describeFetchError`. Умеет читать серверную ошибку из
 * `Blob`-ответа: например, при экспорте с `responseType: 'blob'`, когда сервер
 * вернул ошибку в виде файла. Сначала пытается распарсить текст как JSON
 * (`error` / `message`), иначе показывает сам текст. Если прочитать не удалось
 * или тело не является ошибочным ответом — возвращает результат синхронного разбора.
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
            if (json && typeof json === 'object') {
              const serverText =
                typeof json.error === 'string' ? json.error
                : typeof json.message === 'string' ? json.message
                : '';
              if (serverText && serverText.length <= 200) return { message: serverText, status };
            }
          } catch { /* не JSON — показываем текст как есть */ }
          if (text.length <= 200) return { message: text, status };
        }
      } catch { /* не удалось прочитать Blob */ }
    }
  }
  return describeFetchError(e);
}

export interface UseMutationOptions<TData = any, TArgs extends any[] = any[]> {
  /** Явный клиент — приоритетнее клиента модуля и глобального axios. */
  client?: AxiosInstance;
  /** Не показывать ошибку глобальным обработчиком (тостом). @default false */
  silent?: boolean;
  /** Колбэк успеха: показать тост, закрыть модалку и т.п. */
  onSuccess?: (data: TData) => void;
  /** Колбэк ошибки, если нужна своя обработка. */
  onError?: (error: unknown, info: { message: string; status: number | null }) => void;
  /** Вызывается после успешной мутации (например, `refetch` списка). */
  refetch?: () => void | Promise<void>;
  /** Сбрасывать ли `error`/`status` при новом вызове. @default true */
  resetOnRun?: boolean;
}

export interface UseMutationResult<TData = any, TArgs extends any[] = any[]> {
  /** Выполнить мутацию. Возвращает `{ ok, data, error }`. */
  run: (...args: TArgs) => Promise<{ ok: boolean; data: TData | null; error: unknown }>;
  /** Данные последнего успешного вызова. */
  data: TData | null;
  /** Сообщение об ошибке последнего вызова (через `describeFetchError`). */
  error: string | null;
  /** HTTP-статус последней ошибки (или сеть/отмена). */
  status: number | null;
  /** Идёт ли мутация. */
  loading: boolean;
}

/**
 * Мутация (POST / PUT / DELETE и т.п.) с состоянием загрузки, автоматической
 * обработкой ошибок через глобальный обработчик (тост, если не `silent`) и
 * опциональными колбэками. Избавляет страницы от ручного `try/catch` +
 * `describeFetchError` и повторяющегося кода.
 *
 * Первым аргументом `mutationFn` получает клиент — тот же, что у `useFetch`
 * и `useHttpClient` (`options.client →` клиент модуля `→` глобальный axios).
 *
 * @example
 * const save = useMutation((client, payload) => client.put('/api/x', payload), {
 *   refetch: list.refetch,
 * });
 * const { ok } = await save.run(payload);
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

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const fnRef = useRef(mutationFn);
  fnRef.current = mutationFn;

  const run = useCallback(
    async (...args: TArgs) => {
      const runId = ++runIdRef.current;
      if (optionsRef.current.resetOnRun !== false) {
        setError(null);
        setStatus(null);
      }
      setLoading(true);
      try {
        const result = await fnRef.current(client, ...args);
        if (runId !== runIdRef.current) return { ok: false, data: null, error: null };
        setData(result);
        setLoading(false);
        optionsRef.current.onSuccess?.(result);
        if (optionsRef.current.refetch) await optionsRef.current.refetch();
        return { ok: true, data: result, error: null };
      } catch (e) {
        if (runId !== runIdRef.current) return { ok: false, data: null, error: e };
        const info = await describeFetchErrorAsync(e);
        setError(info.message);
        setStatus(info.status);
        setLoading(false);
        if (!optionsRef.current.silent) {
          try {
            fetchErrorHandler?.(info.message, { url: 'mutation', status: info.status });
          } catch { /* ignore */ }
        }
        optionsRef.current.onError?.(e, info);
        return { ok: false, data: null, error: e };
      }
    },
    [client],
  );

  return { run, data, error, status, loading };
}
// settingsSync.ts — мост «настройки интерфейса ↔ сервер».
//
// localStorage остаётся кэшем (мгновенная отрисовка до ответа сети),
// сервер — источником правды: при входе настройки приезжают из профиля,
// при изменении уходят патчем с дебаунсом. Настройки едут за человеком,
// а не за браузером.
//
// Контракт: GET  <endpoint> → { settings: {...} }
//           PUT  <endpoint> → { settings: {...} } (частичный патч)
// Гость/401/404 — мост молча выключается, интерфейс работает локально.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AxiosInstance } from 'axios';

export interface SettingsBridgeOptions {
  /** Включён (обычно: режим 'server' И пользователь вошёл). */
  enabled: boolean;
  client: AxiosInstance;
  /** Адрес настроек профиля. @default '/api/me/settings' */
  endpoint?: string;
  /** Дебаунс записи, мс. @default 900 */
  debounceMs?: number;
  /** Ключ пользователя: смена (вход/выход) перезапускает гидратацию. */
  userKey: string | number | null;
  /** Текущие значения настроек интерфейса. */
  values: Record<string, unknown>;
  /** Применить серверный патч к состоянию (сеттеры модуля). */
  apply: (patch: Record<string, unknown>) => void;
  /** Проверка значения перед применением. */
  validate?: (key: string, value: unknown) => boolean;
}

export interface SettingsBridgeResult {
  /** Серверные значения применены (до этого запись не идёт). */
  hydrated: boolean;
  /** Есть неотправленный патч. */
  pending: boolean;
  /** Немедленно отправить накопленный патч. */
  flush: () => void;
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
};

/** Гидратация настроек из профиля + отложенная запись изменений. */
export function useSettingsBridge({
  enabled, client, endpoint = '/api/me/settings', debounceMs = 900,
  userKey, values, apply, validate,
}: SettingsBridgeOptions): SettingsBridgeResult {
  const [hydrated, setHydrated] = useState(false);
  const [pending, setPending] = useState(false);

  const valuesRef = useRef(values); valuesRef.current = values;
  const applyRef = useRef(apply); applyRef.current = apply;
  const validateRef = useRef(validate); validateRef.current = validate;

  /** Снимок «что уже на сервере» — по нему считается дифф. */
  const snapshotRef = useRef<Record<string, unknown>>({});
  const queueRef = useRef<Record<string, unknown>>({});
  const timerRef = useRef<number | null>(null);
  const deadRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) { window.clearTimeout(timerRef.current); timerRef.current = null; }
  }, []);

  const send = useCallback((patch: Record<string, unknown>) => {
    if (!Object.keys(patch).length) return;
    void client.put(endpoint, { settings: patch }).catch((e: any) => {
      const st = e?.response?.status;
      // Эндпоинта нет / нет прав — не долбим сервер до конца сессии.
      if (st === 404 || st === 405 || st === 501 || st === 403) deadRef.current = true;
    });
  }, [client, endpoint]);

  const flush = useCallback(() => {
    clearTimer();
    const patch = queueRef.current;
    queueRef.current = {};
    if (aliveRef.current) setPending(false);
    if (!deadRef.current) send(patch);
  }, [clearTimer, send]);

  /* ── Гидратация при входе / смене пользователя ── */
  useEffect(() => {
    clearTimer();
    queueRef.current = {};
    setPending(false);
    if (!enabled || userKey == null) {
      snapshotRef.current = { ...valuesRef.current };
      setHydrated(false);
      return;
    }
    deadRef.current = false;
    let cancelled = false;
    void client.get<{ settings?: Record<string, unknown> }>(endpoint)
      .then((res) => {
        if (cancelled) return;
        const remote = res.data?.settings;
        const patch: Record<string, unknown> = {};
        if (remote && typeof remote === 'object') {
          for (const [k, v] of Object.entries(remote)) {
            if (!(k in valuesRef.current)) continue;
            if (validateRef.current && !validateRef.current(k, v)) continue;
            patch[k] = v;
          }
        }
        // Снимок ставим ДО apply: последующий рендер не сочтёт это правкой.
        snapshotRef.current = { ...valuesRef.current, ...patch };
        if (Object.keys(patch).length) applyRef.current(patch);
        setHydrated(true);
      })
      .catch((e: any) => {
        if (cancelled) return;
        const st = e?.response?.status;
        if (st === 404 || st === 405 || st === 501) deadRef.current = true;
        snapshotRef.current = { ...valuesRef.current };
        setHydrated(false);
      });
    return () => { cancelled = true; };
  }, [enabled, userKey, client, endpoint, clearTimer]);

  /* ── Запись изменений ── */
  useEffect(() => {
    if (!enabled || !hydrated || deadRef.current) return;
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(values)) {
      if (!same(snapshotRef.current[k], v)) patch[k] = v;
    }
    if (!Object.keys(patch).length) return;
    snapshotRef.current = { ...snapshotRef.current, ...patch };
    queueRef.current = { ...queueRef.current, ...patch };
    setPending(true);
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const q = queueRef.current;
      queueRef.current = {};
      if (aliveRef.current) setPending(false);
      send(q);
    }, debounceMs);
  }, [values, enabled, hydrated, debounceMs, clearTimer, send]);

  /* ── Уход со страницы: досылаем несброшенный патч ── */
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const onHide = () => {
      const patch = queueRef.current;
      if (!Object.keys(patch).length || deadRef.current) return;
      queueRef.current = {};
      clearTimer();
      try {
        void fetch(endpoint, {
          method: 'PUT',
          credentials: 'include',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settings: patch }),
        }).catch(() => {});
      } catch { /* ignore */ }
    };
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); clearTimer(); };
  }, [enabled, endpoint, clearTimer]);

  return { hydrated, pending, flush };
}
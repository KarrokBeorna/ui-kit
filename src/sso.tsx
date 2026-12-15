// sso.tsx - UI Kit
// sso.tsx — вход через внешнего провайдера (Keycloak / любой OIDC) для всех сервисов.
//
// Зачем в библиотеке: серверный OIDC-флоу одинаков во всех сервисах —
// бэкенд отдаёт список провайдеров, браузер уходит по 302, возвращается
// на промежуточную страницу с уже установленной сессионной cookie.
// Различаются только пути и «куда вести после входа», поэтому здесь
// нет ни axios-инстанса проекта, ни его контекста.
//
// Состав:
//   useSsoProviders()  — GET /api/auth/providers (silent: гость не шумит тостом);
//   SsoLoginButton     — одна кнопка провайдера (НАВИГАЦИЯ браузера, не XHR);
//   SsoButtons         — все включённые провайдеры + разделитель, для extraActions;
//   SsoCallbackPage    — /auth/callback: проверяет сессию, обновляет контекст,
//                        ведёт в раздел; ошибку показывает на странице входа.
//
// Совместимость форматов ответа:
//   { password: true, keycloak: { enabled: true, label: 'Keycloak' } }   (AGM)
//   { providers: [{ id: 'keycloak', label: '…', loginUrl: '…' }] }       (универсальный)
//
// Важно: SsoCallbackPage НЕ требует FeedbackProvider — уведомление об успехе
// отдаётся наружу через onSuccess, сервис сам решает, показывать ли тост.
import {
  useCallback, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { AxiosInstance } from 'axios';
import type { Theme } from './themes/theme';
import Button from './components/Button';
import LoadingOverlay from './components/LoadingOverlay';
import { useFetch, useHttpClient, describeFetchErrorAsync } from './hooks';

/* ───────────────────────── Типы ───────────────────────── */

/** Внешний провайдер входа в нормализованном виде. */
export interface SsoProvider {
  /** Машинное имя ('keycloak'). */
  id: string;
  /** Подпись кнопки. */
  label: string;
  /** GET-адрес старта входа: отвечает 302 на провайдера. */
  loginUrl: string;
  /** GET-адрес полного выхода (гасит и SSO-сессию провайдера). */
  logoutUrl?: string;
  /** Иконка кнопки. */
  icon?: ReactNode;
}

/** Ответ GET /api/auth/providers (оба формата поддерживаются). */
export interface AuthProvidersResponse {
  password?: boolean;
  keycloak?: { enabled?: boolean; label?: string; loginUrl?: string; logoutUrl?: string };
  providers?: Array<{
    id: string; label?: string; loginUrl?: string; logoutUrl?: string; enabled?: boolean;
  }>;
}

/** Минимальный пользователь для выбора целевого раздела. */
export interface SsoUserLike {
  webAdmin?: boolean;
  name?: string;
  username?: string;
  acl?: { view?: string[] | null; edit?: string[] | null } | null;
}

/* ───────────────────────── Утилиты ───────────────────────── */

/**
 * Только локальные пути — защита от open redirect через ?to= / ?returnTo=.
 * '//host', '/\host', внешние URL и переводы строк отсекаются.
 */
export function safeReturnTo(value: unknown, fallback = '/'): string {
  const s = String(value ?? '').trim();
  if (!s.startsWith('/') || s.startsWith('//') || s.includes('\\') || s.includes('\n')) return fallback;
  return s.slice(0, 512);
}

/** URL старта входа с безопасным returnTo. */
export function ssoLoginUrl(provider: SsoProvider, returnTo = '/'): string {
  const sep = provider.loginUrl.includes('?') ? '&' : '?';
  return `${provider.loginUrl}${sep}returnTo=${encodeURIComponent(safeReturnTo(returnTo))}`;
}

/** Полный выход: гасит сессию сервиса и SSO-сессию провайдера. */
export function ssoFullLogout(logoutUrl = '/api/auth/keycloak/logout'): void {
  if (typeof window === 'undefined') return;
  window.location.assign(logoutUrl);
}

/** Ответ бэкенда → список включённых провайдеров. */
export function normalizeSsoProviders(raw: AuthProvidersResponse | null | undefined): SsoProvider[] {
  if (!raw) return [];
  const out: SsoProvider[] = [];

  for (const p of raw.providers ?? []) {
    if (!p?.id || p.enabled === false) continue;
    out.push({
      id: String(p.id),
      label: p.label || String(p.id),
      loginUrl: p.loginUrl || `/api/auth/${p.id}/login`,
      logoutUrl: p.logoutUrl,
    });
  }

  const kc = raw.keycloak;
  if (kc?.enabled && !out.some((p) => p.id === 'keycloak')) {
    out.push({
      id: 'keycloak',
      label: kc.label || 'Keycloak',
      loginUrl: kc.loginUrl || '/api/auth/keycloak/login',
      logoutUrl: kc.logoutUrl,
    });
  }

  return out;
}

/* ───────────────────────── Список провайдеров ───────────────────────── */

export interface UseSsoProvidersOptions {
  /** Явный клиент (по умолчанию — клиент модуля из AppProvider). */
  client?: AxiosInstance;
  /** Не запрашивать (например, провайдеры переданы пропом). */
  skip?: boolean;
}

/**
 * Способы входа с сервера. Запрос silent: у гостя или на сервисе без SSO
 * эндпоинт может ответить 401/404 — тост об этом не нужен.
 */
export function useSsoProviders(
  url = '/api/auth/providers',
  { client, skip = false }: UseSsoProvidersOptions = {},
) {
  const { data, loading, refetch } = useFetch<AuthProvidersResponse>(url, undefined, {
    initialData: null, silent: true, client, skip,
  });
  const providers = useMemo(() => normalizeSsoProviders(data), [data]);
  return { providers, passwordEnabled: data?.password !== false, loading, refetch };
}

/* ───────────────────────── Кнопка одного провайдера ───────────────────────── */

export interface SsoLoginButtonProps {
  theme: Theme;
  provider: SsoProvider;
  /** Куда вернуться после входа ('/' — цель выберет SsoCallbackPage). @default '/' */
  returnTo?: string;
  disabled?: boolean;
  /** Контурный стиль. @default true */
  outline?: boolean;
  size?: 'sm' | 'md';
  /** Растянуть на ширину контейнера. @default true */
  fullWidth?: boolean;
  /** Иконка (переопределяет provider.icon). @default '🔐' */
  icon?: ReactNode;
  /** Подпись (переопределяет «Войти через …»). */
  label?: string;
}

/**
 * Кнопка входа через провайдера.
 *
 * Это НАВИГАЦИЯ браузера, а не axios-запрос: бэкенд отвечает 302 на чужой
 * домен и ставит httpOnly-cookie с state/nonce/PKCE — XHR так не умеет
 * (редирект упёрся бы в CORS, а cookie не сохранилась бы).
 */
export function SsoLoginButton({
  theme, provider, returnTo = '/', disabled = false, outline = true, size = 'md',
  fullWidth = true, icon = '🔐', label,
}: SsoLoginButtonProps) {
  const [redirecting, setRedirecting] = useState(false);

  const start = useCallback(() => {
    if (redirecting || disabled) return;
    setRedirecting(true);
    window.location.assign(ssoLoginUrl(provider, returnTo));
  }, [redirecting, disabled, provider, returnTo]);

  return (
    <Button
      theme={theme} variant="primary" outline={outline} size={size}
      icon={provider.icon ?? icon}
      disabled={disabled || redirecting}
      onClick={start}
      style={{ width: fullWidth ? '100%' : undefined }}
    >
      {redirecting ? 'Перенаправление…' : (label ?? `Войти через ${provider.label}`)}
    </Button>
  );
}

/* ───────────────────────── Блок кнопок для AuthPage ───────────────────────── */

export interface SsoButtonsProps {
  theme: Theme;
  /** Куда вернуться после входа. @default '/' */
  returnTo?: string;
  /** Готовый список (иначе читается с сервера). */
  providers?: SsoProvider[];
  /** Адрес списка провайдеров. @default '/api/auth/providers' */
  providersUrl?: string;
  client?: AxiosInstance;
  disabled?: boolean;
  /** Разделитель над кнопками. false — без разделителя. @default 'или' */
  divider?: string | false;
  outline?: boolean;
  size?: 'sm' | 'md';
}

/**
 * Все включённые провайдеры. Ставится в AuthPage через extraActions.
 * Ничего не рендерит, если SSO выключен, — парольная форма выглядит как раньше.
 */
export function SsoButtons({
  theme, returnTo = '/', providers: explicit, providersUrl = '/api/auth/providers',
  client, disabled = false, divider = 'или', outline = true, size = 'md',
}: SsoButtonsProps) {
  // Хук вызывается всегда; при переданном списке запрос пропускается.
  const { providers: fetched } = useSsoProviders(providersUrl, { client, skip: !!explicit });
  const providers = explicit ?? fetched;

  if (!providers.length) return null;

  return (
    <>
      {divider !== false && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flex: 1, height: 1, background: theme.border }} />
          <span style={{
            fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: theme.placeholder,
          }}>
            {divider}
          </span>
          <span style={{ flex: 1, height: 1, background: theme.border }} />
        </div>
      )}
      {providers.map((p) => (
        <SsoLoginButton key={p.id} theme={theme} provider={p} returnTo={returnTo}
          disabled={disabled} outline={outline} size={size} />
      ))}
    </>
  );
}

/* ───────────────────────── Промежуточная страница ───────────────────────── */

export interface SsoCallbackPageProps {
  theme: Theme;
  /**
   * Обновить пользователя в контексте (refreshUser из useApp).
   * Не передан — выполняется полный переход: провайдер приложения
   * смонтируется заново и сам подтянет /me.
   */
  onRefresh?: () => Promise<void> | void;
  /** Куда вести, если ?to не задан (например, webAdmin → /roles). @default '/' */
  resolveTarget?: (user: SsoUserLike | null) => string;
  /** Колбэк после успешной проверки сессии (тост «Добро пожаловать»). */
  onSuccess?: (user: SsoUserLike | null) => void;
  /** Адрес проверки сессии. @default '/api/auth/me' */
  meUrl?: string;
  /** Путь страницы входа. @default '/login' */
  loginPath?: string;
  /** Подпись процесса. @default 'Завершаем вход…' */
  label?: string;
}

/**
 * /auth/callback — сюда бэкенд редиректит после провайдера, уже поставив cookie.
 *
 * Порядок: GET me (сессия жива? какие права?) → onRefresh (контекст UI Kit)
 * → navigate в целевой раздел. Ошибка на любом шаге → /login?error=<текст>.
 *
 * StrictMode в dev монтирует эффект дважды: guard не даёт запустить два /me,
 * а отмена навигации сознательно НЕ делается — первый запуск обязан довести
 * переход до конца, иначе страница зависнет.
 */
export function SsoCallbackPage({
  theme, onRefresh, resolveTarget, onSuccess,
  meUrl = '/api/auth/me', loginPath = '/login', label = 'Завершаем вход…',
}: SsoCallbackPageProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const http = useHttpClient();
  const [slow, setSlow] = useState(false);
  const startedRef = useRef(false);

  // Свежие пропсы без перезапуска эффекта: inline-лямбды сервиса меняются каждый рендер.
  const ctxRef = useRef({ navigate, http, onRefresh, resolveTarget, onSuccess, meUrl, loginPath, params });
  ctxRef.current = { navigate, http, onRefresh, resolveTarget, onSuccess, meUrl, loginPath, params };

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000);

    if (!startedRef.current) {
      startedRef.current = true;
      const c = ctxRef.current;
      const to = c.params.get('to') || '/';
      const error = c.params.get('error');

      if (error) {
        c.navigate(`${c.loginPath}?error=${encodeURIComponent(error)}`, { replace: true });
      } else {
        void (async () => {
          let user: SsoUserLike | null = null;
          try {
            const res = await c.http.get<{ user: SsoUserLike }>(c.meUrl);
            user = res.data?.user ?? null;
          } catch (err) {
            const { message } = await describeFetchErrorAsync(err);
            ctxRef.current.navigate(
              `${ctxRef.current.loginPath}?error=${encodeURIComponent(message)}`,
              { replace: true },
            );
            return;
          }

          const target = to !== '/'
            ? safeReturnTo(to)
            : safeReturnTo(ctxRef.current.resolveTarget?.(user) ?? '/');

          // Контекст обновляем мягко: если UI Kit не смог — вход не блокируем,
          // /me уже подтвердил пользователя.
          if (ctxRef.current.onRefresh) {
            try { await ctxRef.current.onRefresh(); } catch { /* ignore */ }
            ctxRef.current.onSuccess?.(user);
            ctxRef.current.navigate(target, { replace: true });
          } else {
            ctxRef.current.onSuccess?.(user);
            window.location.replace(target);
          }
        })();
      }
    }

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div style={{
      position: 'fixed', inset: 0, background: theme.bg,
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
    }}>
      <div style={{
        position: 'relative', minWidth: 260, minHeight: 120,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        gap: 14, textAlign: 'center', color: theme.textMuted, fontSize: 14,
      }}>
        <span>{label}</span>

        {slow && (
          <>
            <span style={{ fontSize: 12, color: theme.placeholder }}>
              Это занимает больше времени, чем обычно.
            </span>
            <Button theme={theme} variant="primary" outline size="sm"
              onClick={() => navigate(loginPath, { replace: true })}>
              Вернуться ко входу
            </Button>
          </>
        )}

        <LoadingOverlay visible theme={theme} />
      </div>
    </div>
  );
}
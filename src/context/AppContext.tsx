// AppContext.tsx — единый контекст приложения.
//
// ИЗМЕНЕНИЯ (инфраструктура переехала из проектов в модуль):
//  • feedback (идея 1): FeedbackProvider встроен в AppProvider и стоит ВНУТРИ
//    ResponsiveLayer/UIProvider — тосты всегда выше модалок и в теме сервиса.
//   _projects больше не оборачивают App вручную; старая обёртка безопасна
//    (вложенный провайдер не плодит слои).
//  • sessionTracking (идея 2): useSessionTracker вызывается слоем модуля.
//    Опция boolean | { start/heartbeat/end/heartbeatMs/idleMs/endOnUnload }.
//  • sso (идея 3): молчаливый авто-вход prompt=none с защитой от циклов,
//    единый resolveTarget и готовый роут SsoCallbackRoute.
//  • settingsStorage: 'server' (идея 4): настройки профиля гидратируются при
//    входе и уходят патчем с дебаунсом; localStorage остаётся кэшем.
//  • aclRegistry (идея 5): реестр ресурсов отправляется самим модулем
//    (сигнатура, чанки, само-отключение при 404). onDiscoverResources сохранён.
//  • storageSchemas (идея 7): версии и миграции ключей localStorage.
//  • themeMeta (идея 9): адресная строка и favicon в палитре темы.
//
// Ранее: refreshOn (фокус/видимость), права из БД на каждом запросе,
// смена пароля в шапке, ACL-роуты, привязанный PageLayout с профилем.
import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  useSyncExternalStore, type ComponentType, type Dispatch, type ReactNode, type SetStateAction,
} from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import axios, { AxiosError, type AxiosInstance } from 'axios';
import { themes, type Theme, type ThemeName } from '../themes/theme';
import { FetchClientContext, useHttpClient } from '../hooks';
import { useSessionTracker } from '../utils';
import { useGlobalStyles, setThemeMetaDefaults, type ThemeMetaOptions } from '../styles/global';
import { registerStorageSchemas, type StorageSchema } from '../storage';
import { useSettingsBridge } from '../settingsSync';
import { FeedbackProvider, useToastSafe } from '../components/Feedback';
import { SsoCallbackPage, useSsoProviders, safeReturnTo, type SsoUserLike } from '../sso';
import type { LayoutMode } from '../components/Header';
import { PageLayout, type PageLayoutProps, type FooterConfig } from '../components/PageLayout';
import type { NavTab } from '../components/Nav';
import { AclProvider, canView, registerResource, type AclGrants, type AclResource } from '../acl';

/* ───────────────────────── Media queries ───────────────────────── */
const mqlCache = new Map<string, MediaQueryList>();

function getMQL(query: string): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  let mql = mqlCache.get(query);
  if (!mql) { mql = window.matchMedia(query); mqlCache.set(query, mql); }
  return mql;
}

/** Подписка на media-query: SSR-safe, без tearing, с кэшем MediaQueryList. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const mql = getMQL(query);
    if (!mql) return () => {};
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  const get = useCallback(() => getMQL(query)?.matches ?? false, [query]);
  const getServer = useCallback(() => false, []);
  return useSyncExternalStore(subscribe, get, getServer);
}

/* ───────────────────────── Адаптивность ───────────────────────── */
export interface ResponsiveConfig {
  mobileBreakpoint?: number;
  tabletBreakpoint?: number;
  forceMode?: 'mobile' | 'tablet' | 'desktop';
}

export interface ResponsiveValue {
  isMobile: boolean; isTablet: boolean; isDesktop: boolean;
  width: 'mobile' | 'tablet' | 'desktop';
  hasHover: boolean; isTouch: boolean; prefersReducedMotion: boolean;
}

const DESKTOP_DEFAULT: ResponsiveValue = {
  isMobile: false, isTablet: false, isDesktop: true, width: 'desktop',
  hasHover: true, isTouch: false, prefersReducedMotion: false,
};

const ResponsiveCtx = createContext<ResponsiveValue>(DESKTOP_DEFAULT);

/** Адаптивное состояние приложения. Без провайдера — desktop-дефолты. */
export function useResponsive(): ResponsiveValue {
  return useContext(ResponsiveCtx);
}

function ResponsiveLayer({
  children, mobileBreakpoint = 640, tabletBreakpoint = 1024, forceMode,
}: ResponsiveConfig & { children: ReactNode }) {
  const mobileQ = useMediaQuery(`(max-width: ${mobileBreakpoint}px)`);
  const tabletQ = useMediaQuery(`(max-width: ${tabletBreakpoint}px)`);
  const hoverQ = useMediaQuery('(hover: hover)');
  const touchQ = useMediaQuery('(pointer: coarse)');
  const reducedQ = useMediaQuery('(prefers-reduced-motion: reduce)');

  const value = useMemo<ResponsiveValue>(() => {
    if (forceMode) {
      const m = forceMode === 'mobile', t = forceMode === 'tablet';
      return {
        isMobile: m, isTablet: t, isDesktop: !m && !t, width: forceMode,
        hasHover: m ? false : hoverQ, isTouch: m ? true : touchQ, prefersReducedMotion: reducedQ,
      };
    }
    const isMobile = mobileQ, isTablet = !mobileQ && tabletQ;
    return {
      isMobile, isTablet, isDesktop: !tabletQ,
      width: isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop',
      hasHover: hoverQ, isTouch: touchQ, prefersReducedMotion: reducedQ,
    };
  }, [mobileQ, tabletQ, hoverQ, touchQ, reducedQ, forceMode]);

  return <ResponsiveCtx.Provider value={value}>{children}</ResponsiveCtx.Provider>;
}

export interface AppProviderProps extends ResponsiveConfig { children: ReactNode; }

/** Базовый провайдер UI Kit: адаптивность + базовые стили. */
export function AppProvider({ children, ...cfg }: AppProviderProps) {
  useGlobalStyles();
  return <ResponsiveLayer {...cfg}>{children}</ResponsiveLayer>;
}

/* ───────────────────────── Персистентные настройки ───────────────────────── */
export interface SettingDef<T> {
  default: T;
  validate?: (value: unknown) => boolean;
  parse?: (raw: string) => T;
  serialize?: (value: T) => string;
}

export type SettingsSchema = Record<string, SettingDef<any>>;
export type SettingValues<S extends SettingsSchema> = { [K in keyof S]: S[K]['default'] };
export type SettingSetters<S extends SettingsSchema> = {
  [K in keyof S as `set${Capitalize<string & K>}`]: (value: S[K]['default']) => void;
};

export const setting = <T,>(defaultValue: T, validate?: (v: unknown) => boolean): SettingDef<T> =>
  ({ default: defaultValue, validate });

export const oneOf = <T extends string>(...values: readonly T[]) =>
  (v: unknown): v is T => values.includes(v as T);

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
const setterName = (s: string) => `set${s[0].toUpperCase()}${s.slice(1)}`;
const defaultSerialize = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
const defaultParse = (raw: string): unknown => { try { return JSON.parse(raw); } catch { return raw; } };

export interface UsePersistentStateOptions<T> {
  validate?: (v: unknown) => boolean;
  parse?: (raw: string) => T;
  serialize?: (v: T) => string;
  syncTabs?: boolean;
}

/** useState с персистом в localStorage, валидацией и синхронизацией вкладок. */
export function usePersistentState<T>(
  key: string, initial: T, options: UsePersistentStateOptions<T> = {},
): [T, Dispatch<SetStateAction<T>>] {
  const optsRef = useRef(options); optsRef.current = options;
  const initialRef = useRef(initial); initialRef.current = initial;

  const read = useCallback((): T => {
    if (typeof window === 'undefined') return initialRef.current;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return initialRef.current;
      const parsed = (optsRef.current.parse ?? defaultParse)(raw) as T;
      if (parsed === null || parsed === undefined) return initialRef.current;
      if (optsRef.current.validate && !optsRef.current.validate(parsed)) return initialRef.current;
      return parsed;
    } catch { return initialRef.current; }
  }, [key]);

  const [value, setValue] = useState<T>(read);

  useEffect(() => {
    try { window.localStorage.setItem(key, (optsRef.current.serialize ?? defaultSerialize)(value)); } catch { /* ignore */ }
  }, [key, value]);

  const syncTabs = options.syncTabs ?? true;
  useEffect(() => {
    if (!syncTabs || typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => { if (e.key === key && e.newValue !== null) setValue(read()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, syncTabs, read]);

  return [value, setValue];
}

/* ───────────────────────── Типы модуля ───────────────────────── */
export interface BaseUser {
  userId: number; username: string; name: string; surname: string;
  webAdmin?: boolean;
  allowedTabs?: string[] | null;
  roles?: string[];
  acl?: AclGrants | null;
}

export interface AuthEndpoints {
  me: string; login: string; logout: string; changePassword: string; sessionEnd?: string;
}

export interface AuthContextType<TUser extends BaseUser> {
  user: TUser | null; loading: boolean; error: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  clearError: () => void;
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>;
}

export interface BaseUIState {
  theme: ThemeName; layout: LayoutMode; perPage: number;
  setTheme: (t: ThemeName) => void;
  setLayout: (l: LayoutMode) => void;
  setPerPage: (n: number) => void;
}

export interface ProfileModalProps<TUser> {
  theme: Theme; isOpen: boolean; onClose: () => void; user: TUser | null;
}

export interface BaseUIStateFull extends BaseUIState {}

/**_where хранятся настройки интерфейса. */
export type SettingsStorageMode = 'local' | 'server';

/** Статистика сессий: слой модуля вместо ручного useSessionTracker в App. */
export interface SessionTrackingOptions {
  enabled?: boolean;
  start?: string; heartbeat?: string; end?: string;
  heartbeatMs?: number; idleMs?: number; endOnUnload?: boolean;
}

/** Авто-обнаружение ресурсов ACL: отправка реестра на сервер. */
export interface AclRegistryOptions {
  /** @default '/api/acl/resources' */
  endpoint?: string;
  /** Ресурсов в одном запросе. @default 200 */
  maxBatch?: number;
}

/** Вход через внешнего провайдера на уровне модуля. */
export interface SsoModuleOptions {
  /** Молчаливая попытка входа (prompt=none) для гостя. @default false */
  autoLogin?: boolean;
  /** Пути, где авто-вход не запускается. @default ['/login','/auth/callback'] */
  skipPaths?: readonly string[];
  /** Куда вести после входа. */
  resolveTarget?: (user: SsoUserLike | null) => string;
  /** @default '/api/auth/providers' */
  providersUrl?: string;
  /** Предпочтительный провайдер. @default 'keycloak' */
  providerId?: string;
}

export interface AppModuleOptions<TUser extends BaseUser, S extends SettingsSchema> {
  siteName: string;
  logo?: ReactNode;
  tabs: readonly NavTab<TUser>[];
  guestTabs?: boolean;
  scrollMode?: 'content' | 'inner';
  footer?: FooterConfig | false;
  headerProps?: PageLayoutProps<TUser>['headerProps'];
  profile?: { canSee?: (user: TUser | null) => boolean; Modal: ComponentType<ProfileModalProps<TUser>> };
  showNavigation?: (user: TUser | null) => boolean;
  allowPasswordChange?: boolean;
  /** Свой приёмник ресурсов (перекрывает встроенный aclRegistry). */
  onDiscoverResources?: (resources: AclResource[]) => void;
  axiosInstance?: AxiosInstance;
  endpoints?: Partial<AuthEndpoints>;
  refreshOn?: ReadonlyArray<'focus' | 'visibility'>;
  messages?: Partial<typeof DEFAULT_MESSAGES>;
  settings?: S;
  storagePrefix?: string;
  defaultTheme?: ThemeName;
  defaultLayout?: LayoutMode;
  defaultPerPage?: number;
  mobileBreakpoint?: number;
  loginPath?: string;
  homePath?: string;
  noAccess?: ReactNode;

  /** Тосты и confirm внутри модуля. @default true */
  feedback?: boolean;
  /** Статистика сессий. true — эндпоинты по умолчанию. @default false */
  sessionTracking?: boolean | SessionTrackingOptions;
  /** Реестр ресурсов ACL. false — выключить. @default true (само-отключается при 404) */
  aclRegistry?: boolean | AclRegistryOptions;
  /** Вход через провайдера: авто-вход, цель после входа, роут колбэка. */
  sso?: SsoModuleOptions;
  /** 'server' — настройки профиля едут за человеком. @default 'local' */
  settingsStorage?: SettingsStorageMode;
  /** @default '/api/me/settings' */
  settingsEndpoint?: string;
  /** Дебаунс записи настроек, мс. @default 900 */
  settingsDebounceMs?: number;
  /** Версии и миграции ключей localStorage ( storage.ts ). */
  storageSchemas?: Record<string, StorageSchema>;
  /** Адресная строка и favicon в палитре темы. false — не трогать. */
  themeMeta?: ThemeMetaOptions | false;
}

export type AppContextType<TUser extends BaseUser, S extends SettingsSchema> =
  AuthContextType<TUser> & BaseUIState & SettingValues<S> & SettingSetters<S>;

export interface ModuleProviderProps {
  children: ReactNode;
  storagePrefix?: string;
  defaultTheme?: ThemeName;
  defaultLayout?: LayoutMode;
  defaultPerPage?: number;
  settingDefaults?: Record<string, unknown>;
  axiosInstance?: AxiosInstance;
  endpoints?: Partial<AuthEndpoints>;
}

export type BoundPageLayoutProps = Pick<
  PageLayoutProps,
  'title' | 'actions' | 'children' | 'padding' | 'paddingBottom' | 'mergeMobileHeader' | 'allowFullscreen'
  | 'themeBackground' | 'themeBackgroundNote'
>;

const DEFAULT_ENDPOINTS: AuthEndpoints = {
  me: '/api/auth/me', login: '/api/auth/login', logout: '/api/auth/logout',
  changePassword: '/api/auth/change-password', sessionEnd: '/api/usage/session/end',
};

const DEFAULT_MESSAGES = {
  authCheckFailed: 'Не удалось проверить авторизацию',
  invalidCredentials: 'Неверное имя пользователя или пароль',
  loginFailed: 'Ошибка входа, попробуйте позже',
  changePasswordFailed: 'Не удалось сменить пароль',
};

const SESSION_RECHECK_MIN_MS = 15_000;

/* ───────────────────────── Реестр ресурсов (идея 5) ───────────────────────── */
/**
 * Отправка обнаруженных ресурсов: сигнатура против повторов, чанки под
 * лимит сервера, само-отключение при отсутствии эндпоинта. Гость не шлёт.
 */
function useRegistrySender(
  cfg: AclRegistryOptions | null,
  custom: ((resources: AclResource[]) => void) | undefined,
  enabled: boolean,
): (resources: AclResource[]) => void {
  const http = useHttpClient();
  const signatureRef = useRef('');
  const deadRef = useRef(false);
  const customRef = useRef(custom); customRef.current = custom;

  return useCallback((resources: AclResource[]) => {
    if (customRef.current) { customRef.current(resources); return; }
    if (!cfg || !enabled || deadRef.current || !resources.length) return;
    const signature = resources.map((r) => `${r.kind}:${r.id}:${r.label}`).join('|');
    if (signature === signatureRef.current) return;
    signatureRef.current = signature;

    const max = Math.max(1, cfg.maxBatch ?? 200);
    const endpoint = cfg.endpoint ?? '/api/acl/resources';
    for (let i = 0; i < resources.length; i += max) {
      const chunk = resources.slice(i, i + max);
      void http.post(endpoint, { resources: chunk }).catch((e: any) => {
        const st = e?.response?.status;
        if (st === 404 || st === 405 || st === 501) deadRef.current = true;
        else signatureRef.current = '';   // временный сбой — повторим
      });
    }
  }, [http, cfg, enabled]);
}

/* ───────────────────────── Фабрика модуля ───────────────────────── */
/**
 * Создаёт модуль приложения: авторизация, ACL, UI-настройки (локальные или
 * серверные), адаптивность, HTTP-клиент, тосты/confirm, статистика сессий,
 * SSO-слой, привязанный PageLayout и route-guards.
 *
 *   createAppModule<User>()({ siteName, tabs, feedback: true, sessionTracking: true })
 */
export function createAppModule<TUser extends BaseUser = BaseUser>() {
  return function buildAppModule<S extends SettingsSchema = {}>(options: AppModuleOptions<TUser, S>) {
    const {
      siteName, logo, tabs, guestTabs, scrollMode, footer, headerProps, profile,
      showNavigation: showNavigationFor, allowPasswordChange = true, onDiscoverResources,
      axiosInstance: defaultAxios = axios, endpoints: defaultEndpoints, refreshOn = [], messages,
      settings, storagePrefix: defaultPrefix = 'app',
      defaultTheme: defTheme = 'light', defaultLayout: defLayout = 'horizontal',
      defaultPerPage: defPerPage = 50, mobileBreakpoint = 640,
      loginPath = '/login', homePath = '/', noAccess,
      feedback = true, sessionTracking = false, aclRegistry = true, sso,
      settingsStorage = 'local', settingsEndpoint = '/api/me/settings', settingsDebounceMs = 900,
      storageSchemas, themeMeta,
    } = options;

    const msg = { ...DEFAULT_MESSAGES, ...messages };
    const settingsEntries = Object.entries(settings ?? {}) as [string, SettingDef<any>][];
    const settingsMap: Record<string, SettingDef<any>> = Object.fromEntries(settingsEntries);
    const refreshOnFocus = refreshOn.includes('focus');
    const refreshOnVisibility = refreshOn.includes('visibility');

    // Инфраструктурные опции нормализуются один раз — стабильные ссылки для хуков.
    const sessionCfg: SessionTrackingOptions | null =
      sessionTracking === true ? {} : sessionTracking === false ? null : (sessionTracking ?? null);
    const registryCfg: AclRegistryOptions | null =
      aclRegistry === false ? null : aclRegistry === true ? {} : (aclRegistry ?? {});
    const ssoCfg: SsoModuleOptions = sso ?? {};
    const ssoSkip = ssoCfg.skipPaths ?? ['/login', '/auth/callback'];

    registerStorageSchemas(storageSchemas);
    // Оболочка браузера: красим только адресную строку мобильного браузера.
    // Иконка вкладки принадлежит сервису и не меняется при смене темы.
    setThemeMetaDefaults(themeMeta === false ? null : { barColor: 'surface', ...(themeMeta ?? {}) });

    const AuthContext = createContext<AuthContextType<TUser> | undefined>(undefined);
    const UIContext = createContext<(BaseUIState & SettingValues<S> & SettingSetters<S>) | undefined>(undefined);

    /* ── Auth ── */
    const AuthProvider = ({ children, axiosInstance = defaultAxios, endpoints: override }: ModuleProviderProps) => {
      const endpoints = useMemo<AuthEndpoints>(
        () => ({ ...DEFAULT_ENDPOINTS, ...defaultEndpoints, ...override }), [override]);
      const [user, setUser] = useState<TUser | null>(null);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState<string | null>(null);
      const userRef = useRef<TUser | null>(null); userRef.current = user;
      const lastRecheckRef = useRef(0);

      const fetchUser = useCallback(async (silent = false) => {
        if (!silent) { setLoading(true); setError(null); }
        try {
          const res = await axiosInstance.get<{ user: TUser }>(endpoints.me);
          setUser(res.data.user);
        } catch (err) {
          const e = err as AxiosError;
          if (e.response?.status === 401) setUser(null);
          else if (!silent) setError(msg.authCheckFailed);
        } finally {
          if (!silent) setLoading(false);
        }
      }, [axiosInstance, endpoints.me]);

      useEffect(() => { lastRecheckRef.current = Date.now(); void fetchUser(); }, [fetchUser]);

      useEffect(() => {
        const id = axiosInstance.interceptors.response.use(
          (r) => r,
          (err: AxiosError) => { if (err.response?.status === 401) setUser(null); return Promise.reject(err); });
        return () => { axiosInstance.interceptors.response.eject(id); };
      }, [axiosInstance]);

      useEffect(() => {
        if ((!refreshOnFocus && !refreshOnVisibility) || typeof window === 'undefined') return;
        const recheck = () => {
          if (!userRef.current) return;
          if (document.visibilityState !== 'visible') return;
          const now = Date.now();
          if (now - lastRecheckRef.current < SESSION_RECHECK_MIN_MS) return;
          lastRecheckRef.current = now;
          void fetchUser(true);
        };
        const onFocus = () => recheck();
        const onVisibility = () => { if (document.visibilityState === 'visible') recheck(); };
        if (refreshOnFocus) window.addEventListener('focus', onFocus);
        if (refreshOnVisibility) document.addEventListener('visibilitychange', onVisibility);
        return () => {
          if (refreshOnFocus) window.removeEventListener('focus', onFocus);
          if (refreshOnVisibility) document.removeEventListener('visibilitychange', onVisibility);
        };
      }, [fetchUser]);

      const login = useCallback(async (username: string, password: string) => {
        setError(null);
        try {
          const res = await axiosInstance.post<{ user: TUser }>(endpoints.login, { username, password });
          setUser(res.data.user);
          lastRecheckRef.current = Date.now();
        } catch (err) {
          const e = err as AxiosError;
          setError(e.response?.status === 401 ? msg.invalidCredentials : msg.loginFailed);
          throw err;
        }
      }, [axiosInstance, endpoints.login]);

      const logout = useCallback(async () => {
        setError(null);
        try {
          if (endpoints.sessionEnd) await axiosInstance.post(endpoints.sessionEnd).catch(() => {});
          await axiosInstance.post(endpoints.logout);
        } catch { /* ignore */ } finally { setUser(null); }
      }, [axiosInstance, endpoints.logout, endpoints.sessionEnd]);

      const refreshUser = useCallback(async () => {
        lastRecheckRef.current = Date.now();
        await fetchUser(true);
      }, [fetchUser]);

      const clearError = useCallback(() => setError(null), []);

      const changePassword = useCallback(async (oldPassword: string, newPassword: string) => {
        try {
          await axiosInstance.post(endpoints.changePassword, { oldPassword, newPassword });
        } catch (err) {
          const e = err as AxiosError<{ error?: string }>;
          throw new Error(e.response?.data?.error ?? msg.changePasswordFailed);
        }
      }, [axiosInstance, endpoints.changePassword]);

      const value = useMemo<AuthContextType<TUser>>(
        () => ({ user, loading, error, login, logout, refreshUser, clearError, changePassword }),
        [user, loading, error, login, logout, refreshUser, clearError, changePassword]);

      return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
    };

    const useAuth = (): AuthContextType<TUser> => {
      const ctx = useContext(AuthContext);
      if (!ctx) throw new Error('useAuth must be used within AppProvider');
      return ctx;
    };

    const useUI = (): BaseUIState & SettingValues<S> & SettingSetters<S> => {
      const ctx = useContext(UIContext);
      if (!ctx) throw new Error('useUI must be used within AppProvider');
      return ctx;
    };

    /* ── UI + настройки (локальные или серверные) ── */
    const validateSetting = (key: string, v: unknown): boolean => {
      if (key === 'theme') return typeof v === 'string' && Object.prototype.hasOwnProperty.call(themes, v);
      if (key === 'layout') return v === 'horizontal' || v === 'vertical';
      if (key === 'perPage') return typeof v === 'number' && Number.isInteger(v) && v > 0;
      const def = settingsMap[key];
      return def?.validate ? def.validate(v) : true;
    };

    const UIProvider = ({
      children, storagePrefix = defaultPrefix, defaultTheme = defTheme,
      defaultLayout = defLayout, defaultPerPage = defPerPage, settingDefaults,
      axiosInstance = defaultAxios,
    }: ModuleProviderProps) => {
      const { user } = useAuth();
      const [theme, setTheme] = usePersistentState<ThemeName>(`${storagePrefix}-theme`, defaultTheme,
        { validate: (v) => validateSetting('theme', v) });
      const [layout, setLayout] = usePersistentState<LayoutMode>(`${storagePrefix}-layout`, defaultLayout,
        { validate: (v) => validateSetting('layout', v) });
      const [perPage, setPerPage] = usePersistentState<number>(`${storagePrefix}-per-page`, defaultPerPage,
        { validate: (v) => validateSetting('perPage', v) });

      const extraValues: Record<string, unknown> = {};
      const extraSetters: Record<string, unknown> = {};
      const rawSetters: Record<string, (v: any) => void> = {};
      // Схема фиксирована при создании модуля → порядок хуков стабилен.
      for (const [key, def] of settingsEntries) {
        // eslint-disable-next-line react-hooks/rules-of-hooks
        const [v, setV] = usePersistentState(`${storagePrefix}-${kebab(key)}`, settingDefaults?.[key] ?? def.default,
          { validate: def.validate, parse: def.parse, serialize: def.serialize });
        extraValues[key] = v;
        extraSetters[setterName(key)] = setV;
        rawSetters[key] = setV as (v: any) => void;
      }

      const values = useMemo(
        () => ({ theme, layout, perPage, ...extraValues }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [theme, layout, perPage, ...Object.values(extraValues)]);

      const setterMap = useMemo<Record<string, (v: any) => void>>(
        () => ({ theme: setTheme as any, layout: setLayout as any, perPage: setPerPage as any, ...rawSetters }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [theme, layout, perPage, ...Object.values(extraValues)]);
      const setterMapRef = useRef(setterMap); setterMapRef.current = setterMap;

      const applyPatch = useCallback((patch: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(patch)) {
          const set = setterMapRef.current[k];
          if (set && validateSetting(k, v)) set(v);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      // Настройки профиля: гидратация при входе, запись патчем с дебаунсом.
      useSettingsBridge({
        enabled: settingsStorage === 'server' && !!user,
        client: axiosInstance,
        endpoint: settingsEndpoint,
        debounceMs: settingsDebounceMs,
        userKey: user?.userId ?? null,
        values,
        apply: applyPatch,
        validate: validateSetting,
      });

      const value = useMemo(
        () => ({ ...values, setTheme, setLayout, setPerPage, ...extraSetters }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [values]);

      return <UIContext.Provider value={value as BaseUIState & SettingValues<S> & SettingSetters<S>}>{children}</UIContext.Provider>;
    };

    /** Auth + UI + настройки одним объектом (мемоизирован). */
    const useApp = (): AppContextType<TUser, S> => {
      const auth = useAuth();
      const ui = useUI();
      return useMemo(() => ({ ...auth, ...ui }) as AppContextType<TUser, S>, [auth, ui]);
    };

    /* ── ACL + реестр ресурсов ── */
    const AclLayer = ({ children }: { children: ReactNode }) => {
      const { user } = useAuth();
      const send = useRegistrySender(registryCfg, onDiscoverResources, !!user);
      return <AclProvider user={user} onDiscover={send}>{children}</AclProvider>;
    };

    /* ── Тосты и confirm в теме сервиса (идея 1) ── */
    const FeedbackLayer = ({ children }: { children: ReactNode }) => {
      const { theme } = useUI();
      if (!feedback) return <>{children}</>;
      return <FeedbackProvider theme={themes[theme]}>{children}</FeedbackProvider>;
    };

    /* ── Статистика сессий (идея 2) ── */
    const SessionLayer = ({ children }: { children: ReactNode }) => {
      const { user } = useAuth();
      useSessionTracker(user?.userId ?? null, {
        enabled: !!sessionCfg && sessionCfg.enabled !== false,
        startUrl: sessionCfg?.start,
        heartbeatUrl: sessionCfg?.heartbeat,
        endUrl: sessionCfg?.end,
        heartbeatMs: sessionCfg?.heartbeatMs,
        idleMs: sessionCfg?.idleMs,
        endOnUnload: sessionCfg?.endOnUnload,
      });
      return <>{children}</>;
    };

    /* ── Молчаливый вход через провайдера (идея 3) ── */
    const SsoLayer = ({ children }: { children: ReactNode }) => {
      const { user, loading } = useAuth();
      const location = useLocation();
      const auto = !!ssoCfg.autoLogin;
      const { providers } = useSsoProviders(ssoCfg.providersUrl ?? '/api/auth/providers', { skip: !auto });
      const triedRef = useRef(false);
      const guardKey = `${defaultPrefix}-sso-silent`;

      // Успешный вход снимает метку попытки: следующий гость в этой вкладке
      // (после logout) снова получит тихую сверку.
      useEffect(() => {
        if (!user) return;
        triedRef.current = false;
        try { window.sessionStorage.removeItem(guardKey); } catch { /* ignore */ }
      }, [user, guardKey]);

      useEffect(() => {
        if (!auto || loading || user || triedRef.current) return;
        if (typeof window === 'undefined') return;
        if (ssoSkip.includes(location.pathname)) return;
        if (!providers.length) return;
        try { if (window.sessionStorage.getItem(guardKey) === '1') return; } catch { /* ignore */ }
        const provider = providers.find((p) => p.id === (ssoCfg.providerId ?? 'keycloak')) ?? providers[0];
        if (!provider) return;

        triedRef.current = true;
        try { window.sessionStorage.setItem(guardKey, '1'); } catch { /* ignore */ }
        const url = new URL(provider.loginUrl, window.location.origin);
        url.searchParams.set('prompt', 'none');
        url.searchParams.set('silent', '1');
        url.searchParams.set('returnTo', safeReturnTo(location.pathname + location.search));
        window.location.assign(url.toString());
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [auto, loading, user, providers, location.pathname, location.search]);

      return <>{children}</>;
    };

    const AppProvider = (props: ModuleProviderProps) => {
      useGlobalStyles();
      return (
        <FetchClientContext.Provider value={props.axiosInstance ?? defaultAxios}>
          <AuthProvider {...props}>
            <AclLayer>
              <UIProvider {...props}>
                <ResponsiveLayer mobileBreakpoint={mobileBreakpoint}>
                  <FeedbackLayer>
                    <SessionLayer>
                      <SsoLayer>{props.children}</SsoLayer>
                    </SessionLayer>
                  </FeedbackLayer>
                </ResponsiveLayer>
              </UIProvider>
            </AclLayer>
          </AuthProvider>
        </FetchClientContext.Provider>
      );
    };

    /* ── Guards ── */
    const noAccessNode = noAccess ?? (
      <div style={{ padding: 40, textAlign: 'center', fontSize: 15, lineHeight: 1.6 }}>
        У вас нет доступных разделов.<br />Обратитесь к администратору для назначения роли.
      </div>
    );

    const ProtectedRoute = ({ children, redirectTo = loginPath }: { children?: ReactNode; redirectTo?: string }) => {
      const { user, loading } = useAuth();
      if (loading) return null;
      if (!user) return <Navigate to={redirectTo} replace />;
      return <>{children ?? <Outlet />}</>;
    };

    const AclRoute = ({ id, children, redirectTo = loginPath, forbiddenRedirectTo = homePath }:
      { id: string; children?: ReactNode; redirectTo?: string; forbiddenRedirectTo?: string }) => {
      const { user, loading } = useAuth();
      if (loading) return null;
      if (!user) return <Navigate to={redirectTo} replace />;
      if (!canView(user, id)) return <Navigate to={forbiddenRedirectTo} replace />;
      return <>{children ?? <Outlet />}</>;
    };

    const WebAdminRoute = ({ children, redirectTo = loginPath, forbiddenRedirectTo = homePath }:
      { children?: ReactNode; redirectTo?: string; forbiddenRedirectTo?: string }) => {
      const { user, loading } = useAuth();
      if (loading) return null;
      if (!user) return <Navigate to={redirectTo} replace />;
      if (!user.webAdmin) return <Navigate to={forbiddenRedirectTo} replace />;
      return <>{children ?? <Outlet />}</>;
    };

    const TabGuard = ({ tabId, children, redirectTo }: { tabId: string; children: ReactNode; redirectTo?: string }) => {
      const { user, loading } = useAuth();
      if (loading) return null;
      if (!user) return <Navigate to={loginPath} replace />;
      if (user.webAdmin || !Array.isArray(user.allowedTabs) || user.allowedTabs.includes(tabId)) return <>{children}</>;
      if (redirectTo && redirectTo !== tabId) return <Navigate to={redirectTo} replace />;
      return <>{noAccessNode}</>;
    };

    /* ── Готовый роут возврата от провайдера (идея 3) ── */
    const SsoCallbackRoute = ({
      onSuccess, resolveTarget, label = 'Завершаем вход…',
    }: {
      onSuccess?: (user: SsoUserLike | null) => void;
      resolveTarget?: (user: SsoUserLike | null) => string;
      label?: string;
    } = {}) => {
      const { theme, refreshUser } = useApp();
      const toast = useToastSafe();
      return (
        <SsoCallbackPage
          theme={themes[theme]}
          onRefresh={refreshUser}
          resolveTarget={resolveTarget ?? ssoCfg.resolveTarget}
          loginPath={loginPath}
          label={label}
          onSuccess={(u) => {
            if (onSuccess) { onSuccess(u); return; }
            toast?.success(`Добро пожаловать, ${u?.name || u?.username || ''}`);
          }}
        />
      );
    };

    /* ── Привязанный PageLayout ── */
    const BoundPageLayout = ({
      title, actions, children, padding, paddingBottom, mergeMobileHeader, allowFullscreen,
      themeBackground, themeBackgroundNote,
    }: BoundPageLayoutProps) => {
      const { user, logout, changePassword, refreshUser, theme, layout, setTheme, setLayout } = useApp();
      const [profileOpen, setProfileOpen] = useState(false);
      const canSeeProfile = !!profile && (profile.canSee?.(user) ?? (!!user && !user.webAdmin));
      const ProfileModal = profile?.Modal;
      const showNavigation = showNavigationFor?.(user) ?? true;

      useEffect(() => {
        for (const tab of tabs) {
          if (tab.acl) registerResource({ id: tab.acl, kind: 'header', label: tab.label });
          for (const child of tab.children ?? []) {
            if (child.acl) registerResource({ id: child.acl, kind: 'header', label: child.label });
          }
        }
      }, []);

      const mergedHeaderProps = useMemo(() => ({
        onPasswordChange: allowPasswordChange
          ? async (oldPassword: string, newPassword: string) => {
            await changePassword(oldPassword, newPassword);
            await refreshUser();
          }
          : undefined,
        ...(headerProps ?? {}),
      }), [changePassword, refreshUser]);

      return (
        <>
          <PageLayout
            siteName={siteName} logo={logo} tabs={tabs} guestTabs={guestTabs}
            scrollMode={scrollMode} footer={footer} headerProps={mergedHeaderProps}
            user={user} onSignOut={logout}
            theme={theme} onThemeChange={setTheme}
            layout={layout} onLayoutChange={setLayout}
            showNavigation={showNavigation}
            mergeMobileHeader={mergeMobileHeader}
            allowFullscreen={allowFullscreen}
            themeBackground={themeBackground}
            themeBackgroundNote={themeBackgroundNote}
            onProfileClick={canSeeProfile ? () => setProfileOpen(true) : undefined}
            title={title} actions={actions} padding={padding} paddingBottom={paddingBottom}
          >
            {children}
          </PageLayout>
          {canSeeProfile && ProfileModal && (
            <ProfileModal theme={themes[theme]} isOpen={profileOpen} onClose={() => setProfileOpen(false)} user={user} />
          )}
        </>
      );
    };

    return {
      AppProvider, useApp, useAuth, useUI,
      PageLayout: BoundPageLayout,
      SsoCallbackRoute,
      ProtectedRoute, AclRoute, WebAdminRoute, TabGuard,
    };
  };
}
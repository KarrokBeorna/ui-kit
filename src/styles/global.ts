// global.ts — базовые стили UI Kit + оформление оболочки браузера.
//
// ИЗМЕНЕНИЕ: иконка вкладки БОЛЬШЕ НЕ ЗАВИСИТ ОТ ТЕМЫ.
// Прежняя версия перерисовывала favicon в палитре активной темы (акцентная
// плашка + буква сервиса). На переключении тем это выглядело как «мигающая»
// иконка вкладки и спорило с фирменным знаком сервиса. Теперь favicon
// принадлежит сервису: библиотека его не создаёт, не подменяет и не удаляет.
// Если link остался от прежней версии (в т. ч. после hot-reload), он снимается
// один раз — браузер возвращается к иконке из index.html.
//
// Из оформления оболочки осталась только адресная строка мобильного браузера
// (<meta name="theme-color">) и плитка Windows: они красятся в цвет шапки
// и не трогают ни иконку, ни содержимое вкладки.
//
// Reset намеренно минимальный: box-sizing, обнуление полей, шрифт, сглаживание.
// Никаких body { font-size / line-height } — они наследуются всеми компонентами
// и меняют метрики. Типографика задаётся самими компонентами.
import { colorScheme, type Theme } from '../themes/theme';
import { useIsoLayoutEffect, useStyleTag } from '../hooks';

export const GLOBAL_STYLE_ID = 'kbs-global-css';

export const GLOBAL_CSS = `
*, *::before, *::after { box-sizing: border-box; }
html, body, #root { height: 100%; margin: 0; padding: 0; }
html { -webkit-text-size-adjust: 100%; }
html, body { overscroll-behavior-y: none; }
body {
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
h1, h2, h3, h4, h5, h6, p, figure, blockquote, dl, dd { margin: 0; }
button, input, optgroup, select, textarea { font-family: inherit; margin: 0; }

/* Скроллбары в палитре темы: переменные выставляет useGlobalStyles(theme). */
* {
  scrollbar-width: thin;
  scrollbar-color: var(--kbs-sb-thumb, rgba(127,127,127,.45)) var(--kbs-sb-track, transparent);
}
*::-webkit-scrollbar { width: 10px; height: 10px; }
*::-webkit-scrollbar-track { background: var(--kbs-sb-track, transparent); }
*::-webkit-scrollbar-thumb {
  background: var(--kbs-sb-thumb, rgba(127,127,127,.45));
  border-radius: 8px; border: 2px solid transparent; background-clip: padding-box;
}
*::-webkit-scrollbar-thumb:hover {
  background: var(--kbs-sb-accent, rgba(127,127,127,.75)); background-clip: padding-box;
}
*::-webkit-scrollbar-corner { background: transparent; }

@keyframes dropDown {
  from { opacity: 0; transform: translateY(-6px) scale(0.98); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}

@media (max-width: 640px) {
  /* iOS Safari зумит страницу при фокусе, если шрифт поля < 16px */
  input, textarea, select { font-size: 16px !important; }
  button { -webkit-tap-highlight-color: transparent; }
  *::-webkit-scrollbar { width: 4px; height: 4px; }
}
`;

/* ───────────────────────── Оболочка браузера ───────────────────────── */

export interface ThemeMetaOptions {
  /** Цвет адресной строки: шапка или фон страницы. @default 'surface' */
  barColor?: 'surface' | 'bg';
  /** @deprecated Игнорируется: иконка вкладки не меняется при смене темы. */
  favicon?: boolean;
  /** @deprecated Игнорируется: знак на favicon больше не генерируется. */
  mark?: string;
  /** @deprecated Игнорируется: форма плашки favicon больше не используется. */
  shape?: 'rounded' | 'circle';
}

const META_DEFAULTS: ThemeMetaOptions = { barColor: 'surface' };
let metaDefaults: ThemeMetaOptions = { ...META_DEFAULTS };

/** Настройки оболочки по умолчанию (вызывается модулем приложения). */
export function setThemeMetaDefaults(next: ThemeMetaOptions | null): void {
  metaDefaults = next ? { ...META_DEFAULTS, ...next } : { ...META_DEFAULTS };
}

function ensureMeta(name: string, id: string): HTMLMetaElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById(id) as HTMLMetaElement | null;
  if (!el) {
    el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement('meta');
      el.name = name;
      document.head.appendChild(el);
    }
    el.id = id;
  }
  return el;
}

/**
 * Снимает link, оставленный прежней версией библиотеки.
 * Собственную иконку сервиса (link из index.html) не трогаем.
 */
function removeThemeFavicon(): void {
  if (typeof document === 'undefined') return;
  document.getElementById('kbs-favicon')?.remove();
}

/** Красим только адресную строку / плитку — иконку вкладки не трогаем. */
function applyBrowserChrome(theme: Theme, opts: ThemeMetaOptions): void {
  if (typeof document === 'undefined') return;
  const bar = opts.barColor === 'bg' ? theme.bg : theme.bgSurface;
  ensureMeta('theme-color', 'kbs-theme-color')?.setAttribute('content', bar);
  ensureMeta('msapplication-TileColor', 'kbs-tile-color')?.setAttribute('content', bar);
}

/**
 * Инжектит базовые стили библиотеки (идемпотентно по id).
 * @param theme если передана — выставляет переменные скроллбаров, color-scheme
 *              и цвет адресной строки мобильного браузера.
 * @param meta  переопределение настроек оболочки для конкретного вызова.
 */
export function useGlobalStyles(theme?: Theme, meta?: ThemeMetaOptions): void {
  useStyleTag(GLOBAL_STYLE_ID, GLOBAL_CSS);

  const barColor = meta?.barColor ?? metaDefaults.barColor ?? 'surface';

  useIsoLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    removeThemeFavicon();
    if (!theme) return;
    const r = document.documentElement;
    r.style.setProperty('--kbs-sb-thumb', theme.scrollbarThumb);
    r.style.setProperty('--kbs-sb-track', 'transparent');
    r.style.setProperty('--kbs-sb-accent', theme.accent);
    r.style.setProperty('color-scheme', colorScheme(theme.bg));
    applyBrowserChrome(theme, { barColor });
  }, [theme, barColor]);
}
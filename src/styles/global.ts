// global.ts — базовые стили UI Kit + оформление оболочки браузера.
//
// ИЗМЕНЕНИЕ (идея 9): useGlobalStyles(theme) теперь красит и «chrome» браузера:
//  • <meta name="theme-color"> — адресная строка мобильного браузера
//    совпадает с шапкой сервиса (по умолчанию bgSurface);
//  • msapplication-TileColor — плитка Windows;
//  • favicon перерисовывается в палитре активной темы (SVG data-URI:
//    акцентная плашка + знак сервиса). Меняется вместе с темой.
//
// Favicon opt-in: сырые вызовы useGlobalStyles(theme) его не трогают.
// createAppModule включает его сам (знак — первая буква названия сервиса),
// отключается опцией themeMeta: { favicon: false } или themeMeta: false.
//
// Reset намеренно минимальный: box-sizing, обнуление полей, шрифт, сглаживание.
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
  input, textarea, select { font-size: 16px !important; }
  button { -webkit-tap-highlight-color: transparent; }
  *::-webkit-scrollbar { width: 4px; height: 4px; }
}
`;

/* ───────────────────────── Оболочка браузера ───────────────────────── */

export interface ThemeMetaOptions {
  /** Перерисовывать favicon в палитре темы. @default false */
  favicon?: boolean;
  /** Знак на favicon (буква/глиф). @default '◈' */
  mark?: string;
  /** Цвет адресной строки: шапка или фон страницы. @default 'surface' */
  barColor?: 'surface' | 'bg';
  /** Форма плашки favicon. @default 'rounded' */
  shape?: 'rounded' | 'circle';
}

let metaDefaults: ThemeMetaOptions = { favicon: false, barColor: 'surface', shape: 'rounded' };

/** Настройки оболочки по умолчанию (вызывается модулем приложения). */
export function setThemeMetaDefaults(next: ThemeMetaOptions | null): void {
  metaDefaults = next
    ? { favicon: false, barColor: 'surface', shape: 'rounded', ...next }
    : { favicon: false, barColor: 'surface', shape: 'rounded' };
}

const escapeXml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => (
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&apos;'
  ));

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

function applyBrowserChrome(theme: Theme, opts: ThemeMetaOptions): void {
  if (typeof document === 'undefined') return;
  const bar = opts.barColor === 'bg' ? theme.bg : theme.bgSurface;
  ensureMeta('theme-color', 'kbs-theme-color')?.setAttribute('content', bar);
  ensureMeta('msapplication-TileColor', 'kbs-tile-color')?.setAttribute('content', bar);

  if (!opts.favicon) return;
  const mark = escapeXml((opts.mark ?? '◈').slice(0, 2));
  const rx = opts.shape === 'circle' ? 32 : 14;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="${rx}" fill="${theme.accent}"/>` +
    `<text x="32" y="45" text-anchor="middle" font-family="system-ui,Segoe UI,Roboto,Arial,sans-serif" ` +
    `font-size="36" font-weight="700" fill="${theme.accentText}">${mark}</text></svg>`;

  let link = document.getElementById('kbs-favicon') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.id = 'kbs-favicon';
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.type = 'image/svg+xml';
  link.setAttribute('sizes', 'any');
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Инжектит базовые стили библиотеки (идемпотентно по id).
 * @param theme если передана — выставляет переменные скроллбаров, color-scheme
 *              и оформление оболочки браузера (адресная строка, favicon).
 * @param meta  переопределение настроек оболочки для конкретного вызова.
 */
export function useGlobalStyles(theme?: Theme, meta?: ThemeMetaOptions): void {
  useStyleTag(GLOBAL_STYLE_ID, GLOBAL_CSS);

  const favicon = meta?.favicon ?? metaDefaults.favicon ?? false;
  const mark = meta?.mark ?? metaDefaults.mark ?? '◈';
  const barColor = meta?.barColor ?? metaDefaults.barColor ?? 'surface';
  const shape = meta?.shape ?? metaDefaults.shape ?? 'rounded';

  useIsoLayoutEffect(() => {
    if (!theme || typeof document === 'undefined') return;
    const r = document.documentElement;
    r.style.setProperty('--kbs-sb-thumb', theme.scrollbarThumb);
    r.style.setProperty('--kbs-sb-track', 'transparent');
    r.style.setProperty('--kbs-sb-accent', theme.accent);
    r.style.setProperty('color-scheme', colorScheme(theme.bg));
    applyBrowserChrome(theme, { favicon, mark, barColor, shape });
  }, [theme, favicon, mark, barColor, shape]);
}
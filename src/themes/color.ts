// color.ts - UI Kit
// themes/color.ts — разбор CSS-цвета и производные: альфа, смешивание,
// яркость по WCAG, контрастный текст.
//
// НОВЫЙ ФАЙЛ (L4 + новые темы).
//  • Разбор цвета жил только в charts/shared.ts (hex/rgb/hsl), а themes/theme.ts
//    понимал один hex. Из-за этого Badge и Table полагались на color-mix(),
//    которого нет в Safari < 16.2: soft-бейдж становился прозрачным, а выделение
//    строки таблицы исчезало вовсе.
//  • Теперь цвет считается в JS: withAlpha / mixColors возвращают готовый rgba,
//    color-mix не нужен ни в одном компоненте.
//  • readableTextOn выбирает текст по РЕАЛЬНОМУ контрасту (WCAG), а не по
//    произвольному порогу яркости: жёлтый и мятный акценты новых тем получают
//    тёмный текст, синий — светлый.
//
// Поддерживаются: #rgb / #rgba / #rrggbb / #rrggbbaa, rgb(a), hsl(a)
// (запятые и современный синтаксис с '/', проценты), 'transparent'.
// Именованные цвета и прочее → null: вызывающая сторона решает, что делать.

export type RGBA = [number, number, number, number];

const HEX_RE = /^#([0-9a-f]{3,8})$/i;
const FN_RE = /^(rgba?|hsla?)\(([^)]*)\)$/i;

const clamp255 = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));
const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/** Альфа: '0.5', '50%', undefined → 1. */
function parseAlpha(raw?: string): number {
  if (raw === undefined || raw === '') return 1;
  const n = parseFloat(raw);
  if (!isFinite(n)) return 1;
  return clamp01(raw.trim().endsWith('%') ? n / 100 : n);
}

/** HSL → RGB (h в градусах, s и l в процентах). */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hh = ((((h % 360) + 360) % 360) / 360);
  const ss = clamp01(s / 100);
  const ll = clamp01(l / 100);
  if (ss === 0) { const v = clamp255(ll * 255); return [v, v, v]; }
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
  const p = 2 * ll - q;
  const hue2rgb = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    clamp255(hue2rgb(hh + 1 / 3) * 255),
    clamp255(hue2rgb(hh) * 255),
    clamp255(hue2rgb(hh - 1 / 3) * 255),
  ];
}

/* Кэш: цвета тем и серий повторяются у сотен ячеек — парсим один раз. */
const PARSE_CACHE = new Map<string, RGBA | null>();
const CACHE_MAX = 512;

/** CSS-цвет → [r, g, b, a] (0..255, 0..1). Нераспознанное → null. */
export function parseColor(color: string): RGBA | null {
  const key = String(color ?? '').trim().toLowerCase();
  if (!key) return null;
  if (PARSE_CACHE.has(key)) return PARSE_CACHE.get(key) ?? null;

  const result = parseColorUncached(key);
  if (PARSE_CACHE.size >= CACHE_MAX) PARSE_CACHE.clear();
  PARSE_CACHE.set(key, result);
  return result;
}

function parseColorUncached(t: string): RGBA | null {
  if (t === 'transparent') return [0, 0, 0, 0];
  if (t === 'none' || t === 'currentcolor') return null;

  const hex = HEX_RE.exec(t);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    ];
  }

  const fn = FN_RE.exec(t);
  if (!fn) return null;
  const kind = fn[1];
  const body = fn[2].trim();

  // Альфа отделяется '/' (современный синтаксис) либо последней запятой.
  let main = body;
  let alphaRaw: string | undefined;
  const slash = body.split('/');
  if (slash.length === 2) {
    main = slash[0].trim();
    alphaRaw = slash[1].trim();
  } else {
    const parts = body.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length === 4) { alphaRaw = parts[3]; main = parts.slice(0, 3).join(' '); }
    else main = parts.join(' ');
  }

  const nums = main.split(/[\s,]+/).filter(Boolean);
  if (nums.length < 3) return null;
  const alpha = parseAlpha(alphaRaw);

  if (kind.startsWith('rgb')) {
    const ch = (s: string): number => (s.endsWith('%') ? clamp255(parseFloat(s) * 2.55) : clamp255(parseFloat(s)));
    const r = ch(nums[0]), g = ch(nums[1]), b = ch(nums[2]);
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return null;
    return [r, g, b, alpha];
  }

  const h = parseFloat(nums[0]);
  const s = parseFloat(nums[1]);
  const l = parseFloat(nums[2]);
  if (!isFinite(h) || !isFinite(s) || !isFinite(l)) return null;
  const [r, g, b] = hslToRgb(h, s, l);
  return [r, g, b, alpha];
}

const fmtAlpha = (a: number): string => String(Math.round(clamp01(a) * 1000) / 1000);

/**
 * Цвет с заданной альфой → 'rgba(...)'. Замена color-mix(... , transparent).
 * Нераспознанный цвет возвращается как есть (лучше непрозрачный, чем невидимый).
 */
export function withAlpha(color: string, alpha: number): string {
  const rgba = parseColor(color);
  if (!rgba) return color;
  return `rgba(${rgba[0]}, ${rgba[1]}, ${rgba[2]}, ${fmtAlpha(alpha * rgba[3])})`;
}

/**
 * Смешивание двух цветов в sRGB. weight — доля ПЕРВОГО цвета (0..1).
 * Замена `color-mix(in srgb, A w%, B)`: работает в любом браузере.
 * Если первый цвет не распознан — возвращается второй (безопасный фон).
 */
export function mixColors(a: string, b: string, weight: number): string {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!cb) return ca ? a : b;
  if (!ca) return b;
  const w = clamp01(weight);
  const mix = (i: 0 | 1 | 2) => Math.round(ca[i] * w + cb[i] * (1 - w));
  const alpha = ca[3] * w + cb[3] * (1 - w);
  const r = mix(0), g = mix(1), bl = mix(2);
  return alpha >= 0.999 ? `rgb(${r}, ${g}, ${bl})` : `rgba(${r}, ${g}, ${bl}, ${fmtAlpha(alpha)})`;
}

/** sRGB-канал → линейная яркость. */
const toLinear = (v: number): number => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

/**
 * Относительная яркость по WCAG (0 — чёрный, 1 — белый).
 * null — цвет не распознан или полупрозрачный (фон под ним неизвестен).
 */
export function colorLuminance(color: string): number | null {
  const rgba = parseColor(color);
  if (!rgba || rgba[3] < 0.5) return null;
  return 0.2126 * toLinear(rgba[0]) + 0.7152 * toLinear(rgba[1]) + 0.0722 * toLinear(rgba[2]);
}

/** Контраст двух яркостей по WCAG (1..21). */
export function contrastRatio(l1: number, l2: number): number {
  const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

const DARK_INK_LUM = 0.0055; // '#0b0f17'

/**
 * Контрастный текст поверх произвольного CSS-цвета.
 * Выбирается вариант с БОЛЬШИМ контрастом, а не по порогу яркости:
 * мятный и золотой акценты получают тёмный текст, синий — светлый.
 * Нераспознанный цвет → светлый текст (вызывающая сторона добавит обводку).
 */
export function readableTextOn(color: string, dark = '#0b0f17', light = '#ffffff'): string {
  const lum = colorLuminance(color);
  if (lum === null) return light;
  const darkLum = colorLuminance(dark) ?? DARK_INK_LUM;
  const lightLum = colorLuminance(light) ?? 1;
  return contrastRatio(lum, darkLum) >= contrastRatio(lum, lightLum) ? dark : light;
}
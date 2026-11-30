// shared.ts - UI Kit
// charts/shared.ts — общие утилиты диаграмм:
// цвет по id, контраст текста поверх цвета, dismiss по тапу вне.
//
// ДОБАВЛЕНО: colorLuminance / readableTextOn — корректный контраст подписей
// внутри баров и сегментов. themes.readableOn() понимает только hex, а серии
// диаграмм приходят как 'rgb(78, 121, 167)' и 'hsl(210, 65%, 55%)'.
import { useEffect, useRef } from 'react';

const CSS_FN_COLOR = /^(rgb|rgba|hsl|hsla)\(/i;

/** Быстрый строковый хеш FNV-1a (Unicode-safe: кириллица, эмодзи, иероглифы). */
function stringHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Стабильный CSS-цвет по id/имени: '#…' и css-функции — как есть;
 * число/строка — HSL по золотому сечению (равномерное распределение оттенков).
 */
export function getColorById(id: string | number): string {
  if (typeof id === 'string') {
    const t = id.trim();
    if (t.startsWith('#')) return t;
    if (CSS_FN_COLOR.test(t)) return t;
  }
  let seed: number;
  if (typeof id === 'number') seed = id;
  else {
    const asNum = Number(id);
    seed = id.trim() !== '' && !isNaN(asNum) ? asNum : stringHash(id);
  }
  const phi = 0.618033988749895;
  const frac = (((seed * phi) % 1) + 1) % 1;
  return `hsl(${Math.round(frac * 360)}, 65%, 55%)`;
}

/* ───────────────────────── Разбор CSS-цвета ───────────────────────── */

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
  if (ss === 0) {
    const v = clamp255(ll * 255);
    return [v, v, v];
  }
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

/**
 * '#rgb' / '#rgba' / '#rrggbb' / '#rrggbbaa',
 * 'rgb(r g b / a)' / 'rgba(r, g, b, a)' (значения и проценты),
 * 'hsl(h s% l% / a)' / 'hsla(h, s%, l%, a)'.
 * Именованные цвета и прочее — null (вызывающая сторона решает, что делать).
 */
function parseCssColor(color: string): [number, number, number, number] | null {
  if (!color) return null;
  const t = String(color).trim().toLowerCase();
  if (!t || t === 'transparent' || t === 'none' || t === 'currentcolor') return null;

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
    if (parts.length === 4) {
      alphaRaw = parts[3];
      main = parts.slice(0, 3).join(' ');
    } else {
      main = parts.join(' ');
    }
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

/* Кэш: цвета серий повторяются у сотен баров — парсим один раз. */
const LUM_CACHE = new Map<string, number | null>();
const LUM_CACHE_MAX = 512;

/**
 * Относительная яркость цвета по WCAG (0 — чёрный, 1 — белый) с линеаризацией sRGB.
 * null — цвет не распознан или полупрозрачный (фон под ним неизвестен).
 */
export function colorLuminance(color: string): number | null {
  const key = String(color ?? '').trim().toLowerCase();
  if (LUM_CACHE.has(key)) return LUM_CACHE.get(key) ?? null;

  const rgba = parseCssColor(key);
  let result: number | null = null;
  if (rgba && rgba[3] >= 0.5) {
    const lin = (v: number): number => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    result = 0.2126 * lin(rgba[0]) + 0.7152 * lin(rgba[1]) + 0.0722 * lin(rgba[2]);
  }

  if (LUM_CACHE.size >= LUM_CACHE_MAX) LUM_CACHE.clear();
  LUM_CACHE.set(key, result);
  return result;
}

/**
 * Контрастный текст поверх произвольного CSS-цвета (hex / rgb / hsl).
 * Нераспознанный цвет → светлый текст: вызывающая сторона добавляет обводку.
 */
export function readableTextOn(color: string, dark = '#0b0f17', light = '#ffffff'): string {
  const lum = colorLuminance(color);
  if (lum === null) return light;
  return lum > 0.4 ? dark : light;
}

/* ───────────────────────── Dismiss по тапу вне ───────────────────────── */

/**
 * Снимает выделение при клике/тапе вне интерактивных элементов.
 * Мышь — сразу на pointerdown; touch — на pointerup без скролла.
 */
export function useDismissOnOutsideTap(
  enabled: boolean,
  onDismiss: () => void,
  selector: string,
  moveThreshold = 8,
): void {
  const onDismissRef = useRef(onDismiss);
  useEffect(() => { onDismissRef.current = onDismiss; });

  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;
    let x0 = 0, y0 = 0, pendingTouch = false;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || target.closest(selector)) return;
      if (e.pointerType === 'mouse') { onDismissRef.current(); return; }
      x0 = e.clientX; y0 = e.clientY; pendingTouch = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pendingTouch) return;
      pendingTouch = false;
      if (Math.hypot(e.clientX - x0, e.clientY - y0) > moveThreshold) return;
      onDismissRef.current();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointerup', onPointerUp);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
    };
  }, [enabled, selector, moveThreshold]);
}
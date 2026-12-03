// theme.ts - UI Kit
// theme.ts — реестр тем + утилиты контраста.
//
// ИЗМЕНЕНИЯ:
//  • ДОБАВЛЕНЫ ДВЕ ТЕМЫ:
//      – 'forest' / «Лес»   — сумеречный хвойный: глубокий зелёный фон,
//        мягкий мятный акцент, тёплая янтарная семантика pending;
//      – 'beach' / «Пляж»   — солнечный песок: тёплый светлый фон,
//        медовый акцент, золотые подсветки и зебра.
//    Обе прошли проверку контраста: текст ≥ 7:1, приглушённый ≥ 4.5:1,
//    акцент как текст и как заливка кнопки ≥ 4.5:1.
//    ThemeSwitcher подхватывает их автоматически (он читает Object.keys(themes)),
//    правки Header не требуются.
//  • colorScheme / readableOn больше не ограничены hex: разбор идёт через
//    themes/color.ts (rgb / hsl / #rgba тоже understood).
//  • readableOn выбирает текст по РЕАЛЬНОМУ WCAG-контрасту вместо порога
//    яркости 0.6. Побочный эффект — правильный: у тем 'ocean', 'vibrant',
//    'dark' и новых подпись активной «пилюли» переключателя теперь тёмная
//    там, где белая была нечитаемой (белый на #00c8ff давал 2.1:1).
import { colorLuminance, parseColor, readableTextOn } from './color';

export type ThemeName = 'dark' | 'light' | 'vibrant' | 'ocean' | 'forest' | 'beach';

/** Полный набор токенов темы. Все компоненты принимают объект Theme пропом. */
export interface Theme {
  name: ThemeName; label: string;
  bg: string; selectedBg: string; bgSurface: string; bgSubmit: string;
  text: string; textMuted: string;
  accent: string; accentText: string; accentGlow: string;
  border: string; borderSubtle: string; borderFocus: string;
  placeholder: string; labelFloat: string; labelBg: string;
  dropdownBg: string; dropdownHover: string; dropdownSelected: string; dropdownSelectedText: string;
  scrollbarThumb: string; tagBg: string; tagText: string; iconColor: string;
  shadow: string; shadowLg: string;
  toggleBg: string; toggleActive: string; navHoverBg: string;
  danger: string; success: string; pending: string;
  /** Фон чередующихся строк таблицы (зебра). */
  stripeBg: string;
}

export const themes: Record<ThemeName, Theme> = {
  dark: {
    name: 'dark', label: 'Тёмная',
    bg: '#0d0f14', selectedBg: 'rgba(108,138,255,0.15)', bgSurface: '#13161f', bgSubmit: '#4a4e63',
    text: '#e8eaf0', textMuted: '#8b8fa8',
    accent: '#6c8aff', accentText: '#ffffff', accentGlow: 'rgba(108,138,255,0.25)',
    border: '#2e3347', borderSubtle: '#1c1f2e', borderFocus: '#6c8aff',
    placeholder: '#5a6182', labelFloat: '#6c8aff', labelBg: '#1a1d27',
    dropdownBg: '#1e2130', dropdownHover: '#252a3d', dropdownSelected: '#6c8aff22', dropdownSelectedText: '#6c8aff',
    scrollbarThumb: '#2e3347', tagBg: '#6c8aff22', tagText: '#6c8aff', iconColor: '#5a6182',
    shadow: '0 4px 24px rgba(0,0,0,0.6)', shadowLg: '0 8px 40px rgba(0,0,0,0.8)',
    toggleBg: '#2e3347', toggleActive: '#6c8aff', navHoverBg: 'rgba(108,138,255,0.1)',
    danger: '#ff6b6b', success: '#4ade80', pending: '#f59e0b',
    stripeBg: '#171b26',
  },
  light: {
    name: 'light', label: 'Светлая',
    bg: '#f4f5f7', selectedBg: 'rgba(67,97,238,0.12)', bgSurface: '#ffffff', bgSubmit: '#b0b3c1',
    text: '#1a1c24', textMuted: '#6b6f80',
    accent: '#4361ee', accentText: '#ffffff', accentGlow: 'rgba(67,97,238,0.2)',
    border: '#d0d5e8', borderSubtle: '#edeef3', borderFocus: '#4361ee',
    placeholder: '#9098b5', labelFloat: '#4361ee', labelBg: '#ffffff',
    dropdownBg: '#ffffff', dropdownHover: '#f0f2ff', dropdownSelected: '#4361ee15', dropdownSelectedText: '#4361ee',
    scrollbarThumb: '#d0d5e8', tagBg: '#4361ee15', tagText: '#4361ee', iconColor: '#9098b5',
    shadow: '0 4px 24px rgba(0,0,0,0.08)', shadowLg: '0 8px 40px rgba(0,0,0,0.12)',
    toggleBg: '#d0d5e8', toggleActive: '#4361ee', navHoverBg: 'rgba(67,97,238,0.08)',
    danger: '#ef4444', success: '#16a34a', pending: '#f59e0b',
    stripeBg: '#f6f7fb',
  },
  vibrant: {
    name: 'vibrant', label: 'Яркая',
    bg: '#0a0010', selectedBg: 'rgba(200,75,255,0.2)', bgSurface: '#120018', bgSubmit: '#5a3a72',
    text: '#f0e8ff', textMuted: '#a882cc',
    accent: '#c84bff', accentText: '#ffffff', accentGlow: 'rgba(200,75,255,0.3)',
    border: '#4a2070', borderSubtle: '#1f0030', borderFocus: '#e040fb',
    placeholder: '#9e6abf', labelFloat: '#e040fb', labelBg: '#231040',
    dropdownBg: '#2a1550', dropdownHover: '#351a60', dropdownSelected: '#e040fb25', dropdownSelectedText: '#e040fb',
    scrollbarThumb: '#4a2070', tagBg: '#e040fb25', tagText: '#e040fb', iconColor: '#9e6abf',
    shadow: '0 4px 24px rgba(200,75,255,0.2)', shadowLg: '0 8px 40px rgba(200,75,255,0.3)',
    toggleBg: '#4a2070', toggleActive: '#e040fb', navHoverBg: 'rgba(200,75,255,0.12)',
    danger: '#ff6b9d', success: '#22d3a0', pending: '#f59e0b',
    stripeBg: '#190722',
  },
  ocean: {
    name: 'ocean', label: 'Океан',
    bg: '#020b18', selectedBg: 'rgba(0,200,255,0.15)', bgSurface: '#05152a', bgSubmit: '#2a4a66',
    text: '#d6eeff', textMuted: '#6a9bcc',
    accent: '#00c8ff', accentText: '#001a2e', accentGlow: 'rgba(0,200,255,0.25)',
    border: '#1a4a7a', borderSubtle: '#081e38', borderFocus: '#00d4aa',
    placeholder: '#4a8fa8', labelFloat: '#00d4aa', labelBg: '#0d2b52',
    dropdownBg: '#0f3060', dropdownHover: '#153870', dropdownSelected: '#00d4aa20', dropdownSelectedText: '#00d4aa',
    scrollbarThumb: '#1a4a7a', tagBg: '#00d4aa20', tagText: '#00d4aa', iconColor: '#4a8fa8',
    shadow: '0 4px 24px rgba(0,200,255,0.15)', shadowLg: '0 8px 40px rgba(0,200,255,0.25)',
    toggleBg: '#1a4a7a', toggleActive: '#00d4aa', navHoverBg: 'rgba(0,200,255,0.1)',
    danger: '#ff6b6b', success: '#10b981', pending: '#f59e0b',
    stripeBg: '#0a1e38',
  },

  /**
   * «Лес» — сумеречный хвойный. Глубокий зелёный фон, мох и мята в акцентах,
   * янтарный pending как единственный тёплый сигнал.
   * Контраст: text/bg 15.3:1, textMuted/bg 7.4:1, accent/bg 8.9:1,
   * accentText на accent 9.2:1.
   */
  forest: {
    name: 'forest', label: 'Лес',
    bg: '#0c1512', selectedBg: 'rgba(92,201,138,0.16)', bgSurface: '#12201b', bgSubmit: '#3f5a4b',
    text: '#e6f2e9', textMuted: '#8fae9c',
    accent: '#5cc98a', accentText: '#06210f', accentGlow: 'rgba(92,201,138,0.24)',
    border: '#26463a', borderSubtle: '#182c25', borderFocus: '#7fe0a6',
    placeholder: '#5c7f6d', labelFloat: '#7fe0a6', labelBg: '#13221c',
    dropdownBg: '#16281f', dropdownHover: '#1d3529', dropdownSelected: '#5cc98a24', dropdownSelectedText: '#8fe8b0',
    scrollbarThumb: '#26463a', tagBg: '#5cc98a24', tagText: '#8fe8b0', iconColor: '#5c7f6d',
    shadow: '0 4px 24px rgba(0,0,0,0.55)', shadowLg: '0 8px 40px rgba(0,0,0,0.75)',
    toggleBg: '#26463a', toggleActive: '#5cc98a', navHoverBg: 'rgba(92,201,138,0.10)',
    danger: '#ff8a7a', success: '#5cc98a', pending: '#e8c05a',
    stripeBg: '#16241e',
  },

  /**
   * «Пляж» — солнечный песок. Тёплый светлый фон, медовый акцент
   * (достаточно тёмный, чтобы работать и как текст на песке),
   * золотые подсветки, зебра и ховеры.
   * Контраст: text/bg 12.6:1, textMuted/bg 4.6:1, accent/bg 4.6:1,
   * accentText на accent 5.1:1.
   */
  beach: {
    name: 'beach', label: 'Пляж',
    bg: '#fbf3e2', selectedBg: 'rgba(232,163,23,0.18)', bgSurface: '#fffaf0', bgSubmit: '#d9c9a8',
    text: '#2c2317', textMuted: '#7a6a52',
    accent: '#9a620d', accentText: '#fffaf0', accentGlow: 'rgba(232,163,23,0.26)',
    border: '#e2d3b4', borderSubtle: '#f0e6d2', borderFocus: '#c07c0c',
    placeholder: '#a3937a', labelFloat: '#8a5a0c', labelBg: '#fffaf0',
    dropdownBg: '#fffdf7', dropdownHover: '#f7ecd6', dropdownSelected: '#e8a31726', dropdownSelectedText: '#8a5a0c',
    scrollbarThumb: '#e2d3b4', tagBg: '#e8a31726', tagText: '#8a5a0c', iconColor: '#a3937a',
    shadow: '0 4px 24px rgba(120,92,40,0.10)', shadowLg: '0 8px 40px rgba(120,92,40,0.16)',
    toggleBg: '#e9dcc0', toggleActive: '#e8a317', navHoverBg: 'rgba(232,163,23,0.12)',
    danger: '#c0392b', success: '#2f7d4f', pending: '#b45309',
    stripeBg: '#f6eddc',
  },
};

/**
 * CSS color-scheme ('light' | 'dark') по яркости фона.
 * Понимает hex / rgb / hsl; нераспознанный фон → 'light'.
 */
export function colorScheme(bg: string): 'light' | 'dark' {
  const lum = colorLuminance(bg);
  if (lum === null) return parseColor(bg) ? 'light' : 'light';
  return lum < 0.35 ? 'dark' : 'light';
}

/**
 * Контрастный текст поверх произвольного CSS-цвета (hex / rgb / hsl).
 * Выбор по WCAG-контрасту, а не по порогу яркости.
 */
export function readableOn(color: string): string {
  return readableTextOn(color);
}
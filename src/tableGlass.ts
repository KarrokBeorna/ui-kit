// tableGlass.ts — «стеклянная» палитра таблицы.
//
// Фон таблицы рисуется ДВУМЯ слоями: подложка-контейнер и фон строки.
// Если обоим дать одну и ту же альфу, они перемножатся и прозрачность
// почти исчезнет. Поэтому альфа слоя подбирается так, чтобы ИТОГОВАЯ
// непрозрачность равнялась заданной: a = 1 − √(pct/100).
//
// Шапка и закреплённые колонки, наоборот, обязаны быть непрозрачными:
// под ними при прокрутке уезжают строки/ячейки, и сквозь них просвечивал
// бы «призрачный» текст. Для них считается сплошной цвет, визуально
// совпадающий с полупрозрачным телом таблицы (flatten / glassSolid).
import { useMemo } from 'react';
import type { Theme } from './themes/theme';
import { mixColors, parseColor, withAlpha } from './themes/color';
import { TABLE_TRANSPARENCY_MAX } from './decor';

const clampPct = (v: number): number =>
  Math.max(0, Math.min(TABLE_TRANSPARENCY_MAX, Math.round(Number.isFinite(v) ? v : 0)));

/** rgba → непрозрачный цвет, как если бы он лежал на backdrop. */
export function flatten(color: string, backdrop: string): string {
  const c = parseColor(color);
  const b = parseColor(backdrop);
  if (!c || !b) return color;
  const a = c[3];
  if (a >= 0.999) return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  const m = (i: 0 | 1 | 2) => Math.round(c[i] * a + b[i] * (1 - a));
  return `rgb(${m(0)}, ${m(1)}, ${m(2)})`;
}

/** Сплошной эквивалент полупрозрачной поверхности — для шапки и sticky. */
export function glassSolid(theme: Theme, transparencyPct: number): string {
  const pct = clampPct(transparencyPct);
  return pct === 0 ? theme.bgSurface : mixColors(theme.bgSurface, theme.bg, 1 - pct / 100);
}

/**
 * Тема таблицы с учётом прозрачности.
 * layers=2 — контейнер + строка (десктоп), layers=1 — одиночная карточка.
 * При 0 % возвращается исходный объект: остальные сервисы не меняются.
 */
export function useTableGlass(theme: Theme, transparencyPct: number, layers: 1 | 2 = 2): Theme {
  return useMemo(() => {
    const pct = clampPct(transparencyPct);
    if (pct === 0) return theme;
    const a = layers === 2 ? 1 - Math.sqrt(pct / 100) : 1 - pct / 100;
    return {
      ...theme,
      bgSurface: withAlpha(theme.bgSurface, a),
      stripeBg: withAlpha(theme.stripeBg, a),
    };
  }, [theme, transparencyPct, layers]);
}
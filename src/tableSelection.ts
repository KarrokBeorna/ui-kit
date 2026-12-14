// tableSelection.ts - UI Kit
// Excel-подобное выделение для десктопных таблиц.
//
//  • Полные столбцы выделяются буквенной строкой (A, B, C…) над заголовками.
//    Выделение столбца действует на ВСЕ страницы текущего набора данных.
//  • Ячейки: клик, протяжка прямоугольником, Shift+клик — прямоугольник от
//    якоря, Ctrl/Cmd — добавление/снятие. Esc — снять, Ctrl+C — TSV в буфер,
//    Ctrl+A (курсор над таблицей) — все столбцы.
//  • Счётчики для Pagination: cells — выделенные ячейки, values — непустые
//    значения (как «Количество» в статус-баре Excel).
//  • Копирование: строки в порядке данных, столбцы в порядке отображения;
//    значение через render (если он вернул строку), иначе сырое; TSV-кавычки
//    для табов/переносов — Excel понимает.

import { useCallback, useMemo, useState } from 'react';
import type { Column } from './components/Table';

/** Разделитель в ключе ячейки — не встречается в id строк и ключах колонок. */
const SEP = '\u0001';

/** Ключ ячейки: строка (rowKey) + колонка. */
export const cellKey = (rowId: string | number, colKey: string): string =>
  `${String(rowId)}${SEP}${colKey}`;

/** Буква столбца как в Excel: A…Z, AA, AB… */
export function columnLetter(index: number): string {
  let n = index + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export interface TableSelectionState {
  /** Полностью выделенные столбцы (по ключу) — на всех страницах набора. */
  columns: Set<string>;
  /** Отдельные ячейки: cellKey(rowId, colKey). */
  cells: Set<string>;
  /** Активная ячейка (последний клик) — рамка как у активной ячейки Excel. */
  focus: string | null;
}

export interface TableSelectionApi {
  columns: ReadonlySet<string>;
  cells: ReadonlySet<string>;
  focus: string | null;
  hasSelection: boolean;
  isCellSelected: (rowId: string | number, colKey: string) => boolean;
  isColumnSelected: (colKey: string) => boolean;
  /** Полная замена выделения (протяжка, Ctrl+A, одиночный клик). */
  set: (next: { columns?: Iterable<string>; cells?: Iterable<string>; focus?: string | null }) => void;
  /** Ctrl+клик по ячейке: добавить/снять, столбцы сохраняются. */
  toggleCell: (rowId: string | number, colKey: string) => void;
  /** Ctrl+клик по букве столбца: добавить/снять столбец. */
  toggleColumn: (colKey: string) => void;
  clear: () => void;
}

/** Состояние выделения. Создаётся в DataTable, взаимодействия — в Table. */
export function useTableSelection(): TableSelectionApi {
  const [state, setState] = useState<TableSelectionState>({
    columns: new Set(), cells: new Set(), focus: null,
  });

  const set = useCallback((next: {
    columns?: Iterable<string>; cells?: Iterable<string>; focus?: string | null;
  }) => {
    setState({
      columns: new Set(next.columns ?? []),
      cells: new Set(next.cells ?? []),
      focus: next.focus ?? null,
    });
  }, []);

  const toggleCell = useCallback((rowId: string | number, colKey: string) => {
    const key = cellKey(rowId, colKey);
    setState((prev) => {
      const cells = new Set(prev.cells);
      if (cells.has(key)) cells.delete(key); else cells.add(key);
      return { columns: new Set(prev.columns), cells, focus: key };
    });
  }, []);

  const toggleColumn = useCallback((colKey: string) => {
    setState((prev) => {
      const columns = new Set(prev.columns);
      if (columns.has(colKey)) columns.delete(colKey); else columns.add(colKey);
      return { columns, cells: new Set(prev.cells), focus: null };
    });
  }, []);

  const clear = useCallback(() => {
    setState({ columns: new Set(), cells: new Set(), focus: null });
  }, []);

  return useMemo(() => ({
    columns: state.columns,
    cells: state.cells,
    focus: state.focus,
    hasSelection: state.columns.size > 0 || state.cells.size > 0,
    isCellSelected: (rowId, colKey) =>
      state.columns.has(colKey) || state.cells.has(cellKey(rowId, colKey)),
    isColumnSelected: (colKey) => state.columns.has(colKey),
    set, toggleCell, toggleColumn, clear,
  }), [state, set, toggleCell, toggleColumn, clear]);
}

export interface SelectionStats {
  /** Выделено ячеек. */
  cells: number;
  /** Из них непустых значений — это число показываем в Pagination. */
  values: number;
}

const isValue = (v: unknown): boolean => v !== null && v !== undefined && v !== '';

/**
 * Счётчики выделения по ПОЛНОМУ набору данных (все страницы).
 * Столбец считается выделенным для каждой строки; ячейки — точечно.
 * Пересечения не двосятся; исчезнувшие после фильтра строки не считаются.
 */
export function computeSelectionStats<T extends Record<string, any>>(
  data: T[], columns: Column<T>[], selection: TableSelectionApi, rowKey: string,
): SelectionStats {
  if (!selection.hasSelection || columns.length === 0) return { cells: 0, values: 0 };
  const cols = columns.filter((c) => c.selectable !== false);
  const colSet = new Set(cols.map((c) => c.key));
  let cells = 0;
  let values = 0;

  const fullCols = cols.filter((c) => selection.columns.has(c.key));
  if (fullCols.length > 0) {
    for (const row of data) {
      for (const c of fullCols) {
        cells++;
        if (isValue(row[c.key])) values++;
      }
    }
  }

  if (selection.cells.size > 0) {
    const byId = new Map<string, T>();
    for (const row of data) byId.set(String(row[rowKey]), row);
    for (const key of selection.cells) {
      const i = key.indexOf(SEP);
      const rid = key.slice(0, i);
      const ck = key.slice(i + 1);
      if (!colSet.has(ck) || selection.columns.has(ck)) continue;
      const row = byId.get(rid);
      if (!row) continue;
      cells++;
      if (isValue(row[ck])) values++;
    }
  }
  return { cells, values };
}

/** Текст ячейки для буфера: render-строка → она; иначе сырое значение. */
function cellText<T extends Record<string, any>>(col: Column<T>, row: T): string {
  const raw = row[col.key];
  if (col.render) {
    const rendered = col.render(raw, row);
    if (typeof rendered === 'string') return rendered;
    if (typeof rendered === 'number') return String(rendered);
  }
  if (raw == null) return '';
  if (Array.isArray(raw)) return raw.join(', ');
  return String(raw);
}

/** TSV-экранирование: табы/переносы/кавычки → кавычки по правилам Excel. */
const quoteTsv = (s: string): string =>
  /[\t\n\r"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;

/**
 * Выделение → TSV. Строки — в порядке данных, столбцы — в порядке отображения;
 * невыделенные ячейки внутри охвата остаются пустыми. Одиночный прямоугольник
 * и набор полных столбцов копируются ровно собой.
 */
export function selectionToTsv<T extends Record<string, any>>(
  data: T[], columns: Column<T>[], selection: TableSelectionApi, rowKey: string,
): string {
  if (!selection.hasSelection) return '';
  const usedCols = new Set<string>();
  for (const key of selection.cells) usedCols.add(key.slice(key.indexOf(SEP) + 1));
  const cols = columns.filter((c) =>
    c.selectable !== false && (selection.columns.has(c.key) || usedCols.has(c.key)));
  if (cols.length === 0) return '';

  const lines: string[] = [];
  for (const row of data) {
    const rid = row[rowKey] as string | number;
    const marks = cols.map((c) =>
      selection.columns.has(c.key) || selection.cells.has(cellKey(rid, c.key)));
    if (!marks.some(Boolean)) continue;
    lines.push(cols.map((c, i) => (marks[i] ? quoteTsv(cellText(c, row)) : '')).join('\t'));
  }
  return lines.join('\n');
}

/** Копирование текста: Clipboard API, фолбэк — скрытая textarea + execCommand. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* permissions / insecure context — пробуем фолбэк */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
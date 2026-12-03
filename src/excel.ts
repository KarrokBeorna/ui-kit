// excel.ts - UI Kit
// excel.ts — сборка и стилизация .xlsx: общая рамка, стили заголовка/тела,
// текст ячейки для экспорта, скачивание книги.
//
// НОВЫЙ ФАЙЛ (Report Service).
//  • Перенесены EXCEL_BORDER / styleExcelHeader / styleExcelBody / cellText /
//    downloadXlsx из проектного utils.ts — теперь один источник для всех
//    сервисов, выгружающих таблицы в Excel.
//  • ДОБАВЛЕНО styleExcelCell(cell, opts): рамка + выравнивание + цвет/жирность
//    одним вызовом. Страницам больше не нужно присваивать cell.border /
//    cell.font / cell.alignment вручную (типичный случай — раскраска статусов
//    сканирования компонентов).
//  • ИСПРАВЛЕНИЕ (проблема 4): имя файла больше не ломается на Windows.
//    Проекты собирали его как `points_${new Date().toLocaleString()}.xlsx`,
//    а toLocaleString('ru-RU') даёт «03.12.2026, 14:05:09» — символы ':' и '/'
//    запрещены в именах файлов, браузер молча подменял имя. Добавлены
//    fileTimestamp() («2026-12-03_14-05-09») и sanitizeFileName();
//    downloadXlsx сам чистит имя и гарантирует расширение .xlsx.
//  • Скачивание делегировано utils.downloadBlob — единая точка
//    createObjectURL / click / revokeObjectURL, без дубля в каждом проекте.
//
// ЗАВИСИМОСТЕЙ НЕТ: exceljs не импортируется даже как type. Вместо этого
// описаны минимальные структурные типы (ExcelCellLike / ExcelRowLike /
// ExcelWorkbookLike), которым удовлетворяют реальные ExcelJS.Cell / Row /
// Workbook любой версии. Сервисы без exceljs продолжают собираться, а
// бандлер не тянет библиотеку в общий чанк.
import type { ReactNode } from 'react';
import { isoLocal, downloadBlob } from './utils';

/* ───────────────────────── Структурные типы ───────────────────────── */

/** Стили ячейки в терминологии exceljs (все поля необязательны). */
export type ExcelBorderStyle =
  | 'thin' | 'dotted' | 'dashDot' | 'hair' | 'dashDotDot' | 'slantDashDot'
  | 'mediumDashed' | 'mediumDashDotDot' | 'mediumDashDot' | 'medium'
  | 'double' | 'thick';

export interface ExcelBorderSide {
  style: ExcelBorderStyle;
  color?: { argb?: string; theme?: number; tint?: number };
}

export interface ExcelBorders {
  top?: ExcelBorderSide;
  left?: ExcelBorderSide;
  bottom?: ExcelBorderSide;
  right?: ExcelBorderSide;
  diagonal?: ExcelBorderSide & { up?: boolean; down?: boolean };
}

/**
 * Минимальная ячейка. Поля стилей намеренно `any`: точные типы exceljs
 * различаются между версиями (Fill — размеченное объединение, Borders —
 * Partial), и жёсткая типизация ломала бы сборку у части сервисов.
 * Реальный ExcelJS.Cell присваивается этому типу без кастов.
 */
export interface ExcelCellLike {
  fill?: any;
  border?: any;
  font?: any;
  alignment?: any;
  numFmt?: string;
  value?: any;
}

/** Минимальная строка листа (ExcelJS.Row). */
export interface ExcelRowLike {
  height?: number;
  eachCell(callback: (cell: ExcelCellLike, colNumber: number) => void): void;
  getCell(colNumber: number): ExcelCellLike;
}

/** Минимальная колонка листа (ExcelJS.Column) — для установки ширины. */
export interface ExcelColumnLike { width?: number }

/** Минимальный лист (ExcelJS.Worksheet). */
export interface ExcelWorksheetLike {
  name?: string;
  addRow(values: unknown[]): ExcelRowLike;
  getColumn(colNumber: number): ExcelColumnLike;
}

/** Минимальная книга (ExcelJS.Workbook). */
export interface ExcelWorkbookLike {
  addWorksheet(name: string, options?: any): ExcelWorksheetLike;
  xlsx: { writeBuffer(): Promise<unknown> };
}

/* ───────────────────────── Стили ───────────────────────── */

/**
 * Общая обводка ячейки: тонкая рамка по всем сторонам.
 *
 * Присваивается ячейке целиком: `cell.border = EXCEL_BORDER`.
 * Если типовник вашей версии exceljs требует у рамки обязательный `color`,
 * используйте styleExcelBody / styleExcelCell — они делают то же самое.
 */
export const EXCEL_BORDER: ExcelBorders = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  bottom: { style: 'thin' },
  right: { style: 'thin' },
};

/** Стиль ячейки-заголовка: серый фон, жирный шрифт, перенос по словам. */
export function styleExcelHeader(cell: ExcelCellLike): void {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };
  cell.border = EXCEL_BORDER;
  cell.font = { bold: true };
  cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
}

/** Стиль «обычной» ячейки тела: тонкая рамка, влево / по центру по вертикали. */
export function styleExcelBody(cell: ExcelCellLike): void {
  cell.border = EXCEL_BORDER;
  cell.alignment = { vertical: 'middle', horizontal: 'left' };
}

export interface ExcelCellStyleOptions {
  /** Жирный шрифт. */
  bold?: boolean;
  /** Цвет текста в формате ARGB ('FF22C55E'). */
  color?: string;
  /** Горизонтальное выравнивание. @default 'left' */
  align?: 'left' | 'center' | 'right';
  /** Перенос по словам. */
  wrap?: boolean;
  /** Цвет заливки в формате ARGB ('FFE0E0E0'). */
  fill?: string;
}

/**
 * Рамка + выравнивание + шрифт одним вызовом.
 * Заменяет ручные присваивания cell.border / cell.font / cell.alignment
 * (например, раскраска статусов сканирования в экспорте «Компонентов»).
 */
export function styleExcelCell(cell: ExcelCellLike, opts: ExcelCellStyleOptions = {}): void {
  cell.border = EXCEL_BORDER;
  cell.alignment = {
    vertical: 'middle',
    horizontal: opts.align ?? 'left',
    ...(opts.wrap ? { wrapText: true } : null),
  };
  cell.font = {
    ...(opts.bold ? { bold: true } : null),
    ...(opts.color ? { color: { argb: opts.color } } : null),
  };
  if (opts.fill) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opts.fill } };
  }
}

/* ───────────────────────── Текст ячейки ───────────────────────── */

/** Колонка таблицы в терминах, нужных экспорту (совместима с Column из Table). */
export interface ExcelCellColumn<T> {
  key: string;
  render?: (value: any, row: T) => ReactNode;
}

/**
 * Текст ячейки для Excel. Правила:
 *  1. Если для колонки есть override — берём его.
 *  2. Если render вернул строку — берём её.
 *  3. Иначе — сырое значение из row (или '' для null/undefined).
 *
 * Нужен, потому что render некоторых колонок возвращает React-элемент
 * (Badge, иконки), который в Excel не сериализуется.
 */
export function cellText<T extends Record<string, any>>(
  col: ExcelCellColumn<T>,
  row: T,
  overrides?: Record<string, (row: T) => string>,
): string {
  const override = overrides?.[col.key];
  if (override) return override(row);
  const v = row[col.key];
  if (col.render) {
    const rendered = col.render(v, row);
    if (typeof rendered === 'string') return rendered;
  }
  return v == null ? '' : String(v);
}

/* ───────────────────────── Имена файлов ───────────────────────── */

/** Запрещённые в именах файлов символы (Windows) + управляющие. */
const FORBIDDEN_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/g;

/**
 * Безопасное имя файла: запрещённые символы → '-', без хвостовых точек/пробелов,
 * не длиннее 180 символов. Пустое значение → 'export'.
 */
export function sanitizeFileName(name: string): string {
  const cleaned = String(name ?? '')
    .replace(FORBIDDEN_FILENAME, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  const base = cleaned || 'export';
  return base.length > 180 ? base.slice(0, 180).trim() : base;
}

/**
 * Метка времени для имени файла: «2026-12-03_14-05-09» (локальное время).
 * Замена `new Date().toLocaleString()`, которая давала ':' и '/' и ломала
 * сохранение файла на Windows.
 *
 * @example await downloadXlsx(wb, `points_${fileTimestamp()}.xlsx`);
 */
export function fileTimestamp(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${isoLocal(d)}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

/* ───────────────────────── Скачивание ───────────────────────── */

/**
 * Скачивает уже собранную книгу как .xlsx.
 * Имя файла санитизируется, расширение .xlsx добавляется при отсутствии.
 */
export async function downloadXlsx(wb: ExcelWorkbookLike, filename: string): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const safe = sanitizeFileName(filename);
  downloadBlob(blob, /\.xlsx$/i.test(safe) ? safe : `${safe}.xlsx`);
}
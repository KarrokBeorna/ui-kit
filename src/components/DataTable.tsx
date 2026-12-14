// DataTable.tsx - UI Kit
// Блок «таблица + пагинация + оверлей загрузки».
//
// ИЗМЕНЕНИЯ (Excel-выделение):
//  • Владеет состоянием выделения (useTableSelection) и знает ПОЛНЫЙ
//    отсортированный набор — выделенный столбец считается на всех страницах.
//  • Получает от Table видимые колонки (onDisplayColumnsChange) и считает
//    SelectionStats: ячейки + непустые значения → в десктопную Pagination.
//  • Копирование (кнопка в Pagination и Ctrl+C) — TSV по полному набору.
//  • Проп selectable (по умолчанию true); на мобильном выделение отключено.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Theme } from '../themes/theme';
import Table, { useSort, type Column, type SortState, type StripeMode, type MobileCardField } from './Table';
import LoadingOverlay from './LoadingOverlay';
import { Pagination, type PaginationProps, type PaginationSelectionInfo } from './Pagination';
import { useResponsive } from '../context/AppContext';
import {
  useTableSelection, computeSelectionStats, selectionToTsv, copyTextToClipboard,
} from '../tableSelection';

/** Нарезка массива на страницы с автосбросом при смене resetKey и сжатии данных. */
export function usePagedData<T>(data: T[], perPage: number, resetKey?: unknown) {
  const [page, setPage] = useState(1);
  const total = data.length;
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, perPage)));
  const key = resetKey === undefined ? '' : JSON.stringify(resetKey);
  const prevKey = useRef(key);
  useEffect(() => {
    if (prevKey.current !== key) { prevKey.current = key; setPage(1); }
  }, [key]);
  useEffect(() => { setPage((p) => Math.min(p, totalPages)); }, [totalPages]);
  const pageData = useMemo(
    () => data.slice((page - 1) * perPage, page * perPage), [data, page, perPage]);
  return { page, setPage, pageData, total, totalPages };
}

export interface DataTableProps<T extends Record<string, any>> {
  theme: Theme;
  columns: Column<T>[];
  data: T[];
  rowKey?: string;
  loading?: boolean;
  perPage: number;
  onPerPageChange?: (perPage: number) => void;
  persistKey?: string;
  pinnedColumns?: string[];
  stickyRight?: string[];
  initialSort?: SortState;
  sortState?: SortState;
  onSortChange?: (s: SortState) => void;
  resetKey?: unknown;
  columnMaxWidth?: number;
  mobileTitleRender?: (row: T) => React.ReactNode;
  mobileTitleMaxLines?: number;
  mobileTitleMaxChars?: number;
  mobileLabelMaxWidth?: number;
  mobileLabelMaxLines?: number;
  mobileFields?: MobileCardField<T>[];
  mobileActions?: (row: T) => React.ReactNode;
  renderMobile?: (data: T[]) => React.ReactNode;
  onRowClick?: (row: T) => void;
  rowStyle?: (row: T) => React.CSSProperties;
  rowClassName?: (row: T) => string;
  selectedRowKey?: string | number;
  refetch?: () => void | Promise<void>;
  autoRefreshInterval?: number;
  autoRefreshPaused?: boolean;
  pagination?: Partial<PaginationProps>;
  stripe?: boolean | StripeMode;
  responsive?: boolean;
  columnOrder?: string[];
  visibleColumns?: string[];
  onColumnOrderChange?: (order: string[]) => void;
  onVisibleColumnsChange?: (visible: string[]) => void;
  onApplySettings?: (visible: string[], order: string[], stripe?: StripeMode) => void;
  /** Excel-выделение ячеек/столбцов и счётчик значений в Pagination (Desktop). @default true */
  selectable?: boolean;
}

/** Таблица со сортировкой, пагинацией, выделением и оверлеем загрузки. */
export default function DataTable<T extends Record<string, any>>({
  theme: t, columns, data, rowKey = 'id', loading = false, perPage, onPerPageChange,
  persistKey, pinnedColumns, stickyRight, initialSort, sortState: extSort, onSortChange,
  resetKey, columnMaxWidth = 300,
  mobileTitleRender, mobileTitleMaxLines, mobileTitleMaxChars,
  mobileLabelMaxWidth, mobileLabelMaxLines = 9,
  mobileFields, mobileActions, renderMobile,
  onRowClick, rowStyle, rowClassName, selectedRowKey,
  refetch, autoRefreshInterval, autoRefreshPaused, pagination, stripe,
  responsive, columnOrder, visibleColumns,
  onColumnOrderChange, onVisibleColumnsChange, onApplySettings,
  selectable = true,
}: DataTableProps<T>) {
  const { isMobile } = useResponsive();
  const inner = useSort(data, initialSort ?? []);
  const sortState = extSort ?? inner.sortState;
  const sorted = extSort ? data : inner.sortedData;
  const { page, setPage, pageData, total } = usePagedData(sorted, perPage, resetKey);
  const changeSort = (s: SortState) => { setPage(1); (onSortChange ?? inner.setSortState)(s); };

  /* ── Excel-выделение: состояние здесь, взаимодействия в Table ── */
  const selection = useTableSelection();
  const [displayColumns, setDisplayColumns] = useState<Column<T>[]>([]);
  const handleDisplayColumns = useCallback((cols: Column<T>[]) => { setDisplayColumns(cols); }, []);

  const selectionStats = useMemo(
    () => (selectable && !isMobile
      ? computeSelectionStats(sorted, displayColumns, selection, rowKey)
      : { cells: 0, values: 0 }),
    [selectable, isMobile, sorted, displayColumns, selection, rowKey],
  );

  const handleCopySelection = useCallback(async (): Promise<boolean> => {
    const tsv = selectionToTsv(sorted, displayColumns, selection, rowKey);
    if (!tsv) return false;
    return copyTextToClipboard(tsv);
  }, [sorted, displayColumns, selection, rowKey]);

  const handleCopySelectionVoid = useCallback(() => { void handleCopySelection(); }, [handleCopySelection]);

  const selectionInfo: PaginationSelectionInfo | undefined =
    selectable && !isMobile && selectionStats.cells > 0
      ? {
        cells: selectionStats.cells,
        values: selectionStats.values,
        onCopy: handleCopySelection,
        onClear: selection.clear,
      }
      : undefined;

  // Первый запрос: данных нет, идёт загрузка → только оверлей, без таблицы.
  const isFirstLoad = loading && sorted.length === 0;

  return (
    <div style={{
      flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, boxSizing: 'border-box',
    }}>
      <div style={{
        flex: 1, minHeight: 0, position: 'relative', boxSizing: 'border-box',
        overflow: isMobile ? 'auto' : 'hidden', overscrollBehavior: 'contain',
      }}>
        {(!isFirstLoad || !loading) && (
          <Table
            theme={t} columns={columns} data={pageData} rowKey={rowKey}
            fixedHeader height="100%" columnMaxWidth={columnMaxWidth}
            persistKey={persistKey} pinnedColumns={pinnedColumns} stickyRight={stickyRight}
            sortState={sortState} onSortChange={changeSort} sortable={false}
            loading={false} stripe={stripe}
            /* Excel-выделение */
            selectable={selectable}
            selection={selectable ? selection : undefined}
            onDisplayColumnsChange={handleDisplayColumns}
            onCopySelection={selectable ? handleCopySelectionVoid : undefined}
            /* controlled-настройки колонок (проброс как есть) */
            columnOrder={columnOrder}
            visibleColumns={visibleColumns}
            onColumnOrderChange={onColumnOrderChange}
            onVisibleColumnsChange={onVisibleColumnsChange}
            onApplySettings={onApplySettings}
            /* мобильный режим */
            responsive={responsive}
            mobileTitleRender={mobileTitleRender}
            mobileTitleMaxLines={mobileTitleMaxLines}
            mobileTitleMaxChars={mobileTitleMaxChars}
            mobileLabelMaxWidth={mobileLabelMaxWidth}
            mobileLabelMaxLines={mobileLabelMaxLines}
            mobileFields={mobileFields}
            mobileActions={mobileActions}
            renderMobile={renderMobile}
            /* строки / выделение */
            onRowClick={onRowClick}
            rowStyle={rowStyle}
            rowClassName={rowClassName}
            selectedRowKey={selectedRowKey}
            /* автообновление */
            refetch={refetch}
            autoRefreshInterval={autoRefreshInterval}
            autoRefreshPaused={autoRefreshPaused}
          />
        )}
        <LoadingOverlay visible={loading} theme={t} />
      </div>
      <Pagination
        t={t} total={total} page={page} defaultPerPage={perPage}
        onPageChange={(p, pp) => { setPage(p); if (pp !== perPage) onPerPageChange?.(pp); }}
        selectionInfo={selectionInfo}
        {...pagination}
      />
    </div>
  );
}
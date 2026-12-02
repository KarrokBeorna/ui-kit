// DataTable.tsx — блок «таблица + пагинация + оверлей загрузки».
// ИЗМЕНЕНИЕ: проброс пропса stripe (зебра) в Table.
// ИЗМЕНЕНИЕ: проброс всех прикладных пропсов Table — rowClassName,
//   controlled-порядок/видимость колонок, onApplySettings, responsive,
//   лимиты мобильного заголовка, mobileLabelMaxLines, renderMobile.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Theme } from '../themes/theme';
import Table, { useSort, type Column, type SortState, type StripeMode, type MobileCardField } from './Table';
import LoadingOverlay from './LoadingOverlay';
import { Pagination, type PaginationProps } from './Pagination';
import { useResponsive } from '../context/AppContext';

/** Нарезка массива на страницы с автосбросом при смене resetKey и сжатии данных. */
export function usePagedData<T>(data: T[], perPage: number, resetKey?: unknown) {
  const [page, setPage] = useState(1);
  const total = data.length;
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, perPage)));
  const key = resetKey === undefined ? '' : JSON.stringify(resetKey);
  const prevKey = useRef(key);
  useEffect(() => { if (prevKey.current !== key) { prevKey.current = key; setPage(1); } }, [key]);
  useEffect(() => { setPage((p) => Math.min(p, totalPages)); }, [totalPages]);
  const pageData = useMemo(() => data.slice((page - 1) * perPage, page * perPage), [data, page, perPage]);
  return { page, setPage, pageData, total, totalPages };
}

export interface DataTableProps<T extends Record<string, any>> {
  /** Тема оформления. */
  theme: Theme;
  /** Колонки (можно собрать через ActionsColumn). */
  columns: Column<T>[];
  /** Данные (уже отфильтрованные). */
  data: T[];
  /** Ключ строки. @default 'id' */
  rowKey?: string;
  /** Состояние загрузки. */
  loading?: boolean;
  /** Строк на странице. */
  perPage: number;
  /** Колбэк смены размера страницы. */
  onPerPageChange?: (perPage: number) => void;
  /** Ключ персиста колонок таблицы. */
  persistKey?: string;
  /** Всегда видимые колонки в конце (обычно ['actions']). */
  pinnedColumns?: string[];
  /** Прижатые вправо sticky-колонки. */
  stickyRight?: string[];
  /** Начальная сортировка (uncontrolled). */
  initialSort?: SortState;
  /** Controlled-сортировка. */
  sortState?: SortState;
  /** Колбэк сортировки. */
  onSortChange?: (s: SortState) => void;
  /** Смена значения сбрасывает страницу на 1 (например объект фильтров). */
  resetKey?: unknown;
  /** Максимальная ширина ячейки, px. @default 300 */
  columnMaxWidth?: number;
  /** Заголовок мобильной карточки. */
  mobileTitleRender?: (row: T) => React.ReactNode;
  /** Максимум строк заголовка мобильной карточки. @default 2 */
  mobileTitleMaxLines?: number;
  /** Максимум символов заголовка мобильной карточки. */
  mobileTitleMaxChars?: number;
  /** Ширина колонки меток в мобильной карточке. */
  mobileLabelMaxWidth?: number;
  /** Максимум строк метки/значения в мобильной карточке. @default 3 */
  mobileLabelMaxLines?: number;
  /** Явные поля мобильной карточки. */
  mobileFields?: MobileCardField<T>[];
  /** Действия в мобильной карточке. */
  mobileActions?: (row: T) => React.ReactNode;
  /** Полностью кастомный мобильный рендер (настройка полей карточки не применяется). */
  renderMobile?: (data: T[]) => React.ReactNode;
  /** Клик по строке. */
  onRowClick?: (row: T) => void;
  /** Стиль строки. */
  rowStyle?: (row: T) => React.CSSProperties;
  /** CSS-класс строки. */
  rowClassName?: (row: T) => string;
  /** Ключ выделенной строки. */
  selectedRowKey?: string | number;
  /** Автообновление. */
  refetch?: () => void | Promise<void>;
  /** Интервал автообновления, мс. */
  autoRefreshInterval?: number;
  /** Пауза автообновления. */
  autoRefreshPaused?: boolean;
  /** Проброс пропсов в Pagination. */
  pagination?: Partial<PaginationProps>;
  /** Чередование строк (зебра). Без пропа — настройка пользователя / 'even'. @default true */
  stripe?: boolean | StripeMode;
  /** Карточки на узком экране. @default true */
  responsive?: boolean;
  /** Controlled-порядок колонок. */
  columnOrder?: string[];
  /** Controlled-видимость колонок. */
  visibleColumns?: string[];
  onColumnOrderChange?: (order: string[]) => void;
  onVisibleColumnsChange?: (visible: string[]) => void;
  /** Применить настройки (колонки + зебра) из модалки шестерёнки. */
  onApplySettings?: (visible: string[], order: string[], stripe?: StripeMode) => void;
}

/** Таблица со сортировкой, пагинацией и оверлеем загрузки в едином flex-блоке. */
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
}: DataTableProps<T>) {
  const { isMobile } = useResponsive();
  const inner = useSort(data, initialSort ?? []);
  const sortState = extSort ?? inner.sortState;
  const sorted = extSort ? data : inner.sortedData;
  const { page, setPage, pageData, total } = usePagedData(sorted, perPage, resetKey);
  const changeSort = (s: SortState) => { setPage(1); (onSortChange ?? inner.setSortState)(s); };
  // Первый запрос: данных нет, идёт загрузка → показываем только оверлей, без таблицы.
  const isFirstLoad = loading && sorted.length === 0;
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, boxSizing: 'border-box' }}>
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
        {...pagination}
      />
    </div>
  );
}
// Modal.tsx - UI Kit
// Modal.tsx — модальное окно с сеткой полей, focus-trap и fullscreen на мобильном.
//
// ИЗМЕНЕНИЯ:
//  • Коллизии сетки больше не «съедают» поля: занятая/невозможная позиция
//    переносится в ближайшее свободное место, а если места нет — сетка
//    дорастает строками снизу. Поле не может исчезнуть молча.
//  • Порядок оверлеев берётся из общего стека (useOverlayLayer): z-index
//    растёт с порядком открытия, isTopmost() не зависит от места в DOM.
//    Confirm, открытый поверх другой модалки, всегда выше и перехватывает Esc.
//  • Fullscreen раскладывает поля в порядке (row, col), а не в порядке массива.
//
// Ранее:
//  • useScrollGuard — тач-скролл по телу модалки не фокусирует поля.
//  • useHistoryBackClose — аппаратная кнопка «Назад» закрывает модалку.
//  • Поля поддерживают ACL; bodyOverflow='hidden' работает и во fullscreen.
import React, { useEffect, useRef, useId } from 'react';
import type { Theme } from '../themes/theme';
import { IcoX } from './icons';
import { useResponsive } from '../context/AppContext';
import { useBodyScrollLock, useScrollGuard, useHistoryBackClose, useOverlayLayer } from '../hooks';
import { useAcl, registerResource, Acl as AclField } from '../acl';

export interface ModalField {
  /** Строка сетки (0-based). */
  row: number;
  /** Колонка сетки (0-based). */
  col: number;
  /** Объединение строк. */
  rowspan?: number;
  /** Объединение колонок. */
  colspan?: number;
  /** Пометить обязательным (звёздочка). */
  required?: boolean;
  /** Содержимое ячейки. */
  content: React.ReactNode;
  /** Идентификатор ресурса ('user.password'). Нет права — поле скрыто. */
  acl?: string;
  /** Право редактирования. Нет права — поле видно, но заблокировано. */
  aclEdit?: string;
  /** Подпись поля для редактора ролей. */
  label?: string;
}

export interface ModalProps {
  /** Тема оформления. */
  theme: Theme;
  /** Открыта ли модалка. */
  isOpen: boolean;
  /** Закрытие (крестик / Escape / Отмена). */
  onClose: () => void;
  /** Подтверждение (кнопка Ok / Enter). */
  onOk: () => void;
  /** Заголовок. @default 'Модальное окно' */
  title?: string;
  /** Колонок сетки полей. */
  columns: number;
  /** Строк сетки полей (минимум; при коллизиях сетка дорастает). */
  rows: number;
  /** Поля. */
  fields: ModalField[];
  /** Текст кнопки подтверждения. @default 'Ок' */
  okText?: string;
  /** Текст кнопки отмены. @default 'Отмена' */
  cancelText?: string;
  /** Ширина (px или CSS). @default 640 */
  width?: number | string;
  /** Высота карточки (px или CSS). На мобильном игнорируется — там fullscreen. */
  height?: number | string;
  /** Явные размеры строк сетки: ['auto', 'minmax(0,1fr)']. Число → px. */
  rowSizes?: (string | number)[];
  /**
   * Скролл тела. 'hidden' — скроллится только содержимое ячейки.
   * Во fullscreen работает для одноячеечных модалок. @default 'auto'
   */
  bodyOverflow?: 'auto' | 'hidden';
  /** Доступность кнопки Ok. @default true */
  canSubmit?: boolean;
  /** Выравнивание по вертикали для каждой строки. */
  rowAlign?: React.CSSProperties['alignItems'][];
  /** Fullscreen (по умолчанию — на мобильном). */
  fullscreen?: boolean;
  /** Показывать «Отмена». @default true */
  showCancel?: boolean;
  /** Показывать кнопку подтверждения. @default true */
  showOk?: boolean;
}

const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

interface PlacedField {
  field: ModalField;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

/**
 * Раскладка полей по сетке с сохранением ВСЕХ полей.
 * Заявленная позиция приоритетна; при коллизии — ближайшее свободное место
 * (построчно сверху вниз); если свободного нет — строки добавляются снизу.
 */
function layoutFields(fields: ModalField[], columns: number, rows: number): { placed: PlacedField[]; rowCount: number } {
  const cols = Math.max(1, columns);
  let rowCount = Math.max(1, rows);
  const occupied: boolean[][] = Array.from({ length: rowCount }, () => Array<boolean>(cols).fill(false));
  const placed: PlacedField[] = [];

  const ensureRows = (need: number) => {
    while (rowCount < need) { occupied.push(Array<boolean>(cols).fill(false)); rowCount += 1; }
  };
  // Несуществующие строки считаются свободными — так работает и «доростание».
  const isFree = (r: number, c: number, rs: number, cs: number): boolean => {
    if (r < 0 || c < 0 || c + cs > cols) return false;
    for (let dr = 0; dr < rs; dr++) {
      const line = occupied[r + dr];
      if (!line) continue;
      for (let dc = 0; dc < cs; dc++) if (line[c + dc]) return false;
    }
    return true;
  };

  for (const field of fields) {
    const colSpan = Math.max(1, Math.min(field.colspan ?? 1, cols));
    const rowSpan = Math.max(1, field.rowspan ?? 1);
    const wantRow = Math.max(0, field.row ?? 0);
    const wantCol = Math.max(0, Math.min(field.col ?? 0, cols - colSpan));

    let target: { r: number; c: number } | null = null;
    if (isFree(wantRow, wantCol, rowSpan, colSpan)) {
      target = { r: wantRow, c: wantCol };
    } else {
      for (let r = 0; r <= rowCount && !target; r++) {
        for (let c = 0; c + colSpan <= cols; c++) {
          if (isFree(r, c, rowSpan, colSpan)) { target = { r, c }; break; }
        }
      }
    }
    if (!target) target = { r: rowCount, c: 0 };

    ensureRows(target.r + rowSpan);
    for (let dr = 0; dr < rowSpan; dr++) {
      for (let dc = 0; dc < colSpan; dc++) occupied[target.r + dr][target.c + dc] = true;
    }
    placed.push({ field, row: target.r, col: target.c, rowSpan, colSpan });
  }

  return { placed, rowCount };
}

/** Модальное окно. Enter подтверждает (кроме textarea/кнопок/дропдаунов), Escape закрывает. */
export default function Modal({
  theme: t, isOpen, onClose, onOk, title = 'Модальное окно',
  columns, rows, fields, okText = 'Ок', cancelText = 'Отмена', width = 640, height,
  rowSizes, bodyOverflow = 'auto',
  canSubmit = true, rowAlign, fullscreen: fullscreenProp, showCancel = true, showOk = true,
}: ModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const { isMobile } = useResponsive();
  const { can } = useAcl();
  const fullscreen = fullscreenProp ?? isMobile;
  const onCloseRef = useRef(onClose); onCloseRef.current = onClose;

  /* ── Общий стек оверлеев: z-index и «кто верхний» ── */
  const { zIndex, isTopmost } = useOverlayLayer(isOpen);

  /* ── ScrollGuard: тач-скролл тела модалки не фокусирует поля ── */
  const { onPointerDown: guardDown, onPointerMove: guardMove, onPointerUp: guardUp } = useScrollGuard(12);

  useBodyScrollLock(isOpen);

  /* ── Кнопка «Назад» закрывает модалку ── */
  useHistoryBackClose(isOpen, onClose);

  // Ресурсы полей объявляются даже у закрытой модалки — редактор ролей видит их сразу.
  useEffect(() => {
    for (const field of fields) {
      if (field.acl) registerResource({ id: field.acl, kind: 'field', label: field.label || field.acl });
      if (field.aclEdit && field.aclEdit !== field.acl) {
        registerResource({ id: field.aclEdit, kind: 'field', label: field.label || field.aclEdit });
      }
    }
  }, [fields]);

  // Focus-trap + возврат фокуса при закрытии.
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = modalRef.current;
    const list = () => el ? Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null) : [];
    const raf = requestAnimationFrame(() => { if (isTopmost()) list()[0]?.focus(); });

    const onKey = (e: KeyboardEvent) => {
      if (!isTopmost()) return;
      if (e.key === 'Escape') { e.stopPropagation(); onCloseRef.current(); return; }
      if (e.key !== 'Tab') return;
      const f = list();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [isOpen, isTopmost]);

  // Enter → onOk.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !canSubmit || !showOk || !isTopmost()) return;
      const target = e.target as HTMLElement;
      if (!modalRef.current?.contains(target)) return;
      const tag = target.tagName;
      if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT' || target.isContentEditable) return;
      if (target.closest('[role="listbox"],[role="combobox"],[role="menu"]')) return;
      e.preventDefault();
      onOk();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onOk, canSubmit, showOk, isTopmost]);

  if (!isOpen) return null;

  // Видимость по ACL и блокировка редактирования.
  const visibleFields = fields.filter((field) => can(field.acl));
  const contentOf = (field: ModalField) => field.aclEdit
    ? <AclField id={field.acl ?? ''} edit={field.aclEdit} label={field.label}>{field.content}</AclField>
    : field.content;

  const { placed, rowCount } = layoutFields(visibleFields, columns, rows);
  // Fullscreen — одна колонка в порядке чтения (row, col), а не в порядке массива.
  const ordered = fullscreen
    ? [...placed].sort((a, b) => a.row - b.row || a.col - b.col)
    : placed;

  const effectiveColumns = fullscreen ? 1 : Math.max(1, columns);
  const renderRowCount = fullscreen ? ordered.length : rowCount;
  const showFooter = showOk || showCancel;
  const singleRow = renderRowCount === 1;
  const fill = bodyOverflow === 'hidden' && (!fullscreen || singleRow);

  const templateRows = rowSizes && !fullscreen && rowSizes.length === renderRowCount
    ? rowSizes.map((s) => (typeof s === 'number' ? `${s}px` : s)).join(' ')
    : fill && singleRow
      ? 'minmax(0, 1fr)'
      : `repeat(${Math.max(1, renderRowCount)}, auto)`;

  return (
    <div
      ref={modalRef} data-modal="true" role="dialog" aria-modal="true" aria-labelledby={titleId}
      style={{
        position: 'fixed', inset: 0, zIndex,
        backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: fullscreen ? 'stretch' : 'center', justifyContent: 'center',
        animation: 'modalFadeIn 0.2s ease',
      }}
    >
      <div style={{
        background: t.bgSurface, borderRadius: fullscreen ? 0 : 16,
        width: fullscreen ? '100vw' : width, maxWidth: fullscreen ? '100vw' : 'calc(100vw - 40px)',
        maxHeight: fullscreen ? '100dvh' : 'calc(100vh - 40px)', height: fullscreen ? '100dvh' : height,
        display: 'flex', flexDirection: 'column', boxShadow: t.shadowLg,
        animation: fullscreen ? 'modalFadeIn 0.2s ease' : 'modalScaleIn 0.25s cubic-bezier(0.4,0,0.2,1)',
        border: fullscreen ? 'none' : `1px solid ${t.border}`, overflow: 'hidden',
        paddingTop: fullscreen ? 'env(safe-area-inset-top, 0px)' : 0,
        paddingBottom: fullscreen ? 'env(safe-area-inset-bottom, 0px)' : 0,
      }}>
        <div style={{
          padding: '16px 20px', borderBottom: `1px solid ${t.border}`,
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0,
        }}>
          <span id={titleId} style={{ fontSize: 18, fontWeight: 600, color: t.text }}>{title}</span>
          <button type="button" aria-label="Закрыть" onClick={onClose}
            style={{
              background: 'transparent', border: 'none', cursor: 'pointer', color: t.iconColor,
              padding: 4, borderRadius: 6, transition: 'background 0.15s, color 0.15s',
              display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 40, minHeight: 40,
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = t.navHoverBg; e.currentTarget.style.color = t.text; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = t.iconColor; }}
          >
            <IcoX s={18} />
          </button>
        </div>

        <div
          style={{
            padding: 20, overflowY: fill ? 'hidden' : 'auto', overscrollBehavior: 'contain',
            flex: 1, minHeight: 0,
            touchAction: 'pan-y',
            ...(fill ? { display: 'flex', flexDirection: 'column' } : null),
          }}
          onPointerDown={guardDown}
          onPointerMove={guardMove}
          onPointerUp={guardUp}
        >
          <div style={{
            display: 'grid', gridTemplateColumns: `repeat(${effectiveColumns}, 1fr)`,
            gridTemplateRows: templateRows, gap: 12,
            ...(fill ? { flex: 1, minHeight: 0 } : null),
          }}>
            {ordered.map((p, i) => {
              const rowIdx = fullscreen ? i : p.row;
              const colIdx = fullscreen ? 0 : p.col;
              const rs = fullscreen ? 1 : p.rowSpan;
              const cs = fullscreen ? 1 : p.colSpan;
              return (
                <div key={`${p.field.row}:${p.field.col}:${i}`} style={{
                  gridRow: `${rowIdx + 1} / span ${rs}`, gridColumn: `${colIdx + 1} / span ${cs}`,
                  display: 'flex', flexDirection: 'column', minHeight: 0,
                  alignSelf: fullscreen ? 'stretch' : rowAlign?.[rowIdx] ?? 'end',
                }}>
                  {p.field.required && <span style={{ color: t.danger, fontSize: 12, fontWeight: 600, marginRight: 4 }}>*</span>}
                  {contentOf(p.field)}
                </div>
              );
            })}
          </div>
        </div>

        {showFooter && (
          <div style={{
            padding: '12px 20px', borderTop: `1px solid ${t.border}`,
            display: 'flex', justifyContent: 'flex-end', gap: 10, flexShrink: 0,
            flexWrap: fullscreen ? 'wrap' : 'nowrap',
          }}>
            {showCancel && (
              <button type="button" onClick={onClose}
                style={{
                  padding: '8px 20px', minHeight: fullscreen ? 48 : undefined, flex: fullscreen ? '1 1 auto' : undefined,
                  borderRadius: 8, border: `1px solid ${t.border}`, background: 'transparent',
                  color: t.textMuted, fontSize: 14, fontFamily: 'inherit', cursor: 'pointer',
                  transition: 'background 0.15s, color 0.15s',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = t.navHoverBg; e.currentTarget.style.color = t.text; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = t.textMuted; }}
              >
                {cancelText}
              </button>
            )}
            {showOk && (
              <button type="button" onClick={onOk} disabled={!canSubmit}
                style={{
                  padding: '8px 24px', minHeight: fullscreen ? 48 : undefined, flex: fullscreen ? '1 1 auto' : undefined,
                  borderRadius: 8, border: 'none',
                  background: canSubmit ? t.accent : t.bgSubmit,
                  color: canSubmit ? t.accentText : t.textMuted,
                  fontSize: 14, fontWeight: 500, fontFamily: 'inherit',
                  cursor: canSubmit ? 'pointer' : 'not-allowed', transition: 'opacity 0.15s',
                  boxShadow: canSubmit ? `0 0 0 2px ${t.accentGlow}` : 'none', opacity: canSubmit ? 1 : 0.6,
                }}
                onMouseEnter={(e) => { if (canSubmit) e.currentTarget.style.opacity = '0.85'; }}
                onMouseLeave={(e) => { if (canSubmit) e.currentTarget.style.opacity = '1'; }}
              >
                {okText}
              </button>
            )}
          </div>
        )}
      </div>

      <style>{`
        @keyframes modalFadeIn { from { opacity: 0 } to { opacity: 1 } }
        @keyframes modalScaleIn { from { transform: scale(0.94); opacity: 0 } to { transform: scale(1); opacity: 1 } }
        @media (prefers-reduced-motion: reduce) {
          [data-modal="true"], [data-modal="true"] > div { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
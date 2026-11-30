// FilterBar.tsx - UI Kit
// FilterBar.tsx — сворачиваемая панель фильтров (применение по мере изменения).
//
// ИЗМЕНЕНИЯ (закрепление на мобильном):
//  • Кнопка «Закрепить» теперь работает в ЛЮБОЙ раскладке страницы:
//    – панель внутри прокручиваемого контейнера (PageLayout scrollMode='content')
//      → закрепление = position: sticky (как раньше);
//    – панель стоит НАД самостоятельно скроллящимся контентом
//      (scrollMode='inner' — случай Maintenance Service: таблица/графики
//      скроллятся внутри себя) → незакреплённая панель автоматически
//      сворачивается до шапки, когда пользователь листает контент, и
//      раскрывается обратно у верхней границы. Закреплённая — не сворачивается.
//  • Новые пропсы: autoCollapseOnScroll, pinPersistKey, stickyTop.
//  • Состояние закрепления сохраняется в localStorage при pinPersistKey.
//  • Авто-сворачивание игнорирует скролл самой панели, модалок и дропдаунов.
//
// Ранее:
//  • useScrollGuard — тач-скролл тела фильтров не фокусирует поля.
//  • Футер изолирован от плавающих меток полей.
import {
  useState, useRef, useEffect, useId, type CSSProperties, type ReactNode,
} from 'react';
import type { Theme } from '../themes/theme';
import { IcoFilter, IcoX, IcoChevronDown, ExportIcon, IcoPin } from './icons';
import Button from './Button';
import { useResponsive } from '../context/AppContext';
import { useStyleTag, useScrollGuard, useIsoLayoutEffect } from '../hooks';

export interface FilterItem {
  /** Компонент фильтра. */
  component: ReactNode;
  /** Строка сетки (0-based). */
  row: number;
  /** Сколько колонок занимает. */
  cols?: number;
}

export interface FilterBarProps {
  /** Тема оформления. */
  theme: Theme;
  /** Фильтры. */
  filters: FilterItem[];
  /** Количество активных фильтров (бейдж). */
  activeCount?: number;
  /** Чипсы активных фильтров (в свёрнутом виде, десктоп). */
  chips?: string[];
  /** Сброс всех фильтров. */
  onReset?: () => void;
  /** Controlled-раскрытость. */
  open?: boolean;
  /** Колбэк раскрытия. */
  onOpenChange?: (open: boolean) => void;
  /** Экспорт (кнопка в футере). */
  onExport?: () => void;
  /** Подпись экспорта. @default 'Экспорт в Excel' */
  exportLabel?: string;
  /** Колонок сетки (десктоп). @default 1 */
  gridCols?: number;
  /** Максимальная высота тела на мобильном. */
  mobileMaxHeight?: string;
  /** Скролл тела (десктоп). @default true */
  scrollable?: boolean;
  /** Затемнение фона на мобильном при раскрытии. */
  mobileBackdrop?: boolean;
  /**
   * Разрешить закрепление панели фильтров на мобильном.
   * Закреплённая панель не сворачивается при прокрутке контента и,
   * если находится внутри скроллящегося контейнера, липнет к его верху.
   * @default true
   */
  pinnable?: boolean;
  /**
   * Незакреплённая панель сворачивается до шапки при прокрутке контента.
   * Работает только на мобильном, только при pinnable и только когда панель
   * НЕ находится внутри скроллящегося контейнера (там она и так уезжает вверх).
   * @default true
   */
  autoCollapseOnScroll?: boolean;
  /** Ключ localStorage для запоминания состояния закрепления. */
  pinPersistKey?: string;
  /** Отступ сверху для липкой закреплённой панели, px. @default 0 */
  stickyTop?: number;
}

/* ───────────────────────── Персист закрепления ───────────────────────── */
const PIN_PREFIX = 'filter-bar-pinned:';

function readPinned(key?: string): boolean {
  if (!key || typeof window === 'undefined') return false;
  try { return window.localStorage.getItem(PIN_PREFIX + key) === '1'; } catch { return false; }
}

function writePinned(key: string | undefined, value: boolean): void {
  if (!key || typeof window === 'undefined') return;
  try { window.localStorage.setItem(PIN_PREFIX + key, value ? '1' : '0'); } catch { /* ignore */ }
}

/* ───────────────────────── Определение раскладки ───────────────────────── */
const SCROLLABLE_OVERFLOW = /^(auto|scroll|overlay)$/;

/**
 * Есть ли у панели прокручиваемый предок (или прокручивается сама страница).
 * Если да — закрепление реализуется через position: sticky.
 * Если нет — панель стоит над отдельно скроллящимся контентом, и закрепление
 * реализуется запретом авто-сворачивания.
 */
function hasScrollableAncestor(el: HTMLElement | null): boolean {
  if (!el || typeof window === 'undefined') return false;
  let p = el.parentElement;
  while (p) {
    const oy = window.getComputedStyle(p).overflowY;
    if (SCROLLABLE_OVERFLOW.test(oy)) return true;
    p = p.parentElement;
  }
  const doc = document.scrollingElement;
  return !!doc && doc.scrollHeight > doc.clientHeight + 1;
}

/** Порог прокрутки контента, после которого панель сворачивается. */
const COLLAPSE_AFTER = 48;
/** Порог возврата к верху, при котором панель раскрывается обратно. */
const EXPAND_BEFORE = 8;

const CSS = `
.kbs-filter-toggle { -webkit-tap-highlight-color: transparent; }
.kbs-filter-toggle:focus-visible { outline: 2px solid var(--kbs-fb-accent); outline-offset: -2px; }
@media (hover: hover) { .kbs-filter-toggle:hover { background: var(--kbs-fb-hover) !important; } }
.kbs-filter-pin { -webkit-tap-highlight-color: transparent; transition: color .15s, background .15s; }
.kbs-filter-pin:focus-visible { outline: 2px solid var(--kbs-fb-accent); outline-offset: 2px; }
@media (hover: hover) { .kbs-filter-pin:hover { background: var(--kbs-fb-hover) !important; } }
@media (prefers-reduced-motion: reduce) { .kbs-filter-pin, .kbs-filter-pin span { transition: none !important; } }
`;

/** Панель фильтров. Шапка кликабельна целиком (кроме «Сбросить» и «Закрепить»). Дебаунс — на стороне потребителя. */
export function FilterBar({
  theme: t, filters, activeCount = 0, chips = [], onReset,
  open: externalOpen, onOpenChange, onExport, exportLabel = 'Экспорт в Excel',
  gridCols = 1, mobileMaxHeight, scrollable = true, mobileBackdrop = false,
  pinnable = true, autoCollapseOnScroll = true, pinPersistKey, stickyTop = 0,
}: FilterBarProps) {
  useStyleTag('kbs-filter-bar-css', CSS);
  const { isMobile } = useResponsive();
  const effectiveCols = isMobile ? 1 : gridCols;

  const [internalOpen, setInternalOpen] = useState(true);
  const [pinned, setPinned] = useState<boolean>(() => readPinned(pinPersistKey));
  const rootRef = useRef<HTMLDivElement>(null);
  const [insideScroller, setInsideScroller] = useState(false);

  /* Раскладка: липкость возможна только внутри скроллящегося предка. */
  useIsoLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const check = () => setInsideScroller(hasScrollableAncestor(rootRef.current));
    check();
    const raf = requestAnimationFrame(check);
    window.addEventListener('resize', check);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', check); };
  }, [isMobile, filters.length]);

  useEffect(() => { writePinned(pinPersistKey, pinned); }, [pinPersistKey, pinned]);

  const canPin = pinnable && isMobile;
  const autoCollapse = canPin && !pinned && autoCollapseOnScroll && !insideScroller;

  /* ── Авто-сворачивание при прокрутке контента (незакреплённая панель) ── */
  const [autoHidden, setAutoHidden] = useState(false);
  useEffect(() => {
    if (!autoCollapse || typeof document === 'undefined') { setAutoHidden(false); return; }
    const root = rootRef.current;
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      let el: HTMLElement | null = null;
      if (target === document || target === document.documentElement || target === document.body) {
        el = (document.scrollingElement ?? document.documentElement) as HTMLElement;
      } else if (target instanceof HTMLElement) {
        el = target;
      }
      if (!el) return;
      // Скролл самой панели (тело фильтров) игнорируем.
      if (root && (root === el || root.contains(el))) return;
      // Скролл оверлеев (модалки, дропдауны, bottom-sheet) игнорируем.
      if (el.closest('[data-modal="true"],[data-dropdown="true"],[role="dialog"],[role="listbox"]')) return;
      // Горизонтальные ленты и нескроллящиеся блоки игнорируем.
      if (el.scrollHeight <= el.clientHeight + 4) return;
      const top = el.scrollTop;
      if (top > COLLAPSE_AFTER) setAutoHidden(true);
      else if (top < EXPAND_BEFORE) setAutoHidden(false);
    };
    // scroll не всплывает — слушаем в фазе перехвата.
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, [autoCollapse]);

  /* ── ScrollGuard: тач-скролл тела фильтров не фокусирует поля ── */
  const { onPointerDown: guardDown, onPointerMove: guardMove, onPointerUp: guardUp } = useScrollGuard(12);

  const rawOpen = externalOpen ?? internalOpen;
  const open = rawOpen && !(autoCollapse && autoHidden);

  const setOpen = (v: boolean) => {
    setAutoHidden(false);
    if (externalOpen === undefined) setInternalOpen(v);
    onOpenChange?.(v);
  };

  const bodyId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [bodyH, setBodyH] = useState(0);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => setBodyH(el.scrollHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [filters, effectiveCols]);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (open) el.removeAttribute('inert'); else el.setAttribute('inert', '');
  }, [open]);

  const rows: Record<number, Array<{ component: ReactNode; cols: number }>> = {};
  filters.forEach(({ component, row, cols = effectiveCols }) => {
    if (!rows[row]) rows[row] = [];
    rows[row].push({ component, cols });
  });
  const sortedRows = Object.keys(rows).sort((a, b) => Number(a) - Number(b));

  const isScrollable = isMobile ? true : scrollable;
  const maxBodyHeight: string | number = open
    ? isMobile
      ? `min(${bodyH || 600}px, ${mobileMaxHeight ?? 'calc(100dvh - 140px)'})`
      : `${bodyH || 600}px`
    : 0;

  const showChips = !open && !isMobile && chips.length > 0;
  const chipStyle: CSSProperties = {
    padding: '2px 9px', borderRadius: 20, fontSize: 11, fontFamily: 'system-ui', fontWeight: 500,
    color: t.accent, background: t.navHoverBg, border: `1px solid ${t.border}`,
    whiteSpace: 'nowrap', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis',
  };

  const hasFooter = !!onExport || !!onReset;
  const sticky = canPin && pinned;

  return (
    <>
      {isMobile && mobileBackdrop && open && (
        <div role="presentation" onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 9 }} />
      )}

      <div ref={rootRef} style={{
        position: sticky ? 'sticky' : 'relative',
        top: sticky ? stickyTop : undefined,
        background: t.bgSurface,
        border: `1px solid ${sticky ? t.accent : t.border}`,
        borderRadius: 14,
        ...(sticky ? { boxShadow: t.shadowLg } : undefined),
        marginBottom: 10,
        overflow: 'hidden',
        zIndex: sticky ? 50 : (isMobile && mobileBackdrop && open ? 10 : 'auto'),
        transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
        '--kbs-fb-accent': t.accent, '--kbs-fb-hover': t.navHoverBg,
      } as unknown as CSSProperties}>

        {/* Шапка */}
        <div style={{
          position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '12px 18px', gap: 12, userSelect: 'none',
        }}>
          {/* Кнопка-переключатель на всю шапку */}
          <button type="button" className="kbs-filter-toggle" onClick={() => setOpen(!open)}
            aria-expanded={open} aria-controls={bodyId}
            aria-label={open ? 'Свернуть фильтры' : 'Развернуть фильтры'}
            style={{
              position: 'absolute', inset: 0, padding: 0, margin: 0, border: 'none',
              background: 'transparent', cursor: 'pointer', zIndex: 0, touchAction: 'manipulation',
            }} />

          {/* Левая часть */}
          <div style={{ position: 'relative', zIndex: 1, pointerEvents: 'none', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <span style={{ color: t.accent, display: 'flex' }}><IcoFilter /></span>
            <span style={{ fontFamily: 'system-ui', fontWeight: 600, fontSize: 14, color: t.text, whiteSpace: 'nowrap' }}>Фильтры</span>
            {activeCount > 0 && (
              <span style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                minWidth: 20, height: 20, padding: '0 6px', borderRadius: 20,
                background: t.accent, color: t.accentText, fontSize: 11, fontWeight: 700,
                fontFamily: 'system-ui', boxShadow: `0 0 10px ${t.accentGlow}`,
              }}>{activeCount}</span>
            )}
          </div>

          {/* Правая часть */}
          <div style={{
            position: 'relative', zIndex: 1, pointerEvents: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, flex: '0 1 auto', minWidth: 0,
          }}>
            {showChips && (
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, minWidth: 0 }}>
                {chips.map((chip, i) => <span key={i} title={chip} style={chipStyle}>{chip}</span>)}
              </div>
            )}

            {activeCount > 0 && onReset && (
              <div style={{ pointerEvents: 'auto', flexShrink: 0, display: 'flex' }}>
                <Button icon={<IcoX s={10} />} variant="danger" outline size="sm" theme={t}
                  onClick={(e) => { e.stopPropagation(); onReset(); }}>
                  Сбросить
                </Button>
              </div>
            )}

            {/* Закрепление (только мобильный) */}
            {canPin && (
              <div style={{ pointerEvents: 'auto', flexShrink: 0, display: 'flex' }}>
                <button type="button" className="kbs-filter-pin"
                  onClick={(e) => { e.stopPropagation(); setPinned((p) => !p); }}
                  aria-label={pinned ? 'Открепить фильтры' : 'Закрепить фильтры'}
                  title={pinned
                    ? 'Панель закреплена — не сворачивается при прокрутке'
                    : 'Закрепить — панель не будет сворачиваться при прокрутке'}
                  aria-pressed={pinned}
                  style={{
                    background: pinned ? t.navHoverBg : 'transparent',
                    border: 'none', cursor: 'pointer',
                    color: pinned ? t.accent : t.iconColor,
                    padding: 4, borderRadius: 6,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    minWidth: 32, minHeight: 32, touchAction: 'manipulation',
                  }}>
                  <span style={{
                    display: 'flex',
                    transform: pinned ? 'none' : 'rotate(45deg)',
                    transition: 'transform .2s cubic-bezier(0.4,0,0.2,1)',
                  }}>
                    <IcoPin s={14} />
                  </span>
                </button>
              </div>
            )}

            <span aria-hidden style={{ color: t.textMuted, display: 'flex', flexShrink: 0 }}>
              <IcoChevronDown open={open} />
            </span>
          </div>
        </div>

        {/* Тело */}
        <div ref={bodyRef} id={bodyId} style={{
          maxHeight: maxBodyHeight, overflow: open ? (isScrollable ? 'auto' : 'hidden') : 'hidden',
          overscrollBehavior: 'contain', transition: 'max-height 0.32s cubic-bezier(0.4,0,0.2,1)',
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-y', borderRadius: 'inherit'
        }}
          onPointerDown={guardDown}
          onPointerMove={guardMove}
          onPointerUp={guardUp}
        >
          <div style={{ padding: '16px 18px 0', borderTop: `1px solid ${t.borderSubtle}`, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {sortedRows.map((rowKey) => (
              <div key={rowKey} style={{ display: 'grid', gridTemplateColumns: `repeat(${effectiveCols}, 1fr)`, gap: 14 }}>
                {rows[Number(rowKey)].map((item, idx) => (
                  <div key={idx} style={{
                    gridColumn: `span ${Math.min(item.cols, effectiveCols)}`,
                    minWidth: 0, position: 'relative', zIndex: 0,
                  }}>
                    {item.component}
                  </div>
                ))}
              </div>
            ))}

            {hasFooter && (
              <div style={{
                position: isScrollable ? 'sticky' : 'static', bottom: 0, zIndex: 3,
                display: 'flex', alignItems: 'center', gap: 8, paddingTop: 10, paddingBottom: 14,
                flexWrap: 'wrap', justifyContent: 'flex-end',
                background: t.bgSurface, borderTop: `1px solid ${t.borderSubtle}`,
                marginLeft: -18, marginRight: -18, paddingLeft: 18, paddingRight: 18,
                boxShadow: isScrollable ? '0 -6px 14px rgba(0,0,0,0.10)' : 'none',
              }}>
                {onExport && (
                  <Button icon={<ExportIcon s={12} />} variant="primary" outline size="md" onClick={onExport} theme={t}>
                    {exportLabel}
                  </Button>
                )}
                {onReset && (
                  <Button icon={<IcoX s={12} />} variant="danger" outline size="md" theme={t}
                    onClick={(e) => { e.stopPropagation(); onReset(); }}>
                    Сбросить
                  </Button>
                )}
              </div>
            )}
            {!hasFooter && <div style={{ height: 18 }} />}
          </div>
        </div>
      </div>
    </>
  );
}
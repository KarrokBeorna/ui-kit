// PhotoViewerModal.tsx - UI Kit
// PhotoViewerModal.tsx — просмотр фотографий записи.
//
// ИЗМЕНЕНИЯ:
//  • Панорамирование работает при ЛЮБОМ масштабе, как только изображение
//    не помещается в экран (раньше — только при zoom > 1, из-за чего
//    оригинал 4000px на телефоне нельзя было сдвинуть с места).
//  • Добавлено перетаскивание мышью; после драга клик не закрывает просмотр.
//  • Слой участвует в общем стеке оверлеев (useOverlayLayer): data-modal,
//    z-index по порядку открытия, Escape/стрелки только когда окно верхнее —
//    confirm-диалог поверх просмотра больше не закрывает сам просмотр.
//  • Индекс клампится при уменьшении списка (после удаления фото).
//
// Ранее:
//  • useHistoryBackClose — «Назад» сначала закрывает fullscreen, затем окно;
//  • двойной тап 1× ↔ 2×, щипок 10%–400%, кнопки − / % / +;
//  • карусель миниатюр, счётчик, стрелки, ←/→, icon-only корзина на мобильном.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Theme } from '../themes/theme';
import { useBodyScrollLock, useStyleTag, useHistoryBackClose, useOverlayLayer } from '../hooks';
import { useResponsive } from '../context/AppContext';
import { formatDateTime } from '../utils';
import LoadingOverlay from './LoadingOverlay';
import { IcoChevronLeft, IcoChevronRight, IcoX, IcoTrash } from './icons';

/** Фотография для просмотра. url — оригинал; thumbUrl — миниатюра (если есть). */
export interface ViewerPhoto {
  id: string | number;
  url: string;
  thumbUrl?: string;
  name?: string;
  createdAt?: string | null;
}

export interface PhotoViewerModalProps {
  theme: Theme;
  isOpen: boolean;
  onClose: () => void;
  photos: ViewerPhoto[];
  /** Индекс начального фото. @default 0 */
  initialIndex?: number;
  /** Заголовок. @default 'Фотографии' */
  title?: string;
  /** Данные загружаются. */
  loading?: boolean;
  /** Удаление текущего фото (кнопка показывается только при наличии пропа). */
  onDelete?: (photo: ViewerPhoto) => void | Promise<void>;
}

const THUMB = 72;

const PHOTO_CSS = `
@keyframes kbsPhotoSpin { to { transform: rotate(360deg); } }
.kbs-photo-spinner { animation: kbsPhotoSpin 0.7s linear infinite; }
@media (prefers-reduced-motion: reduce) { .kbs-photo-spinner { animation-duration: 1.6s; } }
`;

/** Модалка просмотра фото: карусель миниатюр + большое изображение + fullscreen с зумом. */
export default function PhotoViewerModal({
  theme: t, isOpen, onClose, photos, initialIndex = 0,
  title = 'Фотографии', loading = false, onDelete,
}: PhotoViewerModalProps) {
  useStyleTag('kbs-photo-viewer-css', PHOTO_CSS);
  const { isMobile } = useResponsive();
  const [idx, setIdx] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose); onCloseRef.current = onClose;

  /* ── Общий стек оверлеев ── */
  const { zIndex, isTopmost } = useOverlayLayer(isOpen);

  useBodyScrollLock(isOpen);

  /* ── Кнопка «Назад»: сначала закрывает fullscreen, затем модалку ── */
  const handleBack = useCallback(() => {
    if (fullscreen) setFullscreen(false);
    else onCloseRef.current();
  }, [fullscreen]);
  useHistoryBackClose(isOpen, handleBack);

  /* ── Масштабирование и панорамирование ── */
  const [zoom, setZoom] = useState(1);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [isPinching, setIsPinching] = useState(false);
  const [pannable, setPannable] = useState(false);
  const pinchRef = useRef<{ dist: number } | null>(null);
  const lastTapRef = useRef(0);
  const fsViewportRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const mousePanRef = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressPhotoClickRef = useRef(false);
  const suppressCloseRef = useRef(false);

  /** Есть ли что панорамировать: контент больше видимой области. */
  const hasOverflow = useCallback((): boolean => {
    const el = fsViewportRef.current;
    return !!el && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
  }, []);

  // Сброс при закрытии/смене фото/выходе из полноэкранного режима.
  useEffect(() => {
    setZoom(1);
    setImgSize(null);
    setIsPinching(false);
    setPannable(false);
    pinchRef.current = null;
    panRef.current = null;
    mousePanRef.current = null;
    lastTapRef.current = 0;
  }, [fullscreen, idx]);

  const zoomIn = useCallback(() => setZoom((z) => Math.min(4, z * 1.25)), []);
  const zoomOut = useCallback(() => setZoom((z) => Math.max(0.1, z / 1.25)), []);
  const zoomReset = useCallback(() => setZoom(1), []);

  // Центрируем фото при открытии fullscreen, загрузке размера и смене масштаба.
  useEffect(() => {
    if (!fullscreen || !imgSize || isPinching) return;
    const raf = requestAnimationFrame(() => {
      const el = fsViewportRef.current;
      if (!el) return;
      el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
      el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
      setPannable(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    });
    return () => cancelAnimationFrame(raf);
  }, [fullscreen, imgSize?.w, imgSize?.h, zoom, isPinching]);

  // Курсор и подсказка зависят от реальной возможности сдвинуть изображение.
  useEffect(() => {
    if (!fullscreen) { setPannable(false); return; }
    const el = fsViewportRef.current;
    if (!el) return;
    const check = () => setPannable(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(el);
    window.addEventListener('resize', check);
    return () => { ro?.disconnect(); window.removeEventListener('resize', check); };
  }, [fullscreen, zoom, imgSize?.w, imgSize?.h]);

  const handleFsTouchStart = useCallback((e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy) };
      panRef.current = null;
      setIsPinching(true);
      return;
    }
    // Панорама одним пальцем — при любом zoom, если контент не помещается.
    if (e.touches.length === 1 && hasOverflow()) {
      const el = fsViewportRef.current;
      if (!el) return;
      panRef.current = {
        x: e.touches[0].clientX, y: e.touches[0].clientY,
        left: el.scrollLeft, top: el.scrollTop, moved: false,
      };
    }
  }, [hasOverflow]);

  const handleFsTouchMove = useCallback((e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scale = dist / pinchRef.current.dist;
      setZoom((z) => Math.max(0.1, Math.min(4, z * scale)));
      pinchRef.current = { dist };
      return;
    }
    if (e.touches.length === 1 && panRef.current) {
      const el = fsViewportRef.current;
      if (!el) return;
      const dx = e.touches[0].clientX - panRef.current.x;
      const dy = e.touches[0].clientY - panRef.current.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) panRef.current.moved = true;
      el.scrollLeft = panRef.current.left - dx;
      el.scrollTop = panRef.current.top - dy;
    }
  }, []);

  const handleFsTouchEnd = useCallback((e: React.TouchEvent) => {
    if (e.touches.length < 2) { pinchRef.current = null; setIsPinching(false); }
    if (panRef.current?.moved) {
      suppressPhotoClickRef.current = true;
      suppressCloseRef.current = true;
      window.setTimeout(() => {
        suppressPhotoClickRef.current = false;
        suppressCloseRef.current = false;
      }, 250);
    }
    if (e.touches.length === 0) panRef.current = null;
  }, []);

  /* ── Панорамирование мышью ── */
  const handleFsPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    if (!hasOverflow()) return;
    const el = fsViewportRef.current;
    if (!el) return;
    mousePanRef.current = {
      x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false,
    };
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }, [hasOverflow]);

  const handleFsPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const p = mousePanRef.current;
    if (!p) return;
    const el = fsViewportRef.current;
    if (!el) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) p.moved = true;
    el.scrollLeft = p.left - dx;
    el.scrollTop = p.top - dy;
  }, []);

  const handleFsPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const p = mousePanRef.current;
    mousePanRef.current = null;
    try { fsViewportRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (p?.moved) {
      suppressPhotoClickRef.current = true;
      suppressCloseRef.current = true;
      window.setTimeout(() => {
        suppressPhotoClickRef.current = false;
        suppressCloseRef.current = false;
      }, 0);
    }
  }, []);

  /** Тап по фото: двойной тап переключает масштаб 1× ↔ 2×. */
  const handleFsClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (suppressPhotoClickRef.current) { suppressPhotoClickRef.current = false; return; }
    const now = Date.now();
    if (now - lastTapRef.current < 300) setZoom((z) => (z > 1 ? 1 : 2));
    lastTapRef.current = now;
  }, []);

  // Сброс при открытии / смене набора фото.
  useEffect(() => {
    if (!isOpen) { setFullscreen(false); setDeleting(false); return; }
    setIdx(Math.max(0, Math.min(initialIndex, photos.length - 1)));
  }, [isOpen, initialIndex, photos.length]);

  const count = photos.length;

  // После удаления фото индекс не должен выходить за границы.
  useEffect(() => {
    setIdx((i) => (count === 0 ? 0 : Math.min(Math.max(0, i), count - 1)));
  }, [count]);

  const current = count > 0 ? photos[Math.min(idx, count - 1)] : null;

  const go = useCallback((dir: -1 | 1) => {
    setIdx((i) => (count > 0 ? (i + dir + count) % count : 0));
  }, [count]);

  // Клавиатура: только когда просмотр — верхний оверлей.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isTopmost()) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (fullscreen) setFullscreen(false); else onCloseRef.current();
        return;
      }
      if (fullscreen) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [isOpen, fullscreen, go, isTopmost]);

  useEffect(() => {
    activeThumbRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [idx, isOpen]);

  const handleDelete = useCallback(async () => {
    if (!current || !onDelete || deleting) return;
    setDeleting(true);
    try { await onDelete(current); } finally { setDeleting(false); }
  }, [current, onDelete, deleting]);

  if (!isOpen) return null;

  const navBtn = (dir: -1 | 1, label: string): React.ReactNode => (
    <button type="button" aria-label={label} onClick={() => go(dir)} disabled={count <= 1}
      style={{
        position: 'absolute', top: '50%', transform: 'translateY(-50%)',
        [dir === -1 ? 'left' : 'right']: 10, zIndex: 2,
        width: 40, height: 40, borderRadius: '50%', border: `1px solid ${t.border}`,
        background: t.bgSurface, color: t.text, cursor: count <= 1 ? 'default' : 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        opacity: count <= 1 ? 0.3 : 0.9, boxShadow: t.shadow, touchAction: 'manipulation',
      } as React.CSSProperties}>
      {dir === -1 ? <IcoChevronLeft s={18} /> : <IcoChevronRight s={18} />}
    </button>
  );

  const caption = current
    ? [current.name, current.createdAt ? formatDateTime(current.createdAt) : null].filter(Boolean).join(' · ')
    : '';

  const zoomBtnStyle: React.CSSProperties = {
    height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'transparent', border: 'none', borderRadius: 8,
    color: '#fff', cursor: 'pointer', userSelect: 'none',
    touchAction: 'manipulation', lineHeight: 1, fontWeight: 600,
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={title} data-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, zIndex,
        background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        animation: 'modalFadeIn 0.2s ease',
      }}>
      <div style={{
        width: 'min(1080px, calc(100vw - 32px))', height: 'min(86dvh, 820px)',
        background: t.bgSurface, border: `1px solid ${t.border}`, borderRadius: 16,
        boxShadow: t.shadowLg, display: 'flex', flexDirection: 'column', overflow: 'hidden',
        animation: 'modalScaleIn 0.25s cubic-bezier(0.4,0,0.2,1)',
      }}>
        {/* Шапка */}
        <div style={{
          padding: '12px 16px', borderBottom: `1px solid ${t.border}`, flexShrink: 0,
          display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <span style={{
            fontSize: 16, fontWeight: 600, color: t.text,
            flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{title}</span>

          {count > 0 && (
            <span style={{ fontSize: 13, color: t.textMuted, flexShrink: 0 }}>
              {Math.min(idx, count - 1) + 1} / {count}
            </span>
          )}

          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            {onDelete && current && (
              isMobile ? (
                <button type="button" onClick={handleDelete} disabled={deleting}
                  aria-label="Удалить фото" title="Удалить фото" aria-busy={deleting}
                  style={{
                    width: 36, height: 36, padding: 0, borderRadius: 8,
                    border: `1px solid ${t.danger}`, background: 'transparent', color: t.danger,
                    cursor: deleting ? 'not-allowed' : 'pointer', opacity: deleting ? 0.55 : 1,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    touchAction: 'manipulation', transition: 'opacity 0.15s',
                  }}>
                  {deleting ? (
                    <span className="kbs-photo-spinner" style={{
                      display: 'inline-block', width: 14, height: 14,
                      border: `2px solid ${t.danger}40`, borderTopColor: t.danger, borderRadius: '50%',
                    }} />
                  ) : (
                    <IcoTrash s={16} />
                  )}
                </button>
              ) : (
                <button type="button" onClick={handleDelete} disabled={deleting}
                  aria-label="Удалить фото" title="Удалить фото"
                  style={{
                    padding: '6px 12px', minHeight: 36, borderRadius: 8, fontSize: 13,
                    border: `1px solid ${t.danger}`, background: 'transparent', color: t.danger,
                    cursor: deleting ? 'not-allowed' : 'pointer', opacity: deleting ? 0.5 : 1,
                    fontFamily: 'inherit', touchAction: 'manipulation',
                  }}>
                  {deleting ? 'Удаление…' : '✕ Удалить'}
                </button>
              )
            )}
            <button type="button" aria-label="Закрыть" onClick={onClose}
              style={{
                width: 36, height: 36, borderRadius: 8, border: 'none', background: 'transparent',
                color: t.iconColor, cursor: 'pointer', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
              }}>
              <IcoX s={16} />
            </button>
          </div>
        </div>

        {/* Большое изображение */}
        <div style={{ flex: 1, minHeight: 0, position: 'relative', background: t.bg }}>
          {current ? (
            <>
              {navBtn(-1, 'Предыдущее фото')}
              {navBtn(1, 'Следующее фото')}
              <img key={current.id} src={current.url} alt={current.name ?? 'Фото'}
                onClick={() => setFullscreen(true)}
                style={{
                  position: 'absolute', inset: 0, width: '100%', height: '100%',
                  objectFit: 'contain', display: 'block', cursor: 'zoom-in',
                  WebkitTapHighlightColor: 'transparent',
                }} />
              {caption && (
                <div style={{
                  position: 'absolute', left: 0, right: 0, bottom: 0, padding: '6px 14px',
                  fontSize: 12, color: t.textMuted, background: t.bgSurface,
                  borderTop: `1px solid ${t.borderSubtle}`,
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {caption}
                </div>
              )}
            </>
          ) : (
            !loading && (
              <div style={{
                position: 'absolute', inset: 0, display: 'flex',
                alignItems: 'center', justifyContent: 'center', color: t.textMuted, fontSize: 14,
              }}>
                Нет фотографий
              </div>
            )
          )}
          <LoadingOverlay visible={loading} theme={t} borderRadius={0} />
        </div>

        {/* Карусель миниатюр */}
        {count > 0 && (
          <div ref={stripRef} style={{
            flexShrink: 0, display: 'flex', gap: 8, padding: '10px 14px',
            overflowX: 'auto', overscrollBehaviorX: 'contain',
            borderTop: `1px solid ${t.border}`, background: t.bgSurface,
          }}>
            {photos.map((p, i) => {
              const active = i === idx;
              return (
                <button key={p.id} ref={active ? activeThumbRef : undefined} type="button"
                  onClick={() => setIdx(i)}
                  aria-label={`Фото ${i + 1}${p.name ? `: ${p.name}` : ''}`}
                  aria-current={active || undefined}
                  style={{
                    flexShrink: 0, width: THUMB, height: THUMB, padding: 0, borderRadius: 8,
                    overflow: 'hidden', cursor: 'pointer', background: t.bg,
                    border: active ? `2px solid ${t.accent}` : `1px solid ${t.border}`,
                    boxShadow: active ? `0 0 0 3px ${t.accentGlow}` : 'none',
                    opacity: active ? 1 : 0.75, transition: 'opacity .15s, border-color .15s',
                    touchAction: 'manipulation',
                  }}>
                  <img src={p.thumbUrl ?? p.url} alt="" loading="lazy"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Полноразмерный просмотр: оригинальное разрешение + зум/панорама */}
      {fullscreen && current && (
        <div
          ref={fsViewportRef}
          role="dialog"
          aria-modal="true"
          aria-label="Фото в полном размере"
          data-modal="true"
          onClick={() => { if (!suppressCloseRef.current) setFullscreen(false); }}
          onTouchStart={handleFsTouchStart}
          onTouchMove={handleFsTouchMove}
          onTouchEnd={handleFsTouchEnd}
          onPointerDown={handleFsPointerDown}
          onPointerMove={handleFsPointerMove}
          onPointerUp={handleFsPointerUp}
          onPointerCancel={handleFsPointerUp}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 5,
            background: 'rgba(0,0,0,.92)',
            overflow: 'auto',
            cursor: pannable ? 'grab' : 'zoom-out',
            boxSizing: 'border-box',
            // Нативный touch-scroll отключён — панорамируем сами при любом zoom.
            touchAction: 'none',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          <div
            style={{
              width: imgSize ? imgSize.w * zoom + 48 : '100%',
              height: imgSize ? imgSize.h * zoom + 48 : '100%',
              minWidth: '100%',
              minHeight: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              boxSizing: 'border-box',
            }}
          >
            <img
              key={current.id}
              src={current.url}
              alt={current.name ?? 'Фото (оригинальный размер)'}
              draggable={false}
              onClick={handleFsClick}
              onLoad={(e) => {
                const img = e.currentTarget;
                setImgSize({ w: img.naturalWidth, h: img.naturalHeight });
              }}
              title={pannable
                ? 'Перетаскивайте, чтобы двигать; двойной тап — приблизить/отдалить'
                : 'Двойной тап — приблизить/отдалить'}
              style={{
                display: 'block',
                maxWidth: 'none',
                maxHeight: 'none',
                width: imgSize ? imgSize.w * zoom : undefined,
                height: imgSize ? imgSize.h * zoom : undefined,
                transition: isPinching ? 'none' : 'width 0.2s ease, height 0.2s ease',
                touchAction: 'none',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                WebkitTapHighlightColor: 'transparent',
                cursor: pannable ? 'grab' : 'inherit',
              }}
            />
          </div>

          {/* Панель управления зумом */}
          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              bottom: `calc(${isMobile ? 24 : 20}px + env(safe-area-inset-bottom, 0px))`,
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              background: 'rgba(255,255,255,.12)',
              borderRadius: 10,
              padding: 4,
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              zIndex: 6,
            }}
          >
            <button type="button" onClick={zoomOut} aria-label="Уменьшить" title="Уменьшить"
              style={{ ...zoomBtnStyle, width: 40, fontSize: 20 }}>−</button>
            <button type="button" onClick={zoomReset} aria-label="Исходный размер" title="Исходный размер"
              style={{ ...zoomBtnStyle, minWidth: 64, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
              {Math.round(zoom * 100)}%
            </button>
            <button type="button" onClick={zoomIn} aria-label="Увеличить" title="Увеличить"
              style={{ ...zoomBtnStyle, width: 40, fontSize: 20 }}>+</button>
          </div>

          <button
            type="button"
            aria-label="Закрыть полноэкранный просмотр"
            onClick={(e) => { e.stopPropagation(); setFullscreen(false); }}
            style={{
              position: 'fixed',
              top: 'calc(16px + env(safe-area-inset-top, 0px))',
              right: 'calc(16px + env(safe-area-inset-right, 0px))',
              background: 'rgba(255,255,255,.15)',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              padding: '8px 14px',
              minHeight: 40,
              fontSize: 14,
              fontFamily: 'inherit',
              cursor: 'pointer',
              zIndex: 6,
            }}
          >
            Закрыть ✕
          </button>
        </div>
      )}
    </div>
  );
}
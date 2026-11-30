// PhotoViewerModal.tsx — просмотр фотографий записи.
//
// ИЗМЕНЕНИЯ (Блок 4):
//  • Интеграция useHistoryBackClose: аппаратная/браузерная кнопка «Назад»
//    сначала закрывает полноэкранный просмотр, затем модалку.
//  • Масштабирование в полноэкранном режиме:
//    - двойной тап переключает 1× ↔ 2×;
//    - щипок двумя пальцами плавно меняет масштаб (10%–400%);
//    - кнопки − / % / + в панели внизу;
//    - при масштабировании > 100% контейнер скроллится для панорамирования.
//
// Ранее:
//  • центр — большое изображение (contain), клик по нему открывает
//    ПОЛНОРАЗМЕРНЫЙ просмотр (оригинальное разрешение, скролл/панорама);
//  • низ — карусель-лента миниатюр с переключением, счётчик и стрелки;
//  • клавиатура: ←/→ — переключение, Escape — закрыть fullscreen/окно;
//  • опциональное удаление (onDelete) — право проверяет вызывающая сторона;
//  • на мобильном кнопка удаления — компактная icon-only корзина.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Theme } from '../themes/theme';
import { useBodyScrollLock, useStyleTag, useHistoryBackClose } from '../hooks';  // ← ДОБАВЛЕНО: useHistoryBackClose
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

  useBodyScrollLock(isOpen);

  /* ── Кнопка «Назад»: сначала закрывает fullscreen, затем модалку ── */
  const handleBack = useCallback(() => {
    if (fullscreen) setFullscreen(false);
    else onCloseRef.current();
  }, [fullscreen]);

  useHistoryBackClose(isOpen, handleBack);

  /* ── Масштабирование в полноэкранном режиме ── */
  const [zoom, setZoom] = useState(1);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [isPinching, setIsPinching] = useState(false);
  const pinchRef = useRef<{ dist: number } | null>(null);
  const lastTapRef = useRef(0);

  const fsViewportRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const suppressPhotoClickRef = useRef(false);

  // Сброс при закрытии/смене фото/выходе из полноэкранного режима.
  useEffect(() => {
    setZoom(1);
    setImgSize(null);
    setIsPinching(false);
    pinchRef.current = null;
    lastTapRef.current = 0;
  }, [fullscreen, idx]);

  const zoomIn = useCallback(() => setZoom((z) => Math.min(4, z * 1.25)), []);
  const zoomOut = useCallback(() => setZoom((z) => Math.max(0.1, z / 1.25)), []);
  const zoomReset = useCallback(() => setZoom(1), []);

  // Центрируем увеличенное фото при открытии fullscreen, загрузке размера,
  // изменении zoom кнопками и после завершения pinch-жеста.
  useEffect(() => {
    if (!fullscreen || !imgSize || isPinching) return;

    const raf = requestAnimationFrame(() => {
      const el = fsViewportRef.current;
      if (!el) return;

      el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
      el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
    });

    return () => cancelAnimationFrame(raf);
  }, [fullscreen, imgSize?.w, imgSize?.h, zoom, isPinching]);

  const handleFsTouchStart = useCallback((e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;

    // Pinch-to-zoom двумя пальцами
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;

      pinchRef.current = { dist: Math.hypot(dx, dy) };
      panRef.current = null;
      setIsPinching(true);
      return;
    }

    // Pan одним пальцем, когда фото увеличено
    if (e.touches.length === 1 && zoom > 1) {
      const el = fsViewportRef.current;
      if (!el) return;

      panRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        left: el.scrollLeft,
        top: el.scrollTop,
        moved: false,
      };
    }
  }, [zoom]);

  const handleFsTouchMove = useCallback((e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;

    // Pinch-to-zoom
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scale = dist / pinchRef.current.dist;

      setZoom((z) => Math.max(0.1, Math.min(4, z * scale)));
      pinchRef.current = { dist };
      return;
    }

    // Pan одним пальцем
    if (e.touches.length === 1 && panRef.current && zoom > 1) {
      const el = fsViewportRef.current;
      if (!el) return;

      const dx = e.touches[0].clientX - panRef.current.x;
      const dy = e.touches[0].clientY - panRef.current.y;

      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        panRef.current.moved = true;
      }

      el.scrollLeft = panRef.current.left - dx;
      el.scrollTop = panRef.current.top - dy;
    }
  }, [zoom]);

  const handleFsTouchEnd = useCallback((e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
      setIsPinching(false);
    }

    if (panRef.current?.moved) {
      // Чтобы после перетаскивания не сработал случайный double-tap/click.
      suppressPhotoClickRef.current = true;
      window.setTimeout(() => {
        suppressPhotoClickRef.current = false;
      }, 250);
    }

    if (e.touches.length === 0) {
      panRef.current = null;
    }
  }, []);

  /** Тап по фото: двойной тап переключает масштаб 1× ↔ 2×. */
  const handleFsClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();

    if (suppressPhotoClickRef.current) {
      suppressPhotoClickRef.current = false;
      return;
    }

    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      setZoom((z) => (z > 1 ? 1 : 2));
    }
    lastTapRef.current = now;
  }, []);

  // Сброс при открытии / смене набора фото.
  useEffect(() => {
    if (!isOpen) { setFullscreen(false); setDeleting(false); return; }
    setIdx(Math.max(0, Math.min(initialIndex, photos.length - 1)));
  }, [isOpen, initialIndex, photos.length]);

  const count = photos.length;
  const current = count > 0 ? photos[Math.min(idx, count - 1)] : null;

  const go = useCallback((dir: -1 | 1) => {
    setIdx((i) => (count > 0 ? (i + dir + count) % count : 0));
  }, [count]);

  // Клавиатура: Escape закрывает сначала fullscreen, затем окно.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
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
  }, [isOpen, fullscreen, go]);

  // Активная миниатюра всегда в зоне видимости ленты.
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
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'transparent', border: 'none', borderRadius: 8,
    color: '#fff', cursor: 'pointer', userSelect: 'none',
    touchAction: 'manipulation', lineHeight: 1,
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={title}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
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
            <span style={{ fontSize: 13, color: t.textMuted, flexShrink: 0 }}>{Math.min(idx, count - 1) + 1} / {count}</span>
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
          onClick={() => setFullscreen(false)}
          onTouchStart={handleFsTouchStart}
          onTouchMove={handleFsTouchMove}
          onTouchEnd={handleFsTouchEnd}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1300,
            background: 'rgba(0,0,0,.92)',
            overflow: 'auto',
            cursor: zoom > 1 ? 'grab' : 'zoom-out',
            boxSizing: 'border-box',

            // Важно: нативный touch-scroll отключён, панорамирование делаем сами.
            touchAction: 'none',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {/*
            Canvas нужен, чтобы увеличенное изображение не прижималось к левому верхнему
            углу flex-контейнера. Размер canvas = размер фото + padding.
          */}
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
              title="Двойной тап — приблизить/отдалить; один палец — перемещение"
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
              }}
            />
          </div>

          {/* Панель управления зумом */}
          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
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
              zIndex: 1301,
            }}
          >
            <button
              type="button"
              onClick={zoomOut}
              aria-label="Уменьшить"
              title="Уменьшить"
              style={{
                width: 40,
                height: 40,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'transparent',
                border: 'none',
                borderRadius: 8,
                color: '#fff',
                fontSize: 20,
                fontWeight: 600,
                cursor: 'pointer',
                touchAction: 'manipulation',
                userSelect: 'none',
                lineHeight: 1,
              }}
            >
              −
            </button>

            <button
              type="button"
              onClick={zoomReset}
              aria-label="Исходный размер"
              title="Исходный размер"
              style={{
                minWidth: 64,
                height: 40,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'transparent',
                border: 'none',
                borderRadius: 8,
                color: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                touchAction: 'manipulation',
                userSelect: 'none',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {Math.round(zoom * 100)}%
            </button>

            <button
              type="button"
              onClick={zoomIn}
              aria-label="Увеличить"
              title="Увеличить"
              style={{
                width: 40,
                height: 40,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'transparent',
                border: 'none',
                borderRadius: 8,
                color: '#fff',
                fontSize: 20,
                fontWeight: 600,
                cursor: 'pointer',
                touchAction: 'manipulation',
                userSelect: 'none',
                lineHeight: 1,
              }}
            >
              +
            </button>
          </div>

          <button
            type="button"
            aria-label="Закрыть полноэкранный просмотр"
            onClick={(e) => {
              e.stopPropagation();
              setFullscreen(false);
            }}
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
              zIndex: 1301,
            }}
          >
            Закрыть ✕
          </button>
        </div>
      )}
    </div>
  );
}
// Feedback.tsx — UI Kit
// Feedback.tsx — тосты и confirm-диалог вместо alert()/window.confirm().
//
// ИЗМЕНЕНИЯ (инфраструктура переехала в createAppModule):
//  • Повторное вложение провайдера БЕЗОПАСНО: если FeedbackProvider уже есть
//    выше (проект ещё оборачивает App вручную), второй не создаёт второй слой
//    уведомлений и не перехватывает глобальный обработчик ошибок — работает
//    верхний. Проверка контекста вынесена в обёртку, все хуки живут во
//    внутреннем FeedbackRuntime, поэтому порядок хуков не нарушается.
//  • Добавлен useToastSafe(): null вместо исключения, если провайдера нет.
//    Нужен инфраструктурным слоям библиотеки (SSO-колбэк модуля), которые
//    обязаны работать и при feedback: false.
//
// Ранее:
//  • confirm() выстраивается в очередь FIFO: повторный вызов не подменяет
//    состояние и не теряет resolve предыдущего — каждый ожидающий
//    `await confirm(...)` получает свой ответ. При размонтировании провайдера
//    незавершённые запросы резолвятся в false (никто не зависает навсегда).
//  • Семантические иконки: info — «i» в круге, warning/danger — треугольник
//    с «!», error — круг с крестом, success — галочка.
//  • Провайдер регистрирует глобальный обработчик ошибок useFetch
//    (setFetchErrorHandler): сбой загрузки виден тостом без правок страниц.
//    Одинаковые сообщения дедуплицируются в окне 3 с — 12 справочников
//    одного фильтра не превращаются в 12 тостов.
//  • Слой тостов поднят выше модалок (zIndex 2000) — уведомление не
//    прячется под окном и полноэкранным просмотром фото.
import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import type { Theme } from '../themes/theme';
import { useResponsive } from '../context/AppContext';
import { setFetchErrorHandler } from '../hooks';
import Modal from './Modal';
import Button from './Button';
import { IcoX } from './icons';

type ToastKind = 'success' | 'error' | 'info' | 'warning';

export interface ToastOptions {
  /** Кнопка действия внутри тоста (например «Повторить»). */
  action?: { label: string; onClick: () => void };
  /** Время жизни, мс. @default 4200 (8000 при наличии action) */
  durationMs?: number;
}

export interface ToastApi {
  /** Успешное уведомление. */
  success: (text: string, options?: ToastOptions) => void;
  /** Уведомление об ошибке. */
  error: (text: string, options?: ToastOptions) => void;
  /** Нейтральное уведомление. */
  info: (text: string, options?: ToastOptions) => void;
  /** Предупреждение. */
  warning: (text: string, options?: ToastOptions) => void;
}

export interface ConfirmOptions {
  /** Заголовок окна. @default 'Подтверждение' */
  title?: string;
  /** Текст вопроса. */
  message: ReactNode;
  /** Подпись подтверждения. @default 'Подтвердить' */
  okText?: string;
  /** Подпись отмены. @default 'Отмена' */
  cancelText?: string;
  /** Опасное действие — акцент на предупреждении. */
  danger?: boolean;
}

interface ToastItem extends ToastOptions { id: number; kind: ToastKind; text: string }
interface ConfirmState extends ConfirmOptions { id: number; resolve: (v: boolean) => void }

const FeedbackCtx = createContext<{ toast: ToastApi; confirm: (o: ConfirmOptions) => Promise<boolean> } | null>(null);

let seq = 0;

/** Тосты живут выше модалок (1000+) и полноэкранного просмотра. */
const TOAST_Z = 2000;
/** Окно дедупликации одинаковых ошибок загрузки, мс. */
const ERROR_DEDUPE_MS = 3000;

/* ── Семантические глифы (локальные, чтобы не расширять icons.tsx) ── */
const InfoGlyph = ({ s = 14 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" />
    <line x1="12" y1="11" x2="12" y2="16.5" />
    <circle cx="12" cy="7.6" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

const WarningGlyph = ({ s = 14 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.2 22 20H2Z" />
    <line x1="12" y1="9.5" x2="12" y2="14" />
    <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

const ErrorGlyph = ({ s = 14 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" />
    <line x1="8.6" y1="8.6" x2="15.4" y2="15.4" />
    <line x1="15.4" y1="8.6" x2="8.6" y2="15.4" />
  </svg>
);

const SuccessGlyph = ({ s = 14 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" />
    <path d="M7.8 12.4l2.9 2.9 5.5-6" />
  </svg>
);

/**
 * Провайдер тостов и confirm-диалога.
 * createAppModule ставит его сам (в теме сервиса, внутри ResponsiveLayer).
 * Повторная обёртка в проекте допустима и ничего не ломает.
 */
export function FeedbackProvider(props: { theme: Theme; children: ReactNode }) {
  const existing = useContext(FeedbackCtx);
  if (existing) return <>{props.children}</>;
  return <FeedbackRuntime {...props} />;
}

function FeedbackRuntime({ theme: t, children }: { theme: Theme; children: ReactNode }) {
  const { isMobile } = useResponsive();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, number>());

  /* ── Очередь confirm: голова показывается, остальные ждут ── */
  const confirmQueueRef = useRef<ConfirmState[]>([]);
  const [confirmHead, setConfirmHead] = useState<ConfirmState | null>(null);

  const syncConfirmHead = useCallback(() => {
    setConfirmHead(confirmQueueRef.current[0] ?? null);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((x) => x.id !== id));
    const tm = timers.current.get(id);
    if (tm) { window.clearTimeout(tm); timers.current.delete(id); }
  }, []);

  const show = useCallback((kind: ToastKind, text: string, options?: ToastOptions) => {
    const id = ++seq;
    setToasts((list) => [...list.slice(-4), { id, kind, text, ...options }]);
    const ttl = options?.durationMs ?? (options?.action ? 8000 : 4200);
    timers.current.set(id, window.setTimeout(() => dismiss(id), ttl));
  }, [dismiss]);

  useEffect(() => () => {
    timers.current.forEach((tm) => window.clearTimeout(tm));
    timers.current.clear();
  }, []);

  // Незавершённые confirm при уходе провайдера — резолвим в false.
  useEffect(() => () => {
    confirmQueueRef.current.forEach((c) => c.resolve(false));
    confirmQueueRef.current = [];
  }, []);

  const toast = useMemo<ToastApi>(() => ({
    success: (m, o) => show('success', m, o),
    error: (m, o) => show('error', m, o),
    info: (m, o) => show('info', m, o),
    warning: (m, o) => show('warning', m, o),
  }), [show]);

  /* ── Ошибки useFetch/useMutation автоматически, с дедупликацией ── */
  const lastFetchErrorRef = useRef(new Map<string, number>());
  useEffect(() => setFetchErrorHandler((message) => {
    const now = Date.now();
    const prev = lastFetchErrorRef.current.get(message) ?? 0;
    if (now - prev < ERROR_DEDUPE_MS) return;
    if (lastFetchErrorRef.current.size > 40) lastFetchErrorRef.current.clear();
    lastFetchErrorRef.current.set(message, now);
    show('error', message);
  }), [show]);

  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => {
    confirmQueueRef.current = [...confirmQueueRef.current, { ...o, id: ++seq, resolve }];
    syncConfirmHead();
  }), [syncConfirmHead]);

  const closeConfirm = useCallback((value: boolean) => {
    const [head, ...rest] = confirmQueueRef.current;
    if (!head) return;
    confirmQueueRef.current = rest;
    head.resolve(value);
    syncConfirmHead();
  }, [syncConfirmHead]);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  const colors: Record<ToastKind, string> = {
    success: t.success, error: t.danger, info: t.accent, warning: t.pending,
  };
  const icons: Record<ToastKind, ReactNode> = {
    success: <SuccessGlyph s={15} />,
    error: <ErrorGlyph s={15} />,
    info: <InfoGlyph s={15} />,
    warning: <WarningGlyph s={15} />,
  };

  const confirmFields = useMemo(() => [{
    row: 0, col: 0,
    content: (
      <div style={{ color: t.text, fontSize: 14, lineHeight: 1.6, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        {confirmHead?.danger && (
          <span style={{ color: t.danger, display: 'flex', marginTop: 2, flexShrink: 0 }}>
            <WarningGlyph s={18} />
          </span>
        )}
        <div style={{ minWidth: 0 }}>{confirmHead?.message}</div>
      </div>
    ),
  }], [confirmHead, t]);

  return (
    <FeedbackCtx.Provider value={value}>
      {children}
      <div role="region" aria-label="Уведомления" aria-live="polite" style={{
        position: 'fixed', zIndex: TOAST_Z, right: 16, left: isMobile ? 16 : 'auto',
        bottom: `calc(${isMobile ? 76 : 16}px + env(safe-area-inset-bottom, 0px))`,
        display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 400, pointerEvents: 'none',
      }}>
        {toasts.map((item) => (
          <div key={item.id} role={item.kind === 'error' ? 'alert' : 'status'} style={{
            pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 10,
            background: t.bgSurface, border: `1px solid ${t.border}`, borderLeft: `3px solid ${colors[item.kind]}`,
            borderRadius: 12, padding: '10px 12px', boxShadow: t.shadowLg, color: t.text, fontSize: 13, lineHeight: 1.45,
          }}>
            <span style={{ color: colors[item.kind], display: 'flex', flexShrink: 0 }}>{icons[item.kind]}</span>
            <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>{item.text}</span>
            {item.action && (
              <Button theme={t} size="sm" outline onClick={() => { item.action!.onClick(); dismiss(item.id); }}>
                {item.action.label}
              </Button>
            )}
            <button type="button" aria-label="Закрыть уведомление" onClick={() => dismiss(item.id)}
              style={{ background: 'none', border: 'none', color: t.iconColor, cursor: 'pointer', display: 'flex', padding: 4 }}>
              <IcoX s={10} />
            </button>
          </div>
        ))}
      </div>
      <Modal
        theme={t} isOpen={!!confirmHead}
        onClose={() => closeConfirm(false)} onOk={() => closeConfirm(true)}
        title={confirmHead?.title ?? 'Подтверждение'} columns={1} rows={1} width={460}
        okText={confirmHead?.okText ?? 'Подтвердить'}
        cancelText={confirmHead?.cancelText ?? 'Отмена'}
        fields={confirmFields}
      />
    </FeedbackCtx.Provider>
  );
}

/** Тосты: toast.success / error / info / warning. Требует FeedbackProvider. */
export function useToast(): ToastApi {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error('useToast must be used within FeedbackProvider');
  return ctx.toast;
}

/**
 * Тосты без обязательного провайдера: null, если уведомлений в приложении нет.
 * Для инфраструктурных слоёв библиотеки (SSO-колбэк модуля), которые обязаны
 * работать и при feedback: false.
 */
export function useToastSafe(): ToastApi | null {
  return useContext(FeedbackCtx)?.toast ?? null;
}

/** Диалог подтверждения: `if (!(await confirm({ message, danger: true }))) return;`. */
export function useConfirm(): (options: ConfirmOptions) => Promise<boolean> {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error('useConfirm must be used within FeedbackProvider');
  return ctx.confirm;
}
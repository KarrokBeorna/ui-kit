// Badge.tsx - UI Kit
// Badge.tsx — бейдж-пилюля (filled / outlined / soft).
//
// ИЗМЕНЕНИЯ (L4):
//  • УБРАН color-mix(). Safari < 16.2 его не поддерживает: soft-бейдж
//    оставался вовсе без фона (прозрачная пилюля с цветной рамкой),
//    а filled терял тень. Теперь подложка и тень считаются в JS через
//    withAlpha() — обычный rgba, работает везде.
//  • opacity клампится в 0..1: некорректное значение больше не даёт
//    невалидный CSS и «мигающий» фон.
import React from 'react';
import type { Theme } from '../themes/theme';
import { withAlpha } from '../themes/color';

export interface BadgeProps {
  /** Тема оформления. */
  theme: Theme;
  /** Содержимое. */
  children: React.ReactNode;
  /** Базовый цвет (по умолчанию theme.accent). */
  bgColor?: string;
  /** Цвет рамки (по умолчанию bgColor). */
  borderColor?: string;
  /** Цвет текста (переопределяет автоматический). */
  textColor?: string;
  /** Размер. @default 'md' */
  size?: 'sm' | 'md' | 'lg';
  /** Стиль заливки. @default 'soft' */
  variant?: 'filled' | 'outlined' | 'soft';
  /** Насыщенность soft-фона, 0..1. @default 0.15 */
  opacity?: number;
}

const SIZE_MAP = {
  sm: { padding: '2px 10px', fontSize: 11 },
  md: { padding: '4px 14px', fontSize: 13 },
  lg: { padding: '6px 20px', fontSize: 15 },
} as const;

/** Бейдж статуса/метки. */
export default function Badge({
  theme: t, children, bgColor, borderColor, textColor,
  size = 'md', variant = 'soft', opacity = 0.15,
}: BadgeProps) {
  const baseColor = bgColor || t.accent;
  const finalBorder = borderColor || baseColor;
  const tint = Math.max(0, Math.min(1, opacity));

  const bg = variant === 'filled' ? baseColor
    : variant === 'outlined' ? 'transparent'
    : withAlpha(baseColor, tint);

  const color = textColor ?? (variant === 'filled' ? t.accentText : finalBorder);

  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      padding: SIZE_MAP[size].padding, fontSize: SIZE_MAP[size].fontSize, borderRadius: 9999,
      border: `1.5px solid ${finalBorder}`, backgroundColor: bg, color,
      fontWeight: 500, lineHeight: 1.4, whiteSpace: 'nowrap', transition: 'all 0.2s ease',
      boxShadow: variant === 'filled' ? `0 2px 6px ${withAlpha(baseColor, 0.27)}` : 'none',
    }}>
      {children}
    </span>
  );
}
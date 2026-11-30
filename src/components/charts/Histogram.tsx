// Histogram.tsx - UI Kit
// Histogram.tsx — гистограмма (grouped / stacked) с легендой и осями.
//
// ИЗМЕНЕНИЯ:
//  • Значения внутри баров масштабируются под доступную площадь бара:
//    выбирается ориентация (горизонталь / вертикаль / диагональ) и максимальный
//    читаемый кегль вместо фиксированных 10–12 px. Цвет подписи — контрастный
//    к цвету СЕРИИ (WCAG-яркость), а не к цвету темы.
//  • Значения, не поместившиеся внутрь (очень низкие/узкие бары), ВЫНОСЯТСЯ
//    НАД БАРОМ: горизонтально, а при нехватке ширины — вертикально вверх.
//    Ширина подписи ограничена шагом бара, поэтому соседи не накладываются.
//    Под верхний ряд подписей резервируется место в margin.top.
//  • У каждого бара есть <title> «метка · серия: значение» (нативный тултип).
//  • barMode='stacked': опциональная сумма над стеком (showStackTotals).
//  • Наклонные подписи оси X привязаны концом текста к ПРАВОМУ КРАЮ столбца.
//  • Отступы слева/снизу считаются от длины наклонных подписей — они больше
//    не обрезаются viewBox. Сверхдлинные усекаются с <title>.
//  • Пропсы: valuesAutoFit, valuesMaxFontSize, valuesMinFontSize,
//    valuesOutside, showStackTotals, formatValue.
import React, { useState, useMemo, useRef, useCallback } from 'react';
import type { Theme } from '../../themes/theme';
import { useResponsive } from '../../context/AppContext';
import { useResizeObserver } from '../../hooks';
import { getColorById, useDismissOnOutsideTap, colorLuminance } from './shared';

/** Строка данных гистограммы. */
export interface HistogramDataItem {
  id: string | number;
  label: string;
  value: number;
  /** Серия (по умолчанию String(id)). */
  series?: string;
  /** Цвет серии (иначе — стабильный по имени). */
  color?: string;
}

export interface HistogramProps {
  /** Данные. */
  data: HistogramDataItem[];
  /** Ширина (десктоп). @default 700 */
  width?: number;
  /** Высота (десктоп). @default 450 */
  height?: number;
  /** Тема оформления. */
  theme: Theme;
  /** Легенда. @default true */
  showLegend?: boolean;
  /** Ось X. @default true */
  showXAxis?: boolean;
  /** Ось Y. @default true */
  showYAxis?: boolean;
  /** Значения баров. */
  showValues?: boolean;
  /** Подпись оси X (десктоп). */
  xAxisLabel?: string;
  /** Подпись оси Y (десктоп). */
  yAxisLabel?: string;
  /** Шрифт меток осей. @default 12 */
  axisLabelFontSize?: number;
  /** Базовый шрифт значений. @default 12 */
  valuesFontSize?: number;
  /**
   * Увеличивать шрифт значений под размер бара (до valuesMaxFontSize).
   * false — значения не крупнее valuesFontSize. @default true
   */
  valuesAutoFit?: boolean;
  /** Потолок авто-увеличения значений, px. @default valuesFontSize × 2.2 (макс. 32) */
  valuesMaxFontSize?: number;
  /** Минимальный читаемый кегль; меньше — подпись не рисуется. @default 8 (моб. 7) */
  valuesMinFontSize?: number;
  /**
   * Выносить значение НАД баром, если внутрь оно не помещается читаемым
   * кеглем (низкие и узкие бары). Для stacked выносится только сумма стека.
   * @default true
   */
  valuesOutside?: boolean;
  /** Показывать сумму над стеком (barMode='stacked'). @default false */
  showStackTotals?: boolean;
  /** Форматирование значения (округление, разделители разрядов и т. п.). */
  formatValue?: (value: number) => string;
  /** Режим баров. @default 'grouped' */
  barMode?: 'stacked' | 'grouped';
  /** Сортировка сегментов stacked. @default 'none' */
  sortStackedSegments?: 'none' | 'desc' | 'asc';
  /** Шаг сетки Y (иначе — авто «красивый» шаг). */
  stepSize?: number;
  /** Зазор между группами, 0..0.8. @default 0.2 */
  groupGap?: number;
  /** Прозрачность неактивных серий. @default 0.25 */
  dimOpacity?: number;
  /** Hover/тап по бару. */
  onBarHover?: (item: HistogramDataItem | null) => void;
  /** Клик по бару. */
  onBarClick?: (item: HistogramDataItem | null) => void;
  /** Снимать выделение тапом вне. @default true */
  dismissOnOutsideTap?: boolean;
}

function getDecimalPlaces(num: number): number {
  if (!isFinite(num)) return 0;
  const s = num.toString();
  const eIdx = s.indexOf('e');
  if (eIdx >= 0) {
    const exp = parseInt(s.substring(eIdx + 1), 10);
    const mantissa = s.substring(0, eIdx);
    const dotIdx = mantissa.indexOf('.');
    const mantDecimals = dotIdx >= 0 ? mantissa.length - dotIdx - 1 : 0;
    return Math.max(0, mantDecimals - exp);
  }
  const dotIdx = s.indexOf('.');
  return dotIdx >= 0 ? s.length - dotIdx - 1 : 0;
}

const roundTo = (value: number, decimals: number) => (isFinite(value) ? Number(value.toFixed(decimals)) : value);

/** Средняя ширина глифа и высота строки относительно кегля (с запасом). */
const CHAR_W = 0.62;
const LINE_H = 0.86;

function groupData(data: HistogramDataItem[]) {
  const labelsSet = new Set<string>();
  const seriesSet = new Set<string>();
  const grouped = new Map<string, Map<string, number>>();
  const colorMap = new Map<string, string>();
  const sampleBySeries = new Map<string, HistogramDataItem>();

  data.forEach((item) => {
    labelsSet.add(item.label);
    const series = item.series ?? String(item.id);
    seriesSet.add(series);
    if (!sampleBySeries.has(series)) sampleBySeries.set(series, item);
  });

  labelsSet.forEach((label) => {
    const map = new Map<string, number>();
    seriesSet.forEach((series) => map.set(series, 0));
    grouped.set(label, map);
  });

  data.forEach((item) => {
    const series = item.series ?? String(item.id);
    const labelMap = grouped.get(item.label);
    if (labelMap) labelMap.set(series, (labelMap.get(series) || 0) + item.value);
    if (item.color && !colorMap.has(series)) colorMap.set(series, item.color);
  });

  seriesSet.forEach((series) => { if (!colorMap.has(series)) colorMap.set(series, getColorById(series)); });

  return {
    labels: Array.from(labelsSet), seriesSet: Array.from(seriesSet),
    grouped, colorMap, sampleBySeries,
  };
}

/** Гистограмма с подсветкой серий, авто-масштабом значений и адаптивом. */
export function Histogram({
  data, width = 700, height = 450, theme,
  showLegend = true, showXAxis = true, showYAxis = true, showValues = false,
  xAxisLabel, yAxisLabel, axisLabelFontSize = 12, valuesFontSize = 12,
  valuesAutoFit = true, valuesMaxFontSize, valuesMinFontSize,
  valuesOutside = true, showStackTotals = false, formatValue,
  barMode = 'grouped', sortStackedSegments = 'none', stepSize,
  groupGap = 0.2, dimOpacity = 0.25, onBarHover, onBarClick, dismissOnOutsideTap = true,
}: HistogramProps) {
  const [activeSeries, setActiveSeries] = useState<string | null>(null);
  const { isMobile } = useResponsive();
  const containerRef = useRef<HTMLDivElement>(null);
  const { width: measuredWidth } = useResizeObserver(containerRef);
  const useMeasured = isMobile && measuredWidth > 0;
  const effectiveWidth = useMeasured ? Math.max(300, measuredWidth - 16) : width;
  const effectiveHeight = useMeasured ? Math.max(260, Math.min(effectiveWidth * 0.75, 380)) : height;
  const effectiveAxisFontSize = isMobile ? Math.max(9, axisLabelFontSize - 2) : axisLabelFontSize;
  const effectiveValuesFontSize = isMobile ? Math.max(9, valuesFontSize - 2) : valuesFontSize;
  const maxValueFontSize = Math.max(
    effectiveValuesFontSize,
    Math.min(32, valuesMaxFontSize ?? Math.round(effectiveValuesFontSize * 2.2)),
  );
  const minValueFontSize = Math.max(5, valuesMinFontSize ?? (isMobile ? 7 : 8));

  const valueText = (v: number): string => (formatValue ? formatValue(v) : String(v));

  const { labels, seriesSet, grouped, colorMap, sampleBySeries } = useMemo(() => groupData(data), [data]);

  const dataMap = useMemo(() => {
    const m = new Map<string, HistogramDataItem>();
    for (const d of data) {
      const key = `${d.label}::${d.series ?? d.id}`;
      if (!m.has(key)) m.set(key, d);
    }
    return m;
  }, [data]);

  const maxValue = useMemo(() => {
    let max = 0;
    if (barMode === 'stacked') {
      grouped.forEach((map) => {
        let sum = 0;
        map.forEach((val) => (sum += val));
        if (sum > max) max = sum;
      });
    } else {
      grouped.forEach((map) => map.forEach((val) => { if (val > max) max = val; }));
    }
    return max;
  }, [grouped, barMode]);

  const computedStepSize = useMemo(() => {
    if (stepSize && stepSize > 0) return stepSize;
    const rawStep = maxValue / (isMobile ? 4 : 6);
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
    const normalized = rawStep / magnitude;
    const niceStep = normalized < 1.5 ? 1 : normalized < 3.5 ? 2 : normalized < 7.5 ? 5 : 10;
    return niceStep * magnitude || 1;
  }, [maxValue, stepSize, isMobile]);

  const tickDecimals = useMemo(() => getDecimalPlaces(computedStepSize), [computedStepSize]);

  // Шкала масштабируется до верхней границы сетки — верхний тик совпадает с верхом графика.
  const yMax = Math.max(computedStepSize, Math.ceil(maxValue / computedStepSize) * computedStepSize);

  const effectiveStep = Math.min(Math.max(groupGap, 0), 0.8);
  const rightMargin = isMobile ? 16 : 30;

  const maxLabelLen = useMemo(() => labels.reduce((m, l) => Math.max(m, l.length), 0), [labels]);

  const baseLeftMargin = useMemo(() => {
    const base = isMobile ? 40 : 60;
    if (!showYAxis) return base;
    const maxStr = String(roundTo(yMax, tickDecimals));
    const textWidth = maxStr.length * effectiveAxisFontSize * 0.6;
    const yLabelWidth = yAxisLabel && !isMobile ? effectiveAxisFontSize * 1.2 : 0;
    return Math.max(base, textWidth + yLabelWidth + 16);
  }, [showYAxis, yMax, tickDecimals, effectiveAxisFontSize, yAxisLabel, isMobile]);

  // Первый проход: решаем, нужен ли наклон подписей, при базовом левом отступе.
  const preChartWidth = Math.max(40, effectiveWidth - baseLeftMargin - rightMargin);
  const preGroupWidth = preChartWidth / Math.max(labels.length, 1);

  const autoRotateXLabels = useMemo(() => {
    if (!showXAxis || labels.length === 0) return false;
    return maxLabelLen * effectiveAxisFontSize * 0.6 > preGroupWidth * 0.9;
  }, [showXAxis, labels.length, maxLabelLen, effectiveAxisFontSize, preGroupWidth]);

  // Наклонная подпись не должна съедать больше 36% высоты — длиннее усекаем.
  const maxRotatedChars = autoRotateXLabels
    ? Math.max(6, Math.floor((effectiveHeight * 0.36) / (effectiveAxisFontSize * 0.6 * Math.SQRT1_2)))
    : Number.POSITIVE_INFINITY;
  const shownLabelLen = Math.min(maxLabelLen, maxRotatedChars);
  const rotatedLabelPx = shownLabelLen * effectiveAxisFontSize * 0.6;
  const rotatedDrop = autoRotateXLabels ? rotatedLabelPx * Math.SQRT1_2 : 0;
  const rotatedOffsetY = autoRotateXLabels ? Math.round(effectiveAxisFontSize * 0.6) + 6 : 0;
  const firstGroupRightRatio = barMode === 'stacked' ? 0.85 : 1 - effectiveStep / 2;

  // Второй проход: расширяем отступы так, чтобы наклонный текст не обрезался.
  const leftMargin = Math.max(
    baseLeftMargin,
    autoRotateXLabels
      ? rotatedDrop + effectiveAxisFontSize * 0.35 + 8 - firstGroupRightRatio * preGroupWidth
      : 0,
  );
  const chartWidth = Math.max(40, effectiveWidth - leftMargin - rightMargin);
  const groupWidth = chartWidth / Math.max(labels.length, 1);
  const axisTitleSpace = xAxisLabel && !isMobile ? effectiveAxisFontSize + 14 : 0;
  const bottomMargin = autoRotateXLabels
    ? Math.max(
      isMobile ? 44 : 50,
      rotatedOffsetY + rotatedDrop + effectiveAxisFontSize * 0.35 + 10 + axisTitleSpace,
    )
    : (isMobile ? 44 : 50);

  // Запас сверху под вынесенные наружу подписи (в т.ч. у самого высокого бара).
  const needsOutsideRoom = showValues && (valuesOutside || (barMode === 'stacked' && showStackTotals));
  const outsideReserve = needsOutsideRoom ? Math.round(effectiveValuesFontSize * 0.95) + 6 : 0;

  const margin = {
    top: (isMobile ? 16 : 20) + outsideReserve,
    right: rightMargin,
    bottom: bottomMargin,
    left: leftMargin,
  };
  const chartHeight = Math.max(40, effectiveHeight - margin.top - margin.bottom);

  /** Геометрия баров группы: общий зазор и правый край — для привязки подписей. */
  const groupBarGeom = (labelIndex: number): { x: number; w: number } => {
    const xGroup = margin.left + labelIndex * groupWidth;
    if (barMode === 'stacked') {
      return { x: xGroup + groupWidth * 0.15, w: groupWidth * 0.7 };
    }
    const totalBarArea = groupWidth * (1 - effectiveStep);
    return { x: xGroup + (groupWidth - totalBarArea) / 2, w: totalBarArea };
  };

  const setActive = useCallback((series: string | null, item: HistogramDataItem | null) => {
    setActiveSeries(series);
    onBarHover?.(item);
  }, [onBarHover]);

  useDismissOnOutsideTap(dismissOnOutsideTap, () => setActive(null, null), '[data-histogram-interactive]');

  const handleRectPointerDown = useCallback((e: React.PointerEvent<SVGRectElement>) => {
    if (e.pointerType === 'mouse') return;
    e.stopPropagation();
    const series = e.currentTarget.dataset.series;
    const itemKey = e.currentTarget.dataset.itemKey;
    if (!series) return;
    setActive(series, itemKey ? dataMap.get(itemKey) ?? null : null);
  }, [dataMap, setActive]);

  const handleRectPointerEnter = useCallback((e: React.PointerEvent<SVGRectElement>) => {
    if (e.pointerType === 'touch') return;
    const series = e.currentTarget.dataset.series;
    const itemKey = e.currentTarget.dataset.itemKey;
    if (!series) return;
    setActive(series, itemKey ? dataMap.get(itemKey) ?? null : null);
  }, [dataMap, setActive]);

  const handleRectPointerLeave = useCallback((e: React.PointerEvent<SVGRectElement>) => {
    if (e.pointerType === 'touch') return;
    setActive(null, null);
  }, [setActive]);

  const handleRectClick = useCallback((e: React.MouseEvent<SVGRectElement>) => {
    if (!onBarClick) return;
    const itemKey = e.currentTarget.dataset.itemKey;
    onBarClick(itemKey ? dataMap.get(itemKey) ?? null : null);
  }, [dataMap, onBarClick]);

  /**
   * Подпись ВНУТРИ бара: подбираем ориентацию и кегль под площадь бара.
   * Горизонталь приоритетна, пока почти не уступает лучшему варианту.
   * null — внутрь не помещается читаемым кеглем (тогда работает вынос наружу).
   */
  const renderValueLabel = (
    value: number, barX: number, barY: number, barW: number, barH: number,
    key: string, color: string,
  ): React.ReactNode => {
    if (!showValues || barH <= 0 || barW <= 0) return null;
    const text = valueText(value);
    if (!text) return null;

    const len = Math.max(1, text.length);
    const PAD = 3;
    const fit = (along: number, across: number) =>
      Math.min(along / (len * CHAR_W), across / LINE_H);

    const cap = valuesAutoFit ? maxValueFontSize : effectiveValuesFontSize;
    const hFit = Math.min(fit(barW - PAD * 2, barH - PAD * 2), cap);
    const vFit = Math.min(fit(barH - PAD * 2, barW - PAD * 2), cap);
    const diagBox = Math.SQRT2 * (Math.min(barW, barH) - PAD * 2);
    const dFit = Math.min(diagBox / (len * CHAR_W + LINE_H), cap);

    let orientation: 'h' | 'v' | 'd' = 'h';
    let fontSize = hFit;
    const best = Math.max(hFit, vFit, dFit);
    if (hFit < best * 0.92) {
      if (vFit >= dFit) { orientation = 'v'; fontSize = vFit; }
      else { orientation = 'd'; fontSize = dFit; }
    }
    if (fontSize < minValueFontSize) return null;
    fontSize = Math.round(fontSize * 10) / 10;

    const cx = barX + barW / 2;
    const cy = barY + barH / 2;
    const lum = colorLuminance(color);
    const fill = lum === null ? '#ffffff' : lum > 0.4 ? '#0b0f17' : '#ffffff';
    const needOutline = lum === null;
    const transform = orientation === 'v' ? `rotate(-90 ${cx} ${cy})`
      : orientation === 'd' ? `rotate(-45 ${cx} ${cy})`
        : undefined;

    return (
      <text key={key} x={cx} y={cy}
        textAnchor="middle" dominantBaseline="central" transform={transform}
        fill={fill} fontSize={fontSize} fontWeight={700} pointerEvents="none"
        stroke={needOutline ? 'rgba(0,0,0,0.55)' : undefined}
        strokeWidth={needOutline ? Math.max(1.2, fontSize * 0.14) : undefined}
        strokeLinejoin="round"
        paintOrder={needOutline ? 'stroke' : undefined}
        style={{ userSelect: 'none', fontVariantNumeric: 'tabular-nums' }}>
        {text}
      </text>
    );
  };

  /**
   * Подпись СНАРУЖИ — над верхней гранью бара (низкие/узкие бары, сумма стека).
   * Ширина ограничена шагом бара: соседние подписи не накладываются.
   * Если по ширине не влезает — текст встаёт вертикально вверх от бара.
   * Ореол цвета фона keeps подпись читаемой поверх сетки.
   */
  const renderOutsideLabel = (
    text: string, centerX: number, barTop: number, slotWidth: number,
    key: string, force = false,
  ): React.ReactNode => {
    if ((!valuesOutside && !force) || !text) return null;
    const GAP = 4;
    const roomAbove = barTop - GAP - margin.top;
    if (roomAbove < minValueFontSize || slotWidth <= 3) return null;

    const len = Math.max(1, text.length);
    const cap = valuesAutoFit ? maxValueFontSize : effectiveValuesFontSize;
    const avail = slotWidth - 2;
    const hFit = Math.min(avail / (len * CHAR_W), roomAbove / LINE_H, cap);
    const vFit = Math.min(roomAbove / (len * CHAR_W), avail / LINE_H, cap);

    let vertical = false;
    let size = hFit;
    if (hFit < Math.max(hFit, vFit) * 0.92) { vertical = true; size = vFit; }
    if (size < minValueFontSize) return null;
    size = Math.round(size * 10) / 10;

    const y = barTop - GAP;
    return (
      <text key={key} x={centerX} y={y}
        textAnchor={vertical ? 'start' : 'middle'}
        dominantBaseline={vertical ? 'central' : 'alphabetic'}
        transform={vertical ? `rotate(-90 ${centerX} ${y})` : undefined}
        fill={theme.text} fontSize={size} fontWeight={700} pointerEvents="none"
        stroke={theme.bgSurface} strokeWidth={Math.max(2, size * 0.2)}
        strokeLinejoin="round" paintOrder="stroke"
        style={{ userSelect: 'none', fontVariantNumeric: 'tabular-nums' }}>
        {text}
      </text>
    );
  };

  const renderBar = (label: string, series: string, value: number, x: number, y: number, w: number, h: number) => {
    const isActive = activeSeries === series;
    const opacity = activeSeries !== null ? (isActive ? 1 : dimOpacity) : 1;
    const itemKey = `${label}::${series}`;
    return (
      <rect key={`${label}-${series}`} x={x} y={y} width={w} height={h}
        fill={colorMap.get(series)!} opacity={opacity}
        stroke={theme.bgSurface} strokeWidth={1} rx={2}
        data-histogram-interactive="true" data-series={series} data-item-key={itemKey}
        onPointerDown={handleRectPointerDown} onPointerEnter={handleRectPointerEnter}
        onPointerLeave={handleRectPointerLeave} onClick={handleRectClick}
        style={{
          transition: 'opacity 0.25s ease, filter 0.25s ease',
          cursor: onBarClick ? 'pointer' : 'default', touchAction: 'manipulation',
          filter: isActive ? 'brightness(1.1) drop-shadow(0 0 6px rgba(255,255,255,0.2))' : 'none',
        }}>
        <title>{`${label} · ${series}: ${valueText(value)}`}</title>
      </rect>
    );
  };

  const renderBars = () => {
    const bars: React.ReactNode[] = [];
    labels.forEach((label, labelIndex) => {
      const geom = groupBarGeom(labelIndex);
      const map = grouped.get(label)!;
      if (barMode === 'stacked') {
        const seriesForLabel = sortStackedSegments === 'none' ? seriesSet
          : [...seriesSet].sort((a, b) => {
            const va = map.get(a) || 0, vb = map.get(b) || 0;
            return sortStackedSegments === 'desc' ? vb - va : va - vb;
          });
        let yOffset = 0;
        seriesForLabel.forEach((series) => {
          const value = map.get(series) || 0;
          if (value === 0) return;
          const barHeight = (value / yMax) * chartHeight;
          const y = margin.top + chartHeight - ((yOffset + value) / yMax) * chartHeight;
          const color = colorMap.get(series)!;
          bars.push(renderBar(label, series, value, geom.x, y, geom.w, barHeight));
          // Тонкий сегмент не подписываем снаружи: там начинается соседний
          // сегмент. Значение доступно в <title> и через подсветку серии.
          const labelEl = renderValueLabel(value, geom.x, y, geom.w, barHeight, `${label}-${series}-val`, color);
          if (labelEl) bars.push(labelEl);
          yOffset += value;
        });
        if (showStackTotals && yOffset > 0) {
          const total = Math.round(yOffset * 1e6) / 1e6;
          const topY = margin.top + chartHeight - (total / yMax) * chartHeight;
          const totalEl = renderOutsideLabel(
            valueText(total), geom.x + geom.w / 2, topY, geom.w, `${label}-total`, true,
          );
          if (totalEl) bars.push(totalEl);
        }
      } else {
        const innerBarWidth = geom.w / Math.max(seriesSet.length, 1);
        seriesSet.forEach((series, seriesIndex) => {
          const value = map.get(series) || 0;
          if (value === 0) return;
          const barHeight = (value / yMax) * chartHeight;
          const x = geom.x + seriesIndex * innerBarWidth;
          const y = margin.top + chartHeight - barHeight;
          const color = colorMap.get(series)!;
          bars.push(renderBar(label, series, value, x, y, innerBarWidth, barHeight));
          const labelEl = renderValueLabel(value, x, y, innerBarWidth, barHeight, `${label}-${series}-val`, color);
          if (labelEl) {
            bars.push(labelEl);
          } else {
            const outsideEl = renderOutsideLabel(
              valueText(value), x + innerBarWidth / 2, y, innerBarWidth, `${label}-${series}-out`,
            );
            if (outsideEl) bars.push(outsideEl);
          }
        });
      }
    });
    return bars;
  };

  const renderXAxis = () => {
    if (!showXAxis) return null;
    const elements: React.ReactNode[] = [];
    const axisY = effectiveHeight - margin.bottom;
    const offsetY = autoRotateXLabels ? rotatedOffsetY : isMobile ? 16 : 20;

    labels.forEach((label, index) => {
      const geom = groupBarGeom(index);
      // Наклонная подпись заканчивается у ПРАВОГО края столбца (группы).
      const x = autoRotateXLabels
        ? geom.x + geom.w
        : margin.left + index * groupWidth + groupWidth / 2;
      const y = axisY + offsetY;
      const shown = label.length > maxRotatedChars
        ? `${label.slice(0, Math.max(1, maxRotatedChars - 1))}…`
        : label;

      elements.push(
        <text key={`x-${label}`} x={x} y={y}
          textAnchor={autoRotateXLabels ? 'end' : 'middle'}
          fill={theme.textMuted} fontSize={effectiveAxisFontSize}
          transform={autoRotateXLabels ? `rotate(-45 ${x} ${y})` : undefined}
          style={{ userSelect: 'none' }}>
          {shown !== label && <title>{label}</title>}
          {shown}
        </text>,
      );
      elements.push(
        <line key={`xline-${label}`}
          x1={margin.left + index * groupWidth} y1={margin.top}
          x2={margin.left + index * groupWidth} y2={axisY}
          stroke={theme.border} strokeWidth={0.5} strokeDasharray="4,4" />,
      );
    });

    elements.push(
      <line key="xline-last"
        x1={margin.left + labels.length * groupWidth} y1={margin.top}
        x2={margin.left + labels.length * groupWidth} y2={axisY}
        stroke={theme.border} strokeWidth={0.5} strokeDasharray="4,4" />,
    );

    elements.push(
      <line key="x-axis" x1={margin.left} y1={axisY}
        x2={effectiveWidth - margin.right} y2={axisY}
        stroke={theme.text} strokeWidth={1.5} />,
    );

    if (xAxisLabel && !isMobile) {
      elements.push(
        <text key="x-label" x={margin.left + chartWidth / 2} y={effectiveHeight - 6}
          textAnchor="middle" fill={theme.text} fontSize={effectiveAxisFontSize + 2} fontWeight="bold">
          {xAxisLabel}
        </text>,
      );
    }
    return elements;
  };

  const renderYAxis = () => {
    if (!showYAxis) return null;
    const elements: React.ReactNode[] = [];
    const tickCount = Math.max(0, Math.round(yMax / computedStepSize));
    for (let i = 0; i <= tickCount; i++) {
      const val = roundTo(i * computedStepSize, tickDecimals);
      const y = margin.top + chartHeight - (val / yMax) * chartHeight;
      elements.push(
        <text key={`y-${i}`} x={margin.left - 10} y={y + 4} textAnchor="end"
          fill={theme.textMuted} fontSize={effectiveAxisFontSize} style={{ userSelect: 'none' }}>
          {val}
        </text>,
      );
      elements.push(
        <line key={`yline-${i}`} x1={margin.left} y1={y} x2={effectiveWidth - margin.right} y2={y}
          stroke={theme.border} strokeWidth={0.5} strokeDasharray="4,4" />,
      );
    }
    elements.push(
      <line key="y-axis" x1={margin.left} y1={margin.top} x2={margin.left} y2={effectiveHeight - margin.bottom}
        stroke={theme.text} strokeWidth={1.5} />,
    );
    if (yAxisLabel && !isMobile) {
      elements.push(
        <text key="y-label" x={-margin.top - chartHeight / 2} y={effectiveAxisFontSize}
          transform="rotate(-90)" textAnchor="middle" fill={theme.text}
          fontSize={effectiveAxisFontSize + 2} fontWeight="bold">
          {yAxisLabel}
        </text>,
      );
    }
    return elements;
  };

  const renderLegend = () => {
    if (!showLegend) return null;
    return (
      <div style={{
        display: 'flex', justifyContent: 'center', gap: isMobile ? 8 : 16,
        padding: isMobile ? '6px 10px' : '8px 16px', flexWrap: 'wrap',
        background: theme.bgSurface, borderRadius: 6, marginBottom: 8,
        border: `1px solid ${theme.border}`, maxWidth: '100%', overflow: 'hidden',
      }}>
        {seriesSet.map((series) => {
          const isActive = activeSeries === series;
          const opacity = activeSeries !== null ? (isActive ? 1 : 0.5) : 1;
          const sampleItem = sampleBySeries.get(series) ?? null;
          return (
            <div key={series} data-histogram-interactive="true"
              onPointerDown={(e) => { if (e.pointerType === 'mouse') return; e.stopPropagation(); setActive(series, sampleItem); }}
              onPointerEnter={(e) => { if (e.pointerType === 'touch') return; setActive(series, sampleItem); }}
              onPointerLeave={(e) => { if (e.pointerType === 'touch') return; setActive(null, null); }}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer',
                padding: '4px 8px', borderRadius: 4,
                backgroundColor: isActive ? theme.navHoverBg : 'transparent',
                transition: 'background 0.2s, opacity 0.25s', opacity,
                touchAction: 'manipulation', maxWidth: '100%', minWidth: 0,
              }}>
              <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, backgroundColor: colorMap.get(series)!, flexShrink: 0 }} />
              <span style={{ fontSize: effectiveAxisFontSize, color: theme.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {series}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  if (!data || data.length === 0) {
    return <div style={{ padding: 20, textAlign: 'center', color: theme.textMuted }}>Нет данных</div>;
  }

  return (
    <div ref={containerRef} style={{ width: '100%', WebkitTapHighlightColor: 'transparent' }}>
      {renderLegend()}
      <svg width={effectiveWidth} height={effectiveHeight}
        style={{ display: 'block', margin: '0 auto', maxWidth: '100%', touchAction: 'manipulation' }}
        viewBox={`0 0 ${effectiveWidth} ${effectiveHeight}`} preserveAspectRatio="xMidYMid meet">
        <g>{renderYAxis()}{renderXAxis()}{renderBars()}</g>
      </svg>
    </div>
  );
}
// festive.tsx — новогодние украшения шапки.
//
// ИЗМЕНЕНИЕ: геометрия гирлянды теперь ПРОПОРЦИОНАЛЬНА высоте полосы.
// Раньше провод/лампы имели фиксированные координаты (cy=18, glow r=8),
// и при height=20–22 нижняя часть ламп обрезалась viewBox и блоком
// логотипа на странице входа. Теперь всё считается в долях высоты
// (низ свечения = 0.92h), ничего не выходит за полосу; zIndex поднят до 5,
// чтобы гирлянда гарантированно лежала поверх последующих siblings.
import { useRef, type CSSProperties } from 'react';
import { useResizeObserver, useStyleTag } from '../hooks';

const FESTIVE_CSS = `
.kbs-bulb { animation: kbsBulbBlink 1.8s ease-in-out infinite; }
@keyframes kbsBulbBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0.22; } }
@media (prefers-reduced-motion: reduce) { .kbs-bulb { animation: none; } }
`;

const BULB_COLORS = ['#ff5252', '#ffc94d', '#4dd2ff', '#7dff8a', '#ff6bd6'];

export interface GarlandProps {
  /** Высота полосы гирлянды, px. @default 26 */
  height?: number;
  /** Позиционирование задаёт родитель (absolute + top/bottom). */
  style?: CSSProperties;
}

/** Гирлянда: провисающий провод с мигающими разноцветными лампами. */
export function Garland({ height = 26, style }: GarlandProps) {
  useStyleTag('kbs-festive-css', FESTIVE_CSS);
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useResizeObserver(ref, 80);
  const w = Math.max(320, Math.round(width || 1200));
  const h = height;
  const segments = Math.max(3, Math.round(w / 95));
  const sw = w / segments;

  // Все координаты — доли высоты: низ свечения лампы = 0.92h.
  const wireTop = h * 0.10;
  const sag = h * 0.60;
  const midY = (wireTop + sag) / 2;      // середина квадратичного провисания
  const stemEnd = midY + h * 0.10;
  const bulbCy = stemEnd + h * 0.17;
  const bulbR = h * 0.16;
  const glowR = h * 0.30;
  const wireW = Math.max(1, h * 0.05);

  let wire = `M0 ${wireTop}`;
  for (let i = 0; i < segments; i++) {
    wire += ` Q ${(i + 0.5) * sw} ${sag} ${(i + 1) * sw} ${wireTop}`;
  }

  return (
    <div ref={ref} aria-hidden="true" style={{
      position: 'absolute', left: 0, right: 0, height: h,
      pointerEvents: 'none', userSelect: 'none', zIndex: 5, ...style,
    }}>
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <path d={wire} fill="none" stroke="rgba(30,40,30,0.55)" strokeWidth={wireW} />
        {Array.from({ length: segments }, (_, i) => {
          const x = (i + 0.5) * sw;
          const color = BULB_COLORS[i % BULB_COLORS.length];
          return (
            <g key={i} className="kbs-bulb" style={{
              animationDelay: `${(i % 5) * 0.27}s`,
              animationDuration: `${1.5 + (i % 4) * 0.35}s`,
            }}>
              <line x1={x} y1={midY} x2={x} y2={stemEnd}
                stroke="rgba(30,40,30,0.55)" strokeWidth={wireW * 0.85} />
              <circle cx={x} cy={bulbCy} r={glowR} fill={color} opacity={0.28} />
              <circle cx={x} cy={bulbCy} r={bulbR} fill={color} />
              <circle cx={x - bulbR * 0.3} cy={bulbCy - bulbR * 0.35} r={bulbR * 0.3}
                fill="rgba(255,255,255,0.85)" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export interface SantaHatProps {
  /** Размер шапки, px (подбирается под логотип). @default 26 */
  size?: number;
  style?: CSSProperties;
}

/** Шапка Деда Мороза: надевается на правый верхний угол логотипа. */
export function SantaHat({ size = 26, style }: SantaHatProps) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 64 64"
      style={{
        position: 'absolute', top: -size * 0.42, right: -size * 0.3,
        transform: 'rotate(18deg)', pointerEvents: 'none', userSelect: 'none',
        filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.35))', zIndex: 2, ...style,
      }}>
      <path d="M10 45 C12 22 30 8 50 12 C44 20 42 30 45 44 Z" fill="#d92f2f" />
      <path d="M10 45 C12 30 20 16 34 11 C24 20 20 32 22 45 Z" fill="#b71f1f" opacity="0.6" />
      <rect x="6" y="42" width="44" height="13" rx="6.5" fill="#fdfdfd" stroke="#dfe3ee" strokeWidth="1.5" />
      <circle cx="50" cy="12" r="7" fill="#ffffff" stroke="#e3e7f2" strokeWidth="1.5" />
    </svg>
  );
}

/** Иконка-палитра для кнопки «Оформление и тема». */
export function PaletteGlyph({ s = 16 }: { s?: number }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21a9 9 0 1 1 9-9c0 2.2-1.4 3.4-3 3.4h-2.2a2.4 2.4 0 0 0-1.8 4c.5.6.2 1.6-1 1.6Z" />
      <circle cx="7.6" cy="10.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="11" cy="7.3" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="15.6" cy="8.4" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}
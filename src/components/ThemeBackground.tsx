// ThemeBackground.tsx — анимированный фон страницы, свой для каждой темы.
//
// ИЗМЕНЕНИЯ (нижние сцены + fixes):
//  • light: снег СТАЛ ЗАМЕТНЫМ — ледяная сине-голубая палитра вместо белого
//    на белом, плотная обводка, тень, крупные кристаллы; внизу деревня:
//    дома с дымом из труб, снеговики, ели, фонарь, сугробы.
//  • dark: внизу планеты Солнечной системы (Меркурий…Нептун) с кольцами
//    Сатурна, полосами Юпитера, Луной у Земли, поясом астероидов и солнцем.
//  • vibrant: внизу эквалайзер, бары которого реагируют на КАЖДОЕ появление
//    круга (beat-волна расходится от случайной полосы), пиковые держатели.
//  • ocean: внизу киберпанк-скайлайн (два слоя, неон, антенны, рекламы,
//    летающий транспорт); хвосты импульсов теперь ПОСТЕПЕННО огибают
//    повороты (trail с интерполяцией), а не ломаются резко.
//  • forest: внизу тёмный лес из разных деревьев (ель/сосна/берёза/дуб),
//    три слоя глубины, туман, светлячки.
//  • beach: слева мужчина и женщина на шезлонгах со столиком и напитками,
//    ребёнок с воздушным змеем, замок из песка, мяч, краб; труба парохода
//    ПОЛНОСТЬЮ стоит на крыше каюты (исправлен «висящий» дымоход).
//
// Один canvas, один rAF, DPR ≤ 1.75, пауза в скрытой вкладке, статичный
// кадр при prefers-reduced-motion. pointer-events:none / user-select:none.
import { useEffect, useRef, type CSSProperties } from 'react';
import type { ThemeName } from '../themes/theme';
import { useDecor } from '../decor';
import { useThemeBackgroundScope } from '../themeBackgroundScope';

export const BACKGROUND_SCENE_LABELS: Record<ThemeName, string> = {
  light: 'Снегопад и деревня',
  dark: 'Звёзды и планеты',
  vibrant: 'Неон и эквалайзер',
  ocean: 'Кибер-город',
  forest: 'Листопад и лес',
  beach: 'Море и пляж',
};

type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];
interface Scene { frame: (c: Ctx, w: number, h: number, dt: number, t: number) => void }

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const rndi = (a: number, b: number) => Math.floor(rnd(a, b + 1));
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hexRgb = (hex: string): RGB => [
  parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16),
];
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
const lerpRgb = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

function sprite(size: number, draw: (c: Ctx, s: number) => void): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  const px = Math.max(2, Math.ceil(size * 2));
  cv.width = px; cv.height = px;
  const c = cv.getContext('2d')!;
  c.scale(2, 2);
  draw(c, size);
  return cv;
}

function layer(w: number, h: number, draw: (c: Ctx) => void): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  draw(cv.getContext('2d')!);
  return cv;
}

/** Дым: цикл из четырёх клубов, поднимающихся и сносящихся ветром. */
function smoke(c: Ctx, x: number, y: number, t: number, ph: number,
  drift: number, scale: number, col: string): void {
  for (let k = 0; k < 4; k++) {
    const age = (t * 0.45 + k * 0.25 + ph) % 1;
    c.globalAlpha = (1 - age) * 0.32;
    c.fillStyle = col;
    c.beginPath();
    c.arc(x + drift * age * 26 * scale, y - age * 30 * scale, (2.5 + age * 7) * scale, 0, TAU);
    c.fill();
  }
  c.globalAlpha = 1;
}

/* ───────────────────────── Снег + деревня (light) ───────────────────────── */
function snowScene(w: number, h: number): Scene {
  // Заметные снежинки: ледяной синий контур + тень на светлом фоне.
  const dot = (r: number) => sprite(r * 2 + 10, (c, s) => {
    const cx = s / 2;
    c.shadowColor = 'rgba(88,118,190,0.9)';
    c.shadowBlur = 5;
    c.beginPath(); c.arc(cx, cx, r, 0, TAU);
    c.fillStyle = '#f2f6ff'; c.fill();
    c.shadowBlur = 0;
    c.lineWidth = 1.1; c.strokeStyle = 'rgba(96,128,198,0.85)'; c.stroke();
    c.beginPath(); c.arc(cx - r * 0.3, cx - r * 0.3, r * 0.35, 0, TAU);
    c.fillStyle = 'rgba(255,255,255,0.95)'; c.fill();
  });
  const crystal = sprite(36, (c, s) => {
    const cx = s / 2;
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(88,120,192,0.95)'; c.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const x = Math.cos(a), y = Math.sin(a);
      c.beginPath(); c.moveTo(cx, cx); c.lineTo(cx + x * 13, cx + y * 13); c.stroke();
      c.beginPath();
      c.moveTo(cx + x * 7.5 - y * 3, cx + y * 7.5 + x * 3);
      c.lineTo(cx + x * 10.4, cx + y * 10.4);
      c.lineTo(cx + x * 7.5 + y * 3, cx + y * 7.5 - x * 3);
      c.stroke();
    }
    c.beginPath(); c.arc(cx, cx, 2.4, 0, TAU);
    c.fillStyle = '#ffffff'; c.fill();
    c.strokeStyle = 'rgba(88,120,192,0.9)'; c.lineWidth = 1; c.stroke();
  });
  const dots = [dot(1.6), dot(2.4), dot(3.2)];
  const n = clampN(Math.round((w * h) / 8500), 70, 210);
  const flakes = Array.from({ length: n }, () => {
    const r = rnd(1.3, 4.6);
    return {
      x: rnd(0, w), y: rnd(-h, h), r,
      speed: 12 + r * 13,
      amp: rnd(8, 30), freq: rnd(0.3, 0.9), phase: rnd(0, TAU),
      alpha: rnd(0.6, 1),
      img: r > 3.2 ? crystal : dots[Math.min(2, Math.floor((r - 1.3) / 0.95))],
    };
  });

  /* ── Деревня внизу: сугробы, дома, снеговики, ели, фонарь ── */
  const groundY = h * 0.90;
  const houses = [
    { f: 0.12, w: 74, h: 52, body: '#8a5a3a', roof: '#5b3a22', ph: rnd(0, 1) },
    { f: 0.34, w: 60, h: 44, body: '#b06a4a', roof: '#6e4028', ph: rnd(0, 1) },
    { f: 0.62, w: 82, h: 58, body: '#4a7a8a', roof: '#33565e', ph: rnd(0, 1) },
    { f: 0.86, w: 64, h: 46, body: '#9a6a42', roof: '#5b3a22', ph: rnd(0, 1) },
  ].map((d) => ({ ...d, x: w * d.f, y: groundY + 4 }));
  const windows: { x: number; y: number; w: number; h: number; ph: number }[] = [];
  const chimneys: { x: number; y: number; ph: number }[] = [];

  const base = layer(w, h, (c) => {
    // Сугробы.
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) c.lineTo(x, groundY + Math.sin(x * 0.012) * 5);
    c.lineTo(w, h); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(150,170,210,0.35)'; c.lineWidth = 1.4;
    c.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const y = groundY + 7 + Math.sin(x * 0.017 + 2) * 4;
      if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();

    // Ели с снегом.
    for (const f of [0.045, 0.47, 0.955]) {
      const x = w * f, by = groundY + 6, ht = rnd(46, 62);
      c.fillStyle = '#3f5a4b'; c.fillRect(x - 2, by - 8, 4, 8);
      c.fillStyle = '#2e5a44';
      for (let i = 0; i < 3; i++) {
        const ty = by - 8 - i * ht * 0.26, tw = ht * (0.55 - i * 0.13);
        c.beginPath(); c.moveTo(x - tw, ty); c.lineTo(x + tw, ty); c.lineTo(x, ty - ht * 0.34); c.closePath(); c.fill();
      }
      c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 3; c.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const ty = by - 8 - i * ht * 0.26, tw = ht * (0.55 - i * 0.13);
        c.beginPath(); c.moveTo(x - tw * 0.8, ty - 3); c.lineTo(x, ty - ht * 0.30); c.stroke();
      }
    }

    // Дома.
    for (const hs of houses) {
      const { x, y, w: hw, h: hh, body, roof } = hs;
      c.fillStyle = body; c.fillRect(x - hw / 2, y - hh, hw, hh);
      c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x - hw / 2, y - hh, hw * 0.18, hh);
      // Крыша + снежная шапка.
      c.fillStyle = roof;
      c.beginPath(); c.moveTo(x - hw / 2 - 7, y - hh); c.lineTo(x + hw / 2 + 7, y - hh); c.lineTo(x, y - hh - hw * 0.42); c.closePath(); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - hw / 2 - 4, y - hh - 1); c.lineTo(x, y - hh - hw * 0.40); c.lineTo(x + hw / 2 + 4, y - hh - 1); c.stroke();
      // Дверь.
      c.fillStyle = '#4a3220'; c.fillRect(x - 7, y - 20, 14, 20);
      c.fillStyle = '#ffd678'; c.beginPath(); c.arc(x + 4, y - 10, 1.4, 0, TAU); c.fill();
      // Труба (дым рисуется динамически).
      const chX = x + hw * 0.26, chTop = y - hh - hw * 0.30;
      c.fillStyle = '#7a4a32'; c.fillRect(chX - 5, chTop, 10, hw * 0.22);
      c.fillStyle = '#ffffff'; c.fillRect(chX - 6, chTop - 3, 12, 4);
      chimneys.push({ x: chX, y: chTop - 4, ph: hs.ph });
      // Окна (свечение динамическое).
      const winW = 13, winH = 12;
      windows.push({ x: x - hw * 0.30 - winW / 2, y: y - hh * 0.62, w: winW, h: winH, ph: hs.ph });
      if (hw > 66) windows.push({ x: x + hw * 0.28 - winW / 2, y: y - hh * 0.62, w: winW, h: winH, ph: hs.ph + 0.4 });
      c.strokeStyle = '#3a2a18'; c.lineWidth = 1.4;
      for (const wn of windows.slice(-2)) c.strokeRect(wn.x, wn.y, wn.w, wn.h);
    }

    // Снеговики.
    for (const f of [0.24, 0.52, 0.76]) {
      const x = w * f, by = groundY + 8;
      const scarf = pick(['#c0392b', '#2a6fb0', '#2f7d4f']);
      c.fillStyle = '#ffffff'; c.strokeStyle = 'rgba(120,145,200,0.6)'; c.lineWidth = 1.2;
      for (const [dy, r] of [[-9, 9], [-22, 6.5], [-31, 4.5]] as const) {
        c.beginPath(); c.arc(x, by + dy, r, 0, TAU); c.fill(); c.stroke();
      }
      c.fillStyle = '#2b2b33';
      c.beginPath(); c.arc(x - 1.6, by - 32, 0.9, 0, TAU); c.fill();
      c.beginPath(); c.arc(x + 1.6, by - 32, 0.9, 0, TAU); c.fill();
      c.beginPath(); c.arc(x, by - 20, 0.9, 0, TAU); c.fill();
      c.beginPath(); c.arc(x, by - 24, 0.9, 0, TAU); c.fill();
      c.fillStyle = '#e07a2f';
      c.beginPath(); c.moveTo(x, by - 30); c.lineTo(x + 7, by - 29); c.lineTo(x, by - 28.4); c.closePath(); c.fill();
      c.strokeStyle = '#5b3a22'; c.lineWidth = 1.6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - 6, by - 22); c.lineTo(x - 14, by - 28); c.stroke();
      c.beginPath(); c.moveTo(x + 6, by - 22); c.lineTo(x + 14, by - 27); c.stroke();
      c.fillStyle = scarf; c.fillRect(x - 5, by - 27.5, 10, 3);
      c.fillRect(x + 2, by - 25, 3, 7);
      c.fillStyle = '#7a8aa0';
      c.beginPath(); c.moveTo(x - 4.5, by - 34.5); c.lineTo(x + 4.5, by - 34.5); c.lineTo(x + 3, by - 40); c.lineTo(x - 3, by - 40); c.closePath(); c.fill();
    }

    // Фонарь.
    const lx = w * 0.56;
    c.strokeStyle = '#3a4258'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(lx, groundY + 8); c.lineTo(lx, groundY - 34); c.stroke();
    c.fillStyle = '#3a4258'; c.fillRect(lx - 5, groundY - 40, 10, 7);
  });

  return {
    frame(c, cw, ch, dt, t) {
      c.drawImage(base, 0, 0, cw, ch);
      // Тёплые окна с лёгким мерцанием.
      for (const wn of windows) {
        const a = 0.72 + 0.28 * Math.sin(t * 2.6 + wn.ph * 9);
        c.fillStyle = `rgba(255,205,110,${a.toFixed(3)})`;
        c.fillRect(wn.x, wn.y, wn.w, wn.h);
        c.strokeStyle = 'rgba(90,60,30,0.8)'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(wn.x + wn.w / 2, wn.y); c.lineTo(wn.x + wn.w / 2, wn.y + wn.h);
        c.moveTo(wn.x, wn.y + wn.h / 2); c.lineTo(wn.x + wn.w, wn.y + wn.h / 2); c.stroke();
      }
      // Дым из труб.
      for (const chm of chimneys) smoke(c, chm.x, chm.y, t, chm.ph, 0.7, 0.9, '#aeb6c4');
      // Свечение фонаря.
      const lx = cw * 0.56;
      const la = 0.5 + 0.2 * Math.sin(t * 1.8);
      const lg = c.createRadialGradient(lx, groundY - 36, 0, lx, groundY - 36, 26);
      lg.addColorStop(0, `rgba(255,214,120,${la.toFixed(3)})`);
      lg.addColorStop(1, 'rgba(255,214,120,0)');
      c.fillStyle = lg; c.fillRect(lx - 26, groundY - 62, 52, 52);
      // Снег поверх сцены.
      const wind = Math.sin(t * 0.12) * 10;
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.x += wind * dt;
        if (f.y > ch + 12) { f.y = -12; f.x = rnd(0, cw); }
        if (f.x > cw + 12) f.x = -12;
        if (f.x < -12) f.x = cw + 12;
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.amp;
        const s = f.r * 2 + 10;
        c.globalAlpha = f.alpha;
        c.drawImage(f.img, x - s / 2, f.y - s / 2, s, s);
      }
      c.globalAlpha = 1;
    },
  };
}

/* ───────────────────────── Звёзды + планеты (dark) ───────────────────────── */
function starsScene(w: number, h: number): Scene {
  const sc = clampN(Math.min(w / 1200, 1), 0.55, 1);

  function planetSprite(kind: string, r: number): { img: HTMLCanvasElement; size: number } {
    const pad = kind === 'saturn' ? r * 2.3 : 8;
    const size = r * 2 + pad;
    const img = sprite(size, (c, s) => {
      const cx = s / 2, cy = s / 2;
      const ring = (front: boolean) => {
        c.save(); c.translate(cx, cy); c.rotate(-0.35);
        c.strokeStyle = 'rgba(214,196,158,0.85)'; c.lineWidth = r * 0.30;
        c.beginPath(); c.ellipse(0, 0, r * 1.85, r * 0.6, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); c.stroke();
        c.strokeStyle = 'rgba(120,100,70,0.5)'; c.lineWidth = r * 0.08;
        c.beginPath(); c.ellipse(0, 0, r * 1.55, r * 0.5, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); c.stroke();
        c.restore();
      };
      if (kind === 'saturn') ring(false);
      const bases: Record<string, [string, string]> = {
        mercury: ['#b8b0a6', '#5c554c'], venus: ['#f4e3c0', '#a97e42'],
        earth: ['#3a80e0', '#123a8a'], mars: ['#e8926a', '#7e3018'],
        jupiter: ['#e8d3b0', '#9a6a42'], saturn: ['#ead9ae', '#b09058'],
        uranus: ['#bfeef2', '#3f96a6'], neptune: ['#5a8ef0', '#16297e'],
      };
      const [light, dark] = bases[kind];
      const g = c.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.1, cx, cy, r * 1.25);
      g.addColorStop(0, light); g.addColorStop(1, dark);
      c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fillStyle = g; c.fill();
      // Детали поверхности — внутри диска.
      c.save();
      c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.clip();
      if (kind === 'jupiter' || kind === 'saturn') {
        const bands = kind === 'jupiter'
          ? ['#d9b98c', '#c99a6b', '#e8d8c0', '#b9825a', '#d9b98c']
          : ['#e0c896', '#d4b87e', '#e6d4a8'];
        bands.forEach((col, i) => {
          c.fillStyle = col; c.globalAlpha = 0.75;
          const bh = (r * 2) / (bands.length + 1);
          c.fillRect(cx - r, cy - r + (i + 0.5) * bh, r * 2, bh * 0.62);
        });
        c.globalAlpha = 1;
        if (kind === 'jupiter') {
          c.fillStyle = '#c65b34';
          c.beginPath(); c.ellipse(cx + r * 0.35, cy + r * 0.32, r * 0.22, r * 0.13, 0, 0, TAU); c.fill();
        }
      } else if (kind === 'earth') {
        c.fillStyle = '#3f9e57';
        c.beginPath(); c.ellipse(cx - r * 0.3, cy - r * 0.2, r * 0.42, r * 0.3, 0.5, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(cx + r * 0.35, cy + r * 0.3, r * 0.3, r * 0.22, -0.4, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.55)';
        c.beginPath(); c.ellipse(cx + r * 0.1, cy - r * 0.45, r * 0.5, r * 0.14, 0.2, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(cx - r * 0.2, cy + r * 0.5, r * 0.45, r * 0.12, -0.15, 0, TAU); c.fill();
      } else if (kind === 'mars') {
        c.fillStyle = 'rgba(110,45,20,0.6)';
        c.beginPath(); c.ellipse(cx + r * 0.2, cy + r * 0.15, r * 0.4, r * 0.24, 0.3, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.85)';
        c.beginPath(); c.ellipse(cx, cy - r * 0.82, r * 0.4, r * 0.18, 0, 0, TAU); c.fill();
      } else if (kind === 'mercury') {
        c.fillStyle = 'rgba(70,64,56,0.55)';
        for (const [dx, dy, cr] of [[-0.3, -0.1, 0.18], [0.25, 0.3, 0.14], [0.1, -0.4, 0.1]] as const) {
          c.beginPath(); c.arc(cx + r * dx, cy + r * dy, r * cr, 0, TAU); c.fill();
        }
      } else if (kind === 'venus') {
        c.strokeStyle = 'rgba(255,240,210,0.5)'; c.lineWidth = r * 0.16;
        c.beginPath(); c.ellipse(cx, cy - r * 0.2, r * 0.8, r * 0.3, 0.15, 0, TAU); c.stroke();
        c.beginPath(); c.ellipse(cx, cy + r * 0.35, r * 0.7, r * 0.24, -0.1, 0, TAU); c.stroke();
      } else if (kind === 'neptune') {
        c.fillStyle = 'rgba(10,20,70,0.6)';
        c.beginPath(); c.ellipse(cx - r * 0.25, cy + r * 0.1, r * 0.3, r * 0.18, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = r * 0.1;
        c.beginPath(); c.ellipse(cx, cy - r * 0.4, r * 0.6, r * 0.16, 0.1, 0, TAU); c.stroke();
      }
      c.restore();
      // Терминатор: свет слева-сверху (со стороны солнца).
      const sh = c.createRadialGradient(cx - r * 0.45, cy - r * 0.45, r * 0.2, cx, cy, r * 1.35);
      sh.addColorStop(0, 'rgba(255,255,255,0.16)');
      sh.addColorStop(0.5, 'rgba(0,0,0,0)');
      sh.addColorStop(1, 'rgba(4,6,24,0.6)');
      c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fillStyle = sh; c.fill();
      if (kind === 'saturn') ring(true);
    });
    return { img, size };
  }

  const defs = [
    { f: 0.09, r: 5, kind: 'mercury' }, { f: 0.185, r: 9, kind: 'venus' },
    { f: 0.285, r: 10, kind: 'earth' }, { f: 0.385, r: 7, kind: 'mars' },
    { f: 0.52, r: 24, kind: 'jupiter' }, { f: 0.68, r: 20, kind: 'saturn' },
    { f: 0.825, r: 14, kind: 'uranus' }, { f: 0.93, r: 13, kind: 'neptune' },
  ].map((d, i) => {
    const r = d.r * sc;
    const { img, size } = planetSprite(d.kind, r);
    return {
      ...d, r, img, size,
      x: w * d.f,
      y: h - (r + 12) - Math.sin(d.f * Math.PI) * 24 * sc,
      ph: i * 0.8,
    };
  });
  const earth = defs[2];

  const nebula = layer(w, h, (c) => {
    const g1 = c.createRadialGradient(w * 0.25, h * 0.3, 0, w * 0.25, h * 0.3, w * 0.5);
    g1.addColorStop(0, 'rgba(108,138,255,0.06)'); g1.addColorStop(1, 'rgba(108,138,255,0)');
    c.fillStyle = g1; c.fillRect(0, 0, w, h);
    const g2 = c.createRadialGradient(w * 0.8, h * 0.7, 0, w * 0.8, h * 0.7, w * 0.45);
    g2.addColorStop(0, 'rgba(200,75,255,0.05)'); g2.addColorStop(1, 'rgba(200,75,255,0)');
    c.fillStyle = g2; c.fillRect(0, 0, w, h);
    // Солнце слева-снизу.
    const sg = c.createRadialGradient(-20, h - 30, 0, -20, h - 30, 150 * sc);
    sg.addColorStop(0, 'rgba(255,200,110,0.55)');
    sg.addColorStop(0.4, 'rgba(255,170,80,0.18)');
    sg.addColorStop(1, 'rgba(255,170,80,0)');
    c.fillStyle = sg; c.fillRect(0, h - 190 * sc, 240 * sc, 190 * sc);
    // Орбитальные дуги.
    c.strokeStyle = 'rgba(140,160,255,0.08)'; c.lineWidth = 1;
    for (const R of [1.30, 1.36, 1.42]) {
      c.beginPath(); c.ellipse(w / 2, h * 2.2, w * 0.75, h * R, 0, Math.PI * 1.28, Math.PI * 1.72); c.stroke();
    }
  });

  const big = sprite(36, (c, s) => {
    const cx = s / 2;
    const g = c.createRadialGradient(cx, cx, 0, cx, cx, 16);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.25, 'rgba(200,215,255,0.35)');
    g.addColorStop(1, 'rgba(200,215,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(230,240,255,0.8)'; c.lineWidth = 1; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx - 10, cx); c.lineTo(cx + 10, cx);
    c.moveTo(cx, cx - 10); c.lineTo(cx, cx + 10); c.stroke();
  });
  const colors = ['#dfe8ff', '#dfe8ff', '#dfe8ff', '#ffe9c4', '#bcd2ff'];
  const n = clampN(Math.round((w * h) / 6000), 90, 240);
  const stars = Array.from({ length: n }, () => ({
    x: rnd(0, w), y: rnd(0, h * 0.82), r: rnd(0.4, 1.7),
    a: rnd(0.2, 0.9), sp: rnd(0.5, 2.5), ph: rnd(0, TAU), col: pick(colors),
  }));
  const giants = Array.from({ length: clampN(Math.round(w / 160), 6, 14) }, () => ({
    x: rnd(0, w), y: rnd(0, h * 0.7), s: rnd(14, 26), sp: rnd(0.3, 0.9), ph: rnd(0, TAU),
  }));
  const asteroids = Array.from({ length: 6 }, () => ({
    x: rnd(w * 0.43, w * 0.475), y: h - rnd(18, 44) * sc,
    v: rnd(3, 7), r: rnd(0.7, 1.5),
  }));
  let shoot: { x: number; y: number; vx: number; vy: number; life: number; age: number } | null = null;
  let nextShoot = rnd(3, 8);

  return {
    frame(c, cw, ch, dt, t) {
      c.drawImage(nebula, 0, 0, cw, ch);
      for (const s of stars) {
        c.globalAlpha = s.a * (0.55 + 0.45 * Math.sin(t * s.sp + s.ph));
        c.fillStyle = s.col;
        c.beginPath(); c.arc(s.x, s.y, s.r, 0, TAU); c.fill();
      }
      for (const g of giants) {
        c.globalAlpha = 0.5 + 0.5 * Math.sin(t * g.sp + g.ph);
        c.drawImage(big, g.x - g.s / 2, g.y - g.s / 2, g.s, g.s);
      }
      c.globalAlpha = 1;
      nextShoot -= dt;
      if (!shoot && nextShoot <= 0) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        const sp = rnd(600, 900);
        const a = rnd(0.45, 0.7);
        shoot = { x: rnd(cw * 0.15, cw * 0.85), y: rnd(0, ch * 0.3), vx: Math.cos(a) * sp * dir, vy: Math.sin(a) * sp, life: rnd(0.7, 1.1), age: 0 };
        nextShoot = rnd(6, 14);
      }
      if (shoot) {
        shoot.age += dt;
        shoot.x += shoot.vx * dt; shoot.y += shoot.vy * dt;
        const k = 1 - shoot.age / shoot.life;
        if (k <= 0) shoot = null;
        else {
          const tx = shoot.x - shoot.vx * 0.14, ty = shoot.y - shoot.vy * 0.14;
          const grad = c.createLinearGradient(tx, ty, shoot.x, shoot.y);
          grad.addColorStop(0, 'rgba(220,235,255,0)');
          grad.addColorStop(1, `rgba(235,245,255,${(0.85 * k).toFixed(3)})`);
          c.strokeStyle = grad; c.lineWidth = 1.6; c.lineCap = 'round';
          c.beginPath(); c.moveTo(tx, ty); c.lineTo(shoot.x, shoot.y); c.stroke();
          c.fillStyle = `rgba(255,255,255,${k.toFixed(3)})`;
          c.beginPath(); c.arc(shoot.x, shoot.y, 1.6, 0, TAU); c.fill();
        }
      }
      // Астероиды между Марсом и Юпитером.
      c.fillStyle = 'rgba(170,160,150,0.6)';
      for (const a of asteroids) {
        a.x += a.v * dt;
        if (a.x > cw * 0.48) a.x = cw * 0.425;
        c.beginPath(); c.arc(a.x, a.y, a.r, 0, TAU); c.fill();
      }
      // Планеты с медленным «дыханием».
      const moonA = t * 0.7;
      const mx = earth.x + Math.cos(moonA) * (earth.r + 9 * sc);
      const my = earth.y + Math.sin(moonA) * (earth.r + 9 * sc) * 0.45;
      const moonBehind = Math.sin(moonA) < 0;
      const drawMoon = () => {
        c.fillStyle = '#b8b4ac';
        c.beginPath(); c.arc(mx, my, 2.4 * sc, 0, TAU); c.fill();
        c.fillStyle = 'rgba(40,40,60,0.4)';
        c.beginPath(); c.arc(mx + 0.8 * sc, my + 0.6 * sc, 1.5 * sc, 0, TAU); c.fill();
      };
      for (const p of defs) {
        const bob = Math.sin(t * 0.45 + p.ph) * 3 * sc;
        if (p.kind === 'earth' && moonBehind) drawMoon();
        c.drawImage(p.img, p.x - p.size / 2, p.y + bob - p.size / 2, p.size, p.size);
        if (p.kind === 'earth' && !moonBehind) drawMoon();
      }
    },
  };
}

/* ───────────────────────── Неоновые круги + эквалайзер (vibrant) ───────────────────────── */
function ripplesScene(w: number, h: number): Scene {
  const palette = ['#c84bff', '#e040fb', '#8b5cf6', '#00e5ff', '#ff6b9d', '#f59e0b'];
  interface Ring { x: number; y: number; dx: number; dy: number; r: number; gr: number; age: number; life: number; col: string; lw: number }

  const barN = clampN(Math.floor(w / 16), 24, 88);
  const barW = w / barN;
  const maxH = h * 0.16;
  const colA0 = hexRgb('#c84bff'), colA1 = hexRgb('#00e5ff');
  const colB0 = hexRgb('#e040fb'), colB1 = hexRgb('#ff6b9d');
  const bars = Array.from({ length: barN }, (_, i) => {
    const f = i / Math.max(1, barN - 1);
    return {
      ph: rnd(0, TAU), sp: rnd(1.1, 2.4), base: rnd(0.3, 0.75),
      a: lerpRgb(colA0, colA1, f), b: lerpRgb(colB0, colB1, f),
    };
  });
  const peaks = new Float32Array(barN);
  let beat = 0;
  let beatBand = 0;

  const spawn = (aged = 0): Ring => {
    const a = rnd(0, TAU);
    const sp = rnd(20, 70);
    return {
      x: rnd(0, w), y: rnd(0, h * 0.8),
      dx: Math.cos(a) * sp, dy: Math.sin(a) * sp,
      r: rnd(3, 8), gr: rnd(30, 90),
      age: aged, life: rnd(3, 6),
      col: pick(palette), lw: rnd(1.5, 3),
    };
  };
  const rings: Ring[] = Array.from({ length: 10 }, () => spawn(rnd(0, 2.5)));
  let timer = 0;

  return {
    frame(c, cw, ch, dt, t) {
      timer -= dt;
      if (timer <= 0 && rings.length < 42) {
        rings.push(spawn());
        timer = rnd(0.3, 0.62);
        // Каждый новый круг — «удар» музыки для эквалайзера.
        beat = 1;
        beatBand = rndi(0, barN - 1);
      }
      beat = Math.max(0, beat - dt * 1.9);

      c.globalCompositeOperation = 'lighter';
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.age += dt;
        r.r += r.gr * dt;
        r.x += r.dx * dt; r.y += r.dy * dt;
        const k = 1 - r.age / r.life;
        if (k <= 0 || r.r > Math.max(cw, ch) * 0.6) { rings.splice(i, 1); continue; }
        c.globalAlpha = k * 0.5;
        c.strokeStyle = r.col;
        c.lineWidth = r.lw;
        c.shadowColor = r.col; c.shadowBlur = 12;
        c.beginPath(); c.arc(r.x, r.y, r.r, 0, TAU); c.stroke();
        c.globalAlpha = k * 0.7;
        c.fillStyle = r.col;
        c.beginPath(); c.arc(r.x, r.y, 1.6, 0, TAU); c.fill();
      }
      c.shadowBlur = 0;

      // Эквалайзер: волна возбуждения расходится от полосы, попавшей в «бит».
      const spread = 6 + (1 - beat) * 34;
      for (let i = 0; i < barN; i++) {
        const b = bars[i];
        const wave = 0.5 + 0.5 * Math.sin(t * b.sp + b.ph);
        const boost = beat * Math.max(0, 1 - Math.abs(i - beatBand) / spread);
        const val = clampN(b.base * wave * (0.5 + 0.5 * beat) + boost * 0.9, 0.06, 1);
        const bh = maxH * val;
        const grad = c.createLinearGradient(0, ch, 0, ch - maxH);
        grad.addColorStop(0, rgba(b.a, 0.55));
        grad.addColorStop(1, rgba(b.b, 0.75));
        c.globalAlpha = 0.5;
        c.fillStyle = grad;
        c.fillRect(i * barW + 1, ch - bh, barW - 2, bh);
        peaks[i] = Math.max(peaks[i] - dt * maxH * 0.4, bh);
        c.globalAlpha = 0.85;
        c.fillStyle = rgba(b.b, 0.9);
        c.fillRect(i * barW + 1, ch - peaks[i] - 2, barW - 2, 2);
      }
      // Светящаяся базовая линия.
      const line = c.createLinearGradient(0, 0, cw, 0);
      line.addColorStop(0, 'rgba(200,75,255,0.5)');
      line.addColorStop(0.5, 'rgba(0,229,255,0.5)');
      line.addColorStop(1, 'rgba(255,107,157,0.5)');
      c.globalAlpha = 0.5;
      c.fillStyle = line;
      c.fillRect(0, ch - 2, cw, 2);

      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
    },
  };
}

/* ───────────────────────── Кибер-город + кометы (ocean) ─────────────────────────
   Импульсы больше не «точки с палкой-хвостом»: это кометы. Вдоль трассы
   строится лента, которая к концу сужается до нуля и растворяется, поверх
   неё — горячее ядро, вокруг — мягкое гало, а голова непрерывно сыплет
   искры, гаснущие в воздухе. Повороты лента огибает плавно (trail хранит
   углы, длина хвоста постоянна и интерполируется). */
function gridScene(w: number, h: number): Scene {
  const cell = 44;
  const compact = w < 760;
  const RUNNERS = compact ? 9 : 16;
  const SAMPLES = compact ? 14 : 22;
  const HEAD_W = compact ? 3.0 : 3.8;

  const grid = layer(w, h, (c) => {
    for (let x = 0; x <= w; x += cell) {
      c.strokeStyle = (x / cell) % 4 === 0 ? 'rgba(0,200,255,0.13)' : 'rgba(0,200,255,0.06)';
      c.beginPath(); c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, h); c.stroke();
    }
    for (let y = 0; y <= h; y += cell) {
      c.strokeStyle = (y / cell) % 4 === 0 ? 'rgba(0,200,255,0.13)' : 'rgba(0,200,255,0.06)';
      c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(w, y + 0.5); c.stroke();
    }
    const g = c.createRadialGradient(w / 2, h, 0, w / 2, h, h * 0.9);
    g.addColorStop(0, 'rgba(0,212,170,0.06)'); g.addColorStop(1, 'rgba(0,212,170,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });

  /* ── Скайлайн ── */
  const neon: RGB[] = [hexRgb('#00c8ff'), hexRgb('#ff2d95'), hexRgb('#00d4aa'), hexRgb('#ffb347')];
  const beacons: { x: number; y: number; ph: number }[] = [];
  const flick: { x: number; y: number; w: number; h: number; rgb: RGB; ph: number; sp: number }[] = [];
  const signs: { x: number; y: number; w: number; h: number; rgb: RGB; ph: number }[] = [];
  const ads: { x: number; y: number; w: number; h: number; rgb: RGB; ph: number }[] = [];

  const city = layer(w, h, (c) => {
    for (let x = -10; x < w;) {
      const bw = rnd(30, 56), bh = rnd(h * 0.08, h * 0.20);
      c.fillStyle = '#071527';
      c.fillRect(x, h - bh, bw, bh);
      c.strokeStyle = 'rgba(0,200,255,0.18)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x, h - bh + 0.5); c.lineTo(x + bw, h - bh + 0.5); c.stroke();
      c.fillStyle = 'rgba(120,200,255,0.12)';
      for (let wy = h - bh + 6; wy < h - 6; wy += 9)
        for (let wx = x + 4; wx < x + bw - 4; wx += 8)
          if (Math.random() < 0.18) c.fillRect(wx, wy, 3, 4);
      x += bw + rnd(2, 8);
    }
    for (let x = -20; x < w;) {
      const bw = rnd(44, 84), bh = rnd(h * 0.14, h * 0.34);
      const top = h - bh;
      c.fillStyle = pick(['#0a1f3a', '#081a30', '#0b2240']);
      c.fillRect(x, top, bw, bh);
      if (Math.random() < 0.4) {
        const nc = pick(neon);
        c.strokeStyle = rgba(nc, 0.55); c.lineWidth = 1.4;
        c.beginPath(); c.moveTo(x, top + 0.7); c.lineTo(x + bw, top + 0.7); c.stroke();
        c.beginPath(); c.moveTo(x + 0.7, top); c.lineTo(x + 0.7, top + rnd(10, 26)); c.stroke();
      }
      const cols = Math.floor((bw - 8) / 8), rows = Math.floor((bh - 10) / 11);
      for (let rI = 0; rI < rows; rI++) {
        for (let cI = 0; cI < cols; cI++) {
          if (Math.random() >= 0.34) continue;
          const wx = x + 5 + cI * 8, wy = top + 6 + rI * 11;
          const roll = Math.random();
          const rgb = roll < 0.7 ? hexRgb('#78dcff') : roll < 0.85 ? hexRgb('#ff3cb4') : hexRgb('#ffbe50');
          if (flick.length < 26 && Math.random() < 0.12) {
            flick.push({ x: wx, y: wy, w: 4, h: 5, rgb, ph: rnd(0, TAU), sp: rnd(0.6, 2.2) });
          } else {
            c.fillStyle = rgba(rgb, rnd(0.25, 0.8));
            c.fillRect(wx, wy, 4, 5);
          }
        }
      }
      if (Math.random() < 0.35) {
        const ax = x + bw * rnd(0.3, 0.7), ah = rnd(12, 26);
        c.strokeStyle = '#123a5e'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(ax, top); c.lineTo(ax, top - ah); c.stroke();
        beacons.push({ x: ax, y: top - ah, ph: rnd(0, TAU) });
      }
      if (Math.random() < 0.3) {
        const side = Math.random() < 0.5 ? x + 3 : x + bw - 7;
        signs.push({ x: side, y: top + rnd(6, 20), w: 4, h: rnd(18, 40), rgb: pick(neon), ph: rnd(0, TAU) });
      }
      if (Math.random() < 0.18 && bw > 50) {
        ads.push({ x: x + 5, y: top + rnd(8, 26), w: bw - 10, h: rnd(10, 16), rgb: pick(neon), ph: rnd(0, TAU) });
      }
      x += bw + rnd(4, 10);
    }
    const fog = c.createLinearGradient(0, h - h * 0.06, 0, h);
    fog.addColorStop(0, 'rgba(0,200,255,0)');
    fog.addColorStop(1, 'rgba(0,200,255,0.07)');
    c.fillStyle = fog; c.fillRect(0, h - h * 0.06, w, h * 0.06);
  });

  /* ── Кометы ── */
  const runColors = [hexRgb('#00c8ff'), hexRgb('#00d4aa'), hexRgb('#ff2d95'), hexRgb('#7df9ff')];
  const WHITE: RGB = [255, 255, 255];
  interface Pt { x: number; y: number; d: number }
  interface Runner {
    ax: 0 | 1; line: number; pos: number; dir: 1 | -1;
    speed: number; len: number; rgb: RGB; hot: RGB;
    trail: Pt[]; dist: number; cool: number; spark: number;
  }
  interface Spark { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; rgb: RGB }
  const sparks: Spark[] = [];
  const SPARK_MAX = compact ? 150 : 300;

  const coords = (r: Runner): [number, number] =>
    r.ax === 0 ? [r.pos, r.line * cell] : [r.line * cell, r.pos];

  const respawn = (): Runner => {
    const ax: 0 | 1 = Math.random() < 0.5 ? 0 : 1;
    const lines = Math.floor((ax === 0 ? h : w) / cell);
    const rgb = pick(runColors);
    const r: Runner = {
      ax, line: rndi(0, lines), pos: rnd(0, ax === 0 ? w : h),
      dir: Math.random() < 0.5 ? 1 : -1,
      speed: rnd(90, 220), len: rnd(95, 195),
      rgb, hot: lerpRgb(rgb, WHITE, 0.6),
      trail: [], dist: 0, cool: 0, spark: rnd(0, 0.06),
    };
    const [x, y] = coords(r);
    r.trail.push({ x, y, d: 0 });
    return r;
  };
  const runners = Array.from({ length: RUNNERS }, respawn);

  /** Ресемпл трассы от головы к хвосту через равные дуги. */
  const resample = (pts: Pt[], total: number): { x: number; y: number; s: number }[] => {
    const out: { x: number; y: number; s: number }[] = [];
    let i = pts.length - 1;
    let cx = pts[i].x, cy = pts[i].y;
    let remain = i > 0 ? Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) : 0;
    const step = total / SAMPLES;
    out.push({ x: cx, y: cy, s: 0 });
    for (let k = 1; k <= SAMPLES; k++) {
      let need = step;
      while (need > 1e-6 && i > 0) {
        if (remain <= 1e-6) {
          i--; cx = pts[i].x; cy = pts[i].y;
          remain = i > 0 ? Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) : 0;
          continue;
        }
        if (remain > need) {
          const b = pts[i - 1];
          const f = need / remain;
          cx += (b.x - cx) * f; cy += (b.y - cy) * f;
          remain -= need; need = 0;
        } else {
          need -= remain;
          i--; cx = pts[i].x; cy = pts[i].y;
          remain = i > 0 ? Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) : 0;
        }
      }
      if (i === 0 && need > 1e-6) break;
      out.push({ x: cx, y: cy, s: k / SAMPLES });
    }
    return out;
  };

  const drawComet = (c: Ctx, r: Runner) => {
    const pts = r.trail;
    if (pts.length < 2) return;
    const total = r.dist - pts[0].d;
    if (total < 3) return;
    const smp = resample(pts, total);
    if (smp.length < 2) return;

    // Нормали к трассе (центральная разность).
    const nx: number[] = [], ny: number[] = [];
    for (let k = 0; k < smp.length; k++) {
      const a = smp[Math.max(0, k - 1)], b = smp[Math.min(smp.length - 1, k + 1)];
      let dx = b.x - a.x, dy = b.y - a.y;
      const m = Math.hypot(dx, dy) || 1;
      dx /= m; dy /= m;
      nx.push(-dy); ny.push(dx);
    }
    const halfW = (s: number) => (HEAD_W / 2) * Math.pow(1 - s, 1.35) + 0.05;
    const alpha = (s: number) => 0.6 * Math.pow(1 - s, 1.75);

    c.globalCompositeOperation = 'lighter';
    // Мягкое гало вдоль всей трассы.
    c.strokeStyle = rgba(r.rgb, 0.055);
    c.lineWidth = HEAD_W * 3.4; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) c.lineTo(pts[k].x, pts[k].y);
    c.stroke();

    // Сужающаяся лента + горячее ядро.
    for (let k = 0; k < smp.length - 1; k++) {
      const p = smp[k], q = smp[k + 1];
      const sMid = (p.s + q.s) / 2;
      const a = alpha(sMid);
      if (a < 0.004) continue;
      const wp = halfW(p.s), wq = halfW(q.s);
      c.fillStyle = rgba(r.rgb, a);
      c.beginPath();
      c.moveTo(p.x + nx[k] * wp, p.y + ny[k] * wp);
      c.lineTo(q.x + nx[k + 1] * wq, q.y + ny[k + 1] * wq);
      c.lineTo(q.x - nx[k + 1] * wq, q.y - ny[k + 1] * wq);
      c.lineTo(p.x - nx[k] * wp, p.y - ny[k] * wp);
      c.closePath(); c.fill();

      const cp = wp * 0.42, cq = wq * 0.42;
      c.fillStyle = rgba(r.hot, a * 0.85);
      c.beginPath();
      c.moveTo(p.x + nx[k] * cp, p.y + ny[k] * cp);
      c.lineTo(q.x + nx[k + 1] * cq, q.y + ny[k + 1] * cq);
      c.lineTo(q.x - nx[k + 1] * cq, q.y - ny[k + 1] * cq);
      c.lineTo(p.x - nx[k] * cp, p.y - ny[k] * cp);
      c.closePath(); c.fill();
    }

    // Голова: bloom + раскалённое ядро.
    const head = smp[0];
    const g = c.createRadialGradient(head.x, head.y, 0, head.x, head.y, 10);
    g.addColorStop(0, rgba(r.hot, 0.85));
    g.addColorStop(0.3, rgba(r.rgb, 0.4));
    g.addColorStop(1, rgba(r.rgb, 0));
    c.fillStyle = g;
    c.beginPath(); c.arc(head.x, head.y, 10, 0, TAU); c.fill();
    c.fillStyle = rgba(r.hot, 0.95);
    c.beginPath(); c.arc(head.x, head.y, 1.7, 0, TAU); c.fill();
    c.globalCompositeOperation = 'source-over';
  };

  let vehicle: { x: number; y: number; v: number } | null = null;
  let nextVehicle = rnd(2, 5);

  return {
    frame(c, cw, ch, dt, t) {
      c.drawImage(grid, 0, 0, cw, ch);

      for (let i = 0; i < runners.length; i++) {
        const r = runners[i];
        const prev = r.pos;
        const move = r.speed * dt;
        r.pos += r.dir * move;
        r.dist += move;
        r.cool -= dt;
        const prevCell = Math.floor(prev / cell);
        const newCell = Math.floor(r.pos / cell);
        if (r.cool <= 0 && newCell !== prevCell && Math.random() < 0.22) {
          const boundary = (r.dir > 0 ? newCell : newCell + 1) * cell;
          r.pos = boundary;
          const [cx0, cy0] = coords(r);
          r.trail.push({ x: cx0, y: cy0, d: r.dist });
          const oldLine = r.line;
          r.ax = r.ax === 0 ? 1 : 0;
          r.line = Math.round(boundary / cell);
          r.pos = oldLine * cell;
          r.dir = Math.random() < 0.5 ? 1 : -1;
          r.cool = 0.6;
        }
        const [x, y] = coords(r);
        if (x < -r.len || x > cw + r.len || y < -r.len || y > ch + r.len) {
          runners[i] = respawn();
          continue;
        }
        const last = r.trail[r.trail.length - 1];
        const collinear = r.ax === 0 ? last.y === y : last.x === x;
        if (collinear) { last.x = x; last.y = y; last.d = r.dist; }
        else r.trail.push({ x, y, d: r.dist });
        while (r.trail.length > 1 && r.dist - r.trail[1].d >= r.len) r.trail.shift();
        if (r.trail.length > 1) {
          const p0 = r.trail[0], p1 = r.trail[1];
          const target = r.dist - r.len;
          if (p0.d < target && p1.d > p0.d) {
            const f = (target - p0.d) / (p1.d - p0.d);
            p0.x += (p1.x - p0.x) * f;
            p0.y += (p1.y - p0.y) * f;
            p0.d = target;
          }
        }

        // Искры из головы кометы.
        r.spark -= dt;
        if (r.spark <= 0) {
          r.spark = rnd(0.02, 0.07);
          const dx = r.ax === 0 ? r.dir : 0;
          const dy = r.ax === 1 ? r.dir : 0;
          const side = Math.random() < 0.5 ? 1 : -1;
          const spread = rnd(8, 30);
          sparks.push({
            x, y,
            vx: -dx * rnd(12, 46) + (-dy) * side * spread,
            vy: -dy * rnd(12, 46) + dx * side * spread,
            age: 0, life: rnd(0.35, 0.95), size: rnd(0.5, 1.6), rgb: r.rgb,
          });
          if (sparks.length > SPARK_MAX) sparks.shift();
        }

        drawComet(c, r);
      }

      // Затухающие искры.
      c.globalCompositeOperation = 'lighter';
      const damp = Math.exp(-3.2 * dt);
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += dt;
        if (s.age >= s.life) { sparks.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt;
        s.vx *= damp; s.vy *= damp;
        const k = 1 - s.age / s.life;
        c.fillStyle = rgba(s.rgb, 0.55 * k * k);
        c.beginPath(); c.arc(s.x, s.y, s.size * (0.35 + 0.65 * k), 0, TAU); c.fill();
      }
      c.globalCompositeOperation = 'source-over';

      // Город поверх комет.
      c.drawImage(city, 0, 0, cw, ch);
      for (const f of flick) {
        if (Math.sin(t * f.sp + f.ph) <= -0.35) continue;
        c.fillStyle = rgba(f.rgb, 0.35 + 0.45 * Math.abs(Math.sin(t * f.sp * 0.7 + f.ph)));
        c.fillRect(f.x, f.y, f.w, f.h);
      }
      for (const s of signs) {
        const a = 0.45 + 0.35 * Math.sin(t * 1.6 + s.ph);
        c.shadowColor = rgba(s.rgb, 1); c.shadowBlur = 8;
        c.fillStyle = rgba(s.rgb, a);
        c.fillRect(s.x, s.y, s.w, s.h);
        c.shadowBlur = 0;
      }
      for (const ad of ads) {
        const a = 0.14 + 0.1 * Math.sin(t * 2.2 + ad.ph);
        c.fillStyle = rgba(ad.rgb, a);
        c.fillRect(ad.x, ad.y, ad.w, ad.h);
        c.strokeStyle = rgba(ad.rgb, a + 0.25); c.lineWidth = 1;
        c.strokeRect(ad.x + 0.5, ad.y + 0.5, ad.w - 1, ad.h - 1);
      }
      for (const b of beacons) {
        const a = 0.25 + 0.75 * Math.max(0, Math.sin(t * 2 + b.ph));
        c.fillStyle = `rgba(255,59,92,${a.toFixed(3)})`;
        c.shadowColor = 'rgba(255,59,92,1)'; c.shadowBlur = 8 * a;
        c.beginPath(); c.arc(b.x, b.y, 2, 0, TAU); c.fill();
        c.shadowBlur = 0;
      }
      nextVehicle -= dt;
      if (!vehicle && nextVehicle <= 0) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        vehicle = { x: dir > 0 ? -30 : cw + 30, y: rnd(ch * 0.5, ch * 0.62), v: rnd(120, 220) * dir };
        nextVehicle = rnd(4, 9);
      }
      if (vehicle) {
        vehicle.x += vehicle.v * dt;
        const dir = vehicle.v > 0 ? 1 : -1;
        const tx = vehicle.x - dir * 16;
        const grad = c.createLinearGradient(tx, vehicle.y, vehicle.x, vehicle.y);
        grad.addColorStop(0, 'rgba(0,200,255,0)');
        grad.addColorStop(1, 'rgba(160,240,255,0.9)');
        c.strokeStyle = grad; c.lineWidth = 1.6; c.lineCap = 'round';
        c.beginPath(); c.moveTo(tx, vehicle.y); c.lineTo(vehicle.x, vehicle.y); c.stroke();
        c.fillStyle = '#ff3b5c';
        c.beginPath(); c.arc(vehicle.x - dir * 3, vehicle.y, 1.2, 0, TAU); c.fill();
        if (vehicle.x < -40 || vehicle.x > cw + 40) vehicle = null;
      }
    },
  };
}

/* ───────────────────────── Листопад + тёмный лес (forest) ───────────────────────── */
function leavesScene(w: number, h: number): Scene {
  const leafColors = ['#e8c05a', '#d98e32', '#b4652a', '#8fae3c', '#5cc98a', '#c96f2f'];
  const leafSprites = leafColors.map((col) => sprite(26, (c, s) => {
    const cx = s / 2;
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(cx, 2);
    c.bezierCurveTo(cx + 9, 6, cx + 9, 16, cx, s - 2);
    c.bezierCurveTo(cx - 9, 16, cx - 9, 6, cx, 2);
    c.fill();
    c.strokeStyle = 'rgba(40,30,10,0.35)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(cx, 3); c.lineTo(cx, s - 3); c.stroke();
  }));

  /* ── Лес: три слоя глубины, разные породы деревьев ── */
  function tree(c: Ctx, x: number, baseY: number, ht: number, type: string, col: string): void {
    if (type === 'spruce') {
      c.fillStyle = '#050b07'; c.fillRect(x - ht * 0.04, baseY - ht * 0.12, ht * 0.08, ht * 0.12);
      c.fillStyle = col;
      for (let i = 0; i < 4; i++) {
        const ty = baseY - ht * 0.10 - i * ht * 0.22;
        const tw = ht * (0.34 - i * 0.065);
        c.beginPath(); c.moveTo(x - tw, ty); c.lineTo(x + tw, ty); c.lineTo(x, ty - ht * 0.30); c.closePath(); c.fill();
      }
    } else if (type === 'pine') {
      c.fillStyle = '#050b07'; c.fillRect(x - ht * 0.045, baseY - ht * 0.55, ht * 0.09, ht * 0.55);
      c.fillStyle = col;
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.ellipse(x, baseY - ht * (0.55 + i * 0.16), ht * (0.26 - i * 0.06), ht * 0.12, 0, 0, TAU);
        c.fill();
      }
    } else if (type === 'birch') {
      c.fillStyle = '#cfd8cf'; c.fillRect(x - ht * 0.035, baseY - ht * 0.62, ht * 0.07, ht * 0.62);
      c.fillStyle = '#2a332c';
      for (let i = 0; i < 5; i++) c.fillRect(x - ht * 0.035, baseY - ht * (0.1 + i * 0.11), ht * 0.045, ht * 0.02);
      c.fillStyle = col;
      c.beginPath(); c.arc(x - ht * 0.12, baseY - ht * 0.68, ht * 0.16, 0, TAU); c.fill();
      c.beginPath(); c.arc(x + ht * 0.10, baseY - ht * 0.74, ht * 0.18, 0, TAU); c.fill();
      c.beginPath(); c.arc(x, baseY - ht * 0.86, ht * 0.15, 0, TAU); c.fill();
    } else { // oak
      c.fillStyle = '#050b07'; c.fillRect(x - ht * 0.06, baseY - ht * 0.45, ht * 0.12, ht * 0.45);
      c.fillStyle = col;
      c.beginPath(); c.arc(x, baseY - ht * 0.62, ht * 0.26, 0, TAU); c.fill();
      c.beginPath(); c.arc(x - ht * 0.2, baseY - ht * 0.52, ht * 0.18, 0, TAU); c.fill();
      c.beginPath(); c.arc(x + ht * 0.2, baseY - ht * 0.54, ht * 0.19, 0, TAU); c.fill();
    }
  }
  const far = layer(w, h, (c) => {
    for (let x = -10; x < w + 20; x += rnd(20, 34))
      tree(c, x, h, rnd(h * 0.10, h * 0.16), 'spruce', '#0e241b');
  });
  const mid = layer(w, h, (c) => {
    for (let x = -16; x < w + 24; x += rnd(32, 52))
      tree(c, x, h, rnd(h * 0.14, h * 0.22), pick(['spruce', 'pine']), '#0a1c14');
    const mist = c.createLinearGradient(0, h - h * 0.12, 0, h);
    mist.addColorStop(0, 'rgba(140,190,160,0)');
    mist.addColorStop(1, 'rgba(140,190,160,0.07)');
    c.fillStyle = mist; c.fillRect(0, h - h * 0.12, w, h * 0.12);
  });
  const near = layer(w, h, (c) => {
    c.fillStyle = '#050b07'; c.fillRect(0, h - 6, w, 6);
    for (let x = -24; x < w + 32; x += rnd(56, 92)) {
      const type = pick(['spruce', 'pine', 'birch', 'oak']);
      const ht = rnd(h * 0.20, h * 0.30);
      tree(c, x, h, ht, type, '#0d241a');
      // Лунный рим-лайт на кронах ближнего слоя.
      c.strokeStyle = 'rgba(127,224,166,0.16)'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(x, h - ht * 0.78, ht * 0.2, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    }
  });
  const flyGlow = sprite(20, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(210,255,170,0.95)');
    g.addColorStop(0.35, 'rgba(160,240,140,0.4)');
    g.addColorStop(1, 'rgba(160,240,140,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
  });
  const fireflies = Array.from({ length: 12 }, () => ({
    bx: rnd(0, w), by: rnd(h * 0.72, h * 0.94),
    rx: rnd(10, 40), ry: rnd(6, 18),
    sp: rnd(0.2, 0.6), ph: rnd(0, TAU), pulse: rnd(1, 2.5), s: rnd(6, 10),
  }));

  const n = clampN(Math.round((w * h) / 15000), 24, 64);
  const leaves = Array.from({ length: n }, () => {
    const sc = rnd(0.5, 1.3);
    return {
      x: rnd(0, w), y: rnd(-h, h), sc,
      vy: (18 + rnd(0, 27)) * sc,
      amp: rnd(20, 60), freq: rnd(0.4, 1.2), ph: rnd(0, TAU),
      rot: rnd(0, TAU), vr: rnd(-1.6, 1.6),
      fl: rnd(1.5, 3.5), flPh: rnd(0, TAU),
      img: pick(leafSprites), alpha: rnd(0.55, 0.95),
    };
  });

  return {
    frame(c, cw, ch, dt, t) {
      c.drawImage(far, 0, 0, cw, ch);
      c.drawImage(mid, 0, 0, cw, ch);
      c.drawImage(near, Math.sin(t * 0.18) * 2, 0, cw, ch);
      const wind = Math.sin(t * 0.1) * 14 + 6;
      for (const l of leaves) {
        l.y += l.vy * dt;
        l.x += wind * dt;
        l.rot += l.vr * dt;
        if (l.y > ch + 24) { l.y = -24; l.x = rnd(0, cw); }
        if (l.x > cw + 24) l.x = -24;
        const x = l.x + Math.sin(t * l.freq + l.ph) * l.amp;
        const s = 26 * l.sc;
        const flutter = 0.45 + 0.55 * Math.abs(Math.sin(t * l.fl + l.flPh));
        c.save();
        c.globalAlpha = l.alpha;
        c.translate(x, l.y);
        c.rotate(l.rot);
        c.scale(flutter, 1);
        c.drawImage(l.img, -s / 2, -s / 2, s, s);
        c.restore();
      }
      for (const f of fireflies) {
        const x = f.bx + Math.sin(t * f.sp + f.ph) * f.rx;
        const y = f.by + Math.cos(t * f.sp * 0.8 + f.ph) * f.ry;
        const a = 0.2 + 0.8 * Math.pow(Math.max(0, Math.sin(t * f.pulse + f.ph)), 2);
        c.globalAlpha = a;
        c.drawImage(flyGlow, x - f.s / 2, y - f.s / 2, f.s, f.s);
      }
      c.globalAlpha = 1;
    },
  };
}

/* ───────────────────────── Море и пляж (beach) ───────────────────────── */
function beachScene(w: number, h: number): Scene {
  const horizon = h * 0.56;
  const sandY = h * 0.84;
  const seaH = sandY - horizon;
  const beachH = h - sandY;
  const k = clampN(w / 1200, 0.6, 1);

  const base = layer(w, h, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#fbf3e2'); sky.addColorStop(1, '#bfe3ef');
    c.fillStyle = sky; c.fillRect(0, 0, w, horizon);
    const sunX = w * 0.78, sunY = h * 0.16;
    const sun = c.createRadialGradient(sunX, sunY, 0, sunX, sunY, 90);
    sun.addColorStop(0, 'rgba(255,214,120,0.95)');
    sun.addColorStop(0.25, 'rgba(255,200,90,0.5)');
    sun.addColorStop(1, 'rgba(255,200,90,0)');
    c.fillStyle = sun; c.fillRect(sunX - 90, sunY - 90, 180, 180);
    c.fillStyle = '#ffd678';
    c.beginPath(); c.arc(sunX, sunY, 22, 0, TAU); c.fill();
    const sea = c.createLinearGradient(0, horizon, 0, sandY);
    sea.addColorStop(0, '#8fd8dc'); sea.addColorStop(0.5, '#2a93b5'); sea.addColorStop(1, '#136f96');
    c.fillStyle = sea; c.fillRect(0, horizon, w, seaH);
    const sand = c.createLinearGradient(0, sandY, 0, h);
    sand.addColorStop(0, '#f3e2bd'); sand.addColorStop(1, '#e9cf9d');
    c.fillStyle = sand; c.fillRect(0, sandY, w, beachH);
  });

  const cloud = sprite(90, (c) => {
    c.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [x, y, r] of [[25, 28, 14], [45, 22, 18], [65, 28, 13]] as const) {
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    }
  });
  const clouds = Array.from({ length: 3 }, (_, i) => ({
    x: rnd(0, w), y: h * (0.08 + i * 0.09), s: rnd(0.7, 1.3), v: rnd(6, 12),
  }));
  const sparkles = Array.from({ length: 24 }, () => ({
    x: rnd(0, w), y: rnd(horizon + 8, sandY - 8), ph: rnd(0, TAU),
  }));

  interface Ship { kind: 'sail' | 'steam'; x: number; y: number; s: number; v: number; ph: number }
  const ships: Ship[] = [
    { kind: 'sail', x: w * 0.2, y: horizon + 10, s: 0.5, v: 12, ph: rnd(0, TAU) },
    { kind: 'sail', x: w * 0.7, y: horizon + seaH * 0.42, s: 0.8, v: -20, ph: rnd(0, TAU) },
    { kind: 'steam', x: w * 0.45, y: horizon + seaH * 0.74, s: 1.1, v: 28, ph: rnd(0, TAU) },
  ];
  const gulls = [
    { x: rnd(0, w), y: h * 0.2, v: 26, ph: rnd(0, TAU) },
    { x: rnd(0, w), y: h * 0.3, v: -20, ph: rnd(0, TAU) },
  ];

  // Реквизит: зонтик справа, пара на шезлонгах слева, замок, мяч, краб, змей.
  const ux = w * 0.80, uy = sandY + beachH * 0.50;
  const starX = w * 0.60, starY = sandY + beachH * 0.60;
  const castleX = w * 0.47, castleY = sandY + beachH * 0.62;
  const loungerY = sandY + beachH * 0.52;

  function drawSail(c: Ctx) {
    c.fillStyle = '#7a4a22';
    c.beginPath(); c.moveTo(-22, 0); c.lineTo(22, 0); c.lineTo(14, 10); c.lineTo(-14, 10); c.closePath(); c.fill();
    c.strokeStyle = '#5b3a1a'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -30); c.stroke();
    c.fillStyle = '#fdfdf4';
    c.beginPath(); c.moveTo(2, -28); c.lineTo(2, -4); c.lineTo(20, -4); c.closePath(); c.fill();
    c.fillStyle = '#f4efe0';
    c.beginPath(); c.moveTo(-2, -26); c.lineTo(-2, -4); c.lineTo(-16, -4); c.closePath(); c.fill();
    c.fillStyle = '#c0392b';
    c.beginPath(); c.moveTo(0, -30); c.lineTo(8, -27); c.lineTo(0, -24); c.closePath(); c.fill();
  }
  function drawSteamer(c: Ctx, t: number, ph: number, dir: number) {
    // Дым из трубы (труба стоит на крыше каюты).
    smoke(c, 4.5, -29, t, ph, -dir, 1, '#cfd8dc');
    c.fillStyle = '#33475c';
    c.beginPath(); c.moveTo(-34, 0); c.lineTo(34, 0); c.lineTo(26, 12); c.lineTo(-26, 12); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-32, 2); c.lineTo(32, 2); c.stroke();
    // Каюта: x -18…12, крыша на y=-12.
    c.fillStyle = '#f2f4f6'; c.fillRect(-18, -12, 30, 12);
    c.fillStyle = '#33475c';
    for (let i = 0; i < 4; i++) c.fillRect(-14 + i * 7, -8, 4, 4);
    // Труба ПОЛНОСТЬЮ на крыше каюты: x 0…9, низ y=-12 = крыша.
    c.fillStyle = '#c0392b'; c.fillRect(0, -26, 9, 14);
    c.fillStyle = '#22303e'; c.fillRect(0, -29, 9, 3);
  }
  function drawUmbrella(c: Ctx) {
    c.save();
    c.translate(ux, uy); c.rotate(-0.12);
    c.fillStyle = 'rgba(120,90,40,0.18)';
    c.beginPath(); c.ellipse(6, 6, 30, 6, 0, 0, TAU); c.fill();
    c.strokeStyle = '#8a5a2b'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(0, -32); c.lineTo(0, 4); c.stroke();
    for (let i = 0; i < 6; i++) {
      const a0 = Math.PI + (i * Math.PI) / 6;
      c.fillStyle = i % 2 === 0 ? '#c0392b' : '#fffaf0';
      c.beginPath(); c.moveTo(0, -32);
      c.arc(0, -32, 26, a0, a0 + Math.PI / 6);
      c.closePath(); c.fill();
    }
    c.fillStyle = '#8a5a2b';
    c.beginPath(); c.arc(0, -58, 2.4, 0, TAU); c.fill();
    c.restore();
    c.save();
    c.translate(ux - 46, uy + 4); c.rotate(0.08);
    c.fillStyle = '#fffaf0'; c.fillRect(-17, -9, 34, 18);
    c.fillStyle = '#9a620d';
    c.fillRect(-17, -9, 34, 4); c.fillRect(-17, 5, 34, 4);
    c.restore();
  }
  /** Шезлонг с лежащим человеком. variant: 'man' | 'woman'. */
  function drawLounger(c: Ctx, x: number, y: number, variant: 'man' | 'woman', t: number) {
    c.save();
    c.translate(x, y); c.scale(k, k);
    c.fillStyle = 'rgba(120,90,40,0.16)';
    c.beginPath(); c.ellipse(30, 11, 36, 5, 0, 0, TAU); c.fill();
    // Каркас и ножки.
    c.strokeStyle = '#8a5a2b'; c.lineWidth = 2.4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(6, 0); c.lineTo(2, 10); c.moveTo(40, 0); c.lineTo(44, 10); c.stroke();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(46, 0); c.lineTo(60, -16); c.stroke();
    // Полотно в полоску.
    const fabric = variant === 'man' ? '#2a6fb0' : '#d94f7a';
    c.fillStyle = '#fffaf0';
    c.fillRect(0, -3, 46, 3);
    c.save(); c.translate(46, -1); c.rotate(-0.85); c.fillRect(0, -3, 21, 3); c.restore();
    c.fillStyle = fabric;
    for (let i = 0; i < 4; i++) c.fillRect(4 + i * 11, -3, 5, 3);
    c.save(); c.translate(46, -1); c.rotate(-0.85);
    for (let i = 0; i < 2; i++) c.fillRect(3 + i * 10, -3, 5, 3);
    c.restore();
    // Человек.
    const skin = variant === 'man' ? '#e8b98a' : '#f0c49a';
    const suit = variant === 'man' ? '#2a6fb0' : '#d94f7a';
    c.lineCap = 'round';
    // Ноги.
    c.strokeStyle = skin; c.lineWidth = 5;
    c.beginPath(); c.moveTo(22, -5); c.lineTo(6, -3); c.stroke();
    // Корпус (лёгкое «дыхание»).
    const breath = Math.sin(t * 1.1 + (variant === 'man' ? 0 : 1.4)) * 0.5;
    c.strokeStyle = variant === 'man' ? skin : suit; c.lineWidth = 7 + breath;
    c.beginPath(); c.moveTo(52, -18); c.lineTo(30, -6); c.stroke();
    if (variant === 'man') {
      c.strokeStyle = suit; c.lineWidth = 7;
      c.beginPath(); c.moveTo(30, -6); c.lineTo(22, -5); c.stroke();
    }
    // Рука: мужчина слегка покачивает кистью.
    const armA = variant === 'man' ? -0.2 + Math.sin(t * 0.7) * 0.15 : 0.35;
    c.strokeStyle = skin; c.lineWidth = 3;
    c.beginPath(); c.moveTo(44, -13);
    c.lineTo(44 + Math.cos(armA + 1.9) * 10, -13 + Math.sin(armA + 1.9) * 10); c.stroke();
    // Голова.
    c.fillStyle = skin;
    c.beginPath(); c.arc(57, -22, 4.5, 0, TAU); c.fill();
    if (variant === 'man') {
      c.fillStyle = '#3a2a18';
      c.beginPath(); c.arc(57, -24, 4.5, Math.PI, TAU); c.fill();
      c.fillStyle = '#22303e'; c.fillRect(54.5, -23, 5, 1.6); // очки
    } else {
      c.fillStyle = '#5a3a22';
      c.beginPath(); c.arc(59.5, -24.5, 3.4, 0, TAU); c.fill(); // пучок
      c.beginPath(); c.arc(57, -24, 4.6, Math.PI * 0.9, Math.PI * 1.9); c.fill();
      // Солнечная шляпа.
      c.fillStyle = '#f7e7b0';
      c.beginPath(); c.ellipse(56.5, -26.5, 7.5, 2.4, -0.15, 0, TAU); c.fill();
      c.beginPath(); c.arc(56.5, -28, 3.6, Math.PI, TAU); c.fill();
      c.strokeStyle = '#d94f7a'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(50, -26.5); c.lineTo(63, -27.5); c.stroke();
    }
    c.restore();
  }
  function drawTable(c: Ctx, x: number, y: number) {
    c.save(); c.translate(x, y); c.scale(k, k);
    c.strokeStyle = '#8a5a2b'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 10); c.stroke();
    c.fillStyle = '#fffaf0';
    c.beginPath(); c.ellipse(0, 0, 11, 3.4, 0, 0, TAU); c.fill();
    c.strokeStyle = '#c9a86f'; c.lineWidth = 1; c.stroke();
    for (const [dx, col] of [[-4, '#e05a3a'], [4, '#2a93b5']] as const) {
      c.fillStyle = col; c.fillRect(dx - 1.6, -7, 3.2, 6);
      c.strokeStyle = '#fffaf0'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(dx + 1, -7); c.lineTo(dx + 3, -11); c.stroke();
    }
    c.restore();
  }
  function drawCastle(c: Ctx) {
    c.save(); c.translate(castleX, castleY); c.scale(k, k);
    c.fillStyle = '#e6c795'; c.strokeStyle = '#c9a86f'; c.lineWidth = 1.2;
    c.beginPath(); c.ellipse(0, 2, 22, 5, 0, 0, TAU); c.fill();
    for (const dx of [-9, 9]) {
      c.fillStyle = '#e6c795'; c.fillRect(dx - 6, -16, 12, 18);
      c.strokeRect(dx - 6, -16, 12, 18);
      c.beginPath(); c.moveTo(dx - 7, -16); c.lineTo(dx + 7, -16); c.lineTo(dx, -25); c.closePath();
      c.fillStyle = '#d9b98a'; c.fill(); c.stroke();
    }
    c.fillRect(-6, -10, 12, 12);
    c.strokeStyle = '#8a5a2b'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(9, -25); c.lineTo(9, -32); c.stroke();
    c.fillStyle = '#c0392b';
    c.beginPath(); c.moveTo(9, -32); c.lineTo(16, -29.5); c.lineTo(9, -27); c.closePath(); c.fill();
    c.restore();
  }
  function drawKid(c: Ctx, t: number, kiteX: number, kiteY: number) {
    const x = castleX + 26 * k, y = castleY + 4;
    // Нить к воздушному змею.
    c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x + 4, y - 16 * k);
    c.quadraticCurveTo((x + kiteX) / 2 + 20, (y + kiteY) / 2, kiteX, kiteY); c.stroke();
    c.save(); c.translate(x, y); c.scale(k, k);
    c.strokeStyle = '#e8b98a'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-2, -6); c.lineTo(-3, 0); c.moveTo(2, -6); c.lineTo(3, 0); c.stroke();
    c.strokeStyle = '#2f7d4f'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(0, -6); c.lineTo(0, -13); c.stroke();
    c.strokeStyle = '#e8b98a'; c.lineWidth = 2.4;
    const wave = Math.sin(t * 1.3) * 2;
    c.beginPath(); c.moveTo(0, -12); c.lineTo(4, -16 - wave); c.stroke();
    c.beginPath(); c.moveTo(0, -11); c.lineTo(-4, -8); c.stroke();
    c.fillStyle = '#f0c49a';
    c.beginPath(); c.arc(0, -17, 3.5, 0, TAU); c.fill();
    c.fillStyle = '#5a3a22';
    c.beginPath(); c.arc(0, -18.4, 3.5, Math.PI, TAU); c.fill();
    c.restore();
  }
  function drawKite(c: Ctx, t: number): [number, number] {
    const x = w * 0.62 + Math.sin(t * 0.5) * 30;
    const y = h * 0.14 + Math.cos(t * 0.37) * 12;
    c.save(); c.translate(x, y); c.rotate(Math.sin(t * 0.6) * 0.15);
    c.fillStyle = '#ffd166';
    c.beginPath(); c.moveTo(0, -12); c.lineTo(9, 0); c.lineTo(0, 14); c.lineTo(-9, 0); c.closePath(); c.fill();
    c.strokeStyle = '#c0392b'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 14); c.moveTo(-9, 0); c.lineTo(9, 0); c.stroke();
    c.strokeStyle = '#d94f7a'; c.lineWidth = 1.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 14);
    for (let i = 1; i <= 4; i++)
      c.quadraticCurveTo(Math.sin(t * 3 + i) * 6, 14 + i * 7 - 3, Math.sin(t * 2.4 + i) * 4, 14 + i * 7);
    c.stroke();
    c.restore();
    return [x, y + 14];
  }
  function drawBall(c: Ctx, t: number) {
    const bx = w * 0.36;
    const bounce = Math.abs(Math.sin(t * 2.2));
    const by = sandY - 4 - bounce * 16;
    const squash = 1 - (1 - bounce) * 0.18;
    c.fillStyle = `rgba(120,90,40,${(0.2 * (1 - bounce * 0.6)).toFixed(3)})`;
    c.beginPath(); c.ellipse(bx, sandY + 2, 9, 2.6, 0, 0, TAU); c.fill();
    c.save(); c.translate(bx, by); c.scale(1, squash); c.rotate(t * 1.4);
    const cols = ['#c0392b', '#ffd166', '#2a6fb0', '#fffaf0'];
    for (let i = 0; i < 4; i++) {
      c.fillStyle = cols[i];
      c.beginPath(); c.moveTo(0, 0);
      c.arc(0, 0, 8, (i / 4) * TAU, ((i + 1) / 4) * TAU);
      c.closePath(); c.fill();
    }
    c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1;
    c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.stroke();
    c.restore();
  }
  function drawCrab(c: Ctx, t: number) {
    const cx = w * 0.90 + Math.sin(t * 0.5) * 34;
    const cy = h - 12;
    const dir = Math.cos(t * 0.5) >= 0 ? 1 : -1;
    c.save(); c.translate(cx, cy); c.scale(dir * k, k);
    c.strokeStyle = '#b8452c'; c.lineWidth = 1.4; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = Math.sin(t * 8 + i) * 2;
      c.beginPath(); c.moveTo(-5, -1 + i * 2); c.lineTo(-10, 1 + i * 2 + a); c.stroke();
      c.beginPath(); c.moveTo(5, -1 + i * 2); c.lineTo(10, 1 + i * 2 - a); c.stroke();
    }
    c.fillStyle = '#e05a3a';
    c.beginPath(); c.ellipse(0, 0, 7, 5, 0, 0, TAU); c.fill();
    c.beginPath(); c.arc(-8, -5, 2.4, 0, TAU); c.fill();
    c.beginPath(); c.arc(8, -5, 2.4, 0, TAU); c.fill();
    c.strokeStyle = '#b8452c'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-2, -4); c.lineTo(-2, -7); c.moveTo(2, -4); c.lineTo(2, -7); c.stroke();
    c.fillStyle = '#22303e';
    c.beginPath(); c.arc(-2, -7.6, 1, 0, TAU); c.fill();
    c.beginPath(); c.arc(2, -7.6, 1, 0, TAU); c.fill();
    c.restore();
  }
  function drawStarfish(c: Ctx) {
    c.save(); c.translate(starX, starY); c.fillStyle = '#e07a3f';
    c.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2;
      const a2 = a + TAU / 10;
      c.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
      c.lineTo(Math.cos(a2) * 3.4, Math.sin(a2) * 3.4);
    }
    c.closePath(); c.fill();
    c.restore();
    c.strokeStyle = '#d9b98a'; c.lineWidth = 1.4;
    c.beginPath(); c.arc(starX + 30, starY + 4, 4, Math.PI, TAU); c.stroke();
    c.beginPath(); c.arc(starX - 26, starY + 6, 3, Math.PI, TAU); c.stroke();
  }

  return {
    frame(c, cw, ch, dt, t) {
      c.drawImage(base, 0, 0, cw, ch);
      for (const cl of clouds) {
        cl.x += cl.v * dt;
        if (cl.x > cw + 100) cl.x = -100;
        const s = 90 * cl.s;
        c.globalAlpha = 0.8;
        c.drawImage(cloud, cl.x - s / 2, cl.y - s / 2, s, s * 0.55);
      }
      c.globalAlpha = 1;
      const [kiteX, kiteY] = drawKite(c, t);
      for (let i = 0; i < 3; i++) {
        const y0 = horizon + seaH * (0.25 + i * 0.25);
        const amp = 2.5 + i;
        const sp = (i % 2 === 0 ? 1 : -1) * (0.8 + i * 0.3);
        c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 1.2;
        c.beginPath();
        for (let x = 0; x <= cw; x += 14) {
          const y = y0 + Math.sin(x * 0.02 + t * sp + i * 2) * amp;
          if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.stroke();
      }
      for (const s of sparkles) {
        const a = Math.pow(Math.max(0, Math.sin(t * 2 + s.ph)), 3) * 0.5;
        if (a <= 0.02) continue;
        c.globalAlpha = a; c.fillStyle = '#ffffff';
        c.fillRect(s.x, s.y, 1.6, 1.6);
      }
      c.globalAlpha = 1;
      for (const sh of ships) {
        sh.x += sh.v * dt;
        if (sh.v > 0 && sh.x > cw + 90) sh.x = -90;
        if (sh.v < 0 && sh.x < -90) sh.x = cw + 90;
        const bob = Math.sin(t * 1.2 + sh.ph) * 2;
        const dir = sh.v >= 0 ? 1 : -1;
        // Кильватерный след.
        c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(sh.x - dir * 30 * sh.s, sh.y + bob + 8 * sh.s);
        c.lineTo(sh.x - dir * 70 * sh.s, sh.y + bob + 8 * sh.s);
        c.stroke();
        c.save();
        c.translate(sh.x, sh.y + bob);
        c.rotate(Math.sin(t * 1.2 + sh.ph) * 0.02);
        c.scale(dir * sh.s, sh.s);
        if (sh.kind === 'sail') drawSail(c);
        else drawSteamer(c, t, sh.ph, dir);
        c.restore();
      }
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.beginPath();
      c.moveTo(0, sandY + 6);
      for (let x = 0; x <= cw; x += 12) c.lineTo(x, sandY + Math.sin(x * 0.025 + t * 1.6) * 3);
      c.lineTo(cw, sandY + 6);
      c.closePath(); c.fill();

      // Пляжная жизнь.
      drawUmbrella(c);
      drawStarfish(c);
      drawCastle(c);
      drawKid(c, t, kiteX, kiteY);
      drawLounger(c, w * 0.055, loungerY, 'man', t);
      drawLounger(c, w * 0.175, loungerY, 'woman', t);
      drawTable(c, w * 0.155, loungerY + 2);
      drawBall(c, t);
      drawCrab(c, t);

      for (const g of gulls) {
        g.x += g.v * dt;
        if (g.v > 0 && g.x > cw + 20) g.x = -20;
        if (g.v < 0 && g.x < -20) g.x = cw + 20;
        const flap = Math.sin(t * 6 + g.ph) * 2;
        const y = g.y + Math.sin(t * 0.7 + g.ph) * 6;
        c.strokeStyle = '#4a5a68'; c.lineWidth = 1.5; c.lineCap = 'round';
        c.beginPath();
        c.moveTo(g.x - 7, y);
        c.quadraticCurveTo(g.x - 3.5, y - 4 - flap, g.x, y);
        c.quadraticCurveTo(g.x + 3.5, y - 4 - flap, g.x + 7, y);
        c.stroke();
      }
    },
  };
}

const FACTORY: Record<ThemeName, (w: number, h: number) => Scene> = {
  light: snowScene, dark: starsScene, vibrant: ripplesScene,
  ocean: gridScene, forest: leavesScene, beach: beachScene,
};

export interface ThemeBackgroundProps {
  /** Активная тема — определяет сцену. */
  theme: ThemeName;
  /**
   * Внешнее переопределение глобальной настройки useDecor().
   * Запрет страницы (ThemeBackgroundScope / PageLayout themeBackground={false})
   * сильнее этого пропа: на такой странице фон не появится никогда.
   */
  enabled?: boolean;
  zIndex?: number;
  style?: CSSProperties;
}

/** Анимированный фон страницы. Не выделяется, не перехватывает события. */
export default function ThemeBackground({ theme, enabled, zIndex = 0, style }: ThemeBackgroundProps) {
  const { themeBackground } = useDecor();
  const scope = useThemeBackgroundScope();
  // Правило страницы важнее пользовательской настройки: киоск-схема остаётся
  // чистой даже если фон включён во всём остальном приложении.
  const on = scope.enabled && (enabled ?? themeBackground);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!on) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let scene: Scene | null = null;
    let raf = 0;
    let last = performance.now();
    let t = 0;

    const setup = () => {
      const w = window.innerWidth, h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene = FACTORY[theme](w, h);
      if (reduced) {
        ctx.clearRect(0, 0, w, h);
        scene.frame(ctx, w, h, 0, 2.3);
      }
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now; t += dt;
      const w = window.innerWidth, h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      scene?.frame(ctx, w, h, dt, t);
    };
    const start = () => {
      if (reduced) return;
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => cancelAnimationFrame(raf);
    const onVis = () => { if (document.hidden) stop(); else start(); };
    const onResize = () => { setup(); if (!document.hidden) start(); };

    setup();
    start();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [theme, on]);

  if (!on) return null;
  return (
    <canvas ref={canvasRef} aria-hidden="true"
      style={{
        position: 'fixed', inset: 0, zIndex,
        pointerEvents: 'none', userSelect: 'none',
        WebkitUserSelect: 'none', ...style,
      }} />
  );
}
// ThemeBackground.tsx — анимированный фон страницы, свой для каждой темы:
//   light   — падающий снег (разные размеры, кристаллы у крупных);
//   dark    — мерцающие звёзды + редкие падающие звёзды;
//   vibrant — неоновые расползающиеся круги, дрейфующие в разные стороны;
//   ocean   — киберпанк-сетка с бегущими световыми импульсами;
//   forest  — падающие листья (форма, цвет, вращение, «флаттер»);
//   beach   — море с волнами, кораблики и пароход с дымом, пляж внизу
//             (зонтик, полотенце, морская звезда, чайки, пена прибоя).
//
// Один canvas, один rAF-цикл, DPR ≤ 1.75, пауза в скрытой вкладке,
// статичный кадр при prefers-reduced-motion. Спрайты pre-render в offscreen.
// pointer-events:none + user-select:none — выделить мышкой невозможно.
import { useEffect, useRef, type CSSProperties } from 'react';
import type { ThemeName } from '../themes/theme';
import { useDecor } from '../decor';

export const BACKGROUND_SCENE_LABELS: Record<ThemeName, string> = {
  light: 'Снегопад',
  dark: 'Звёздное небо',
  vibrant: 'Неоновые круги',
  ocean: 'Кибер-сетка',
  forest: 'Листопад',
  beach: 'Море и пляж',
};

type Ctx = CanvasRenderingContext2D;
interface Scene { frame: (c: Ctx, w: number, h: number, dt: number, t: number) => void }

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function sprite(size: number, draw: (c: Ctx, s: number) => void): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  const px = Math.max(2, Math.ceil(size * 2));
  cv.width = px; cv.height = px;
  const c = cv.getContext('2d')!;
  c.scale(2, 2);
  draw(c, size);
  return cv;
}

/* ───────────────────────── Снег (light) ───────────────────────── */
function snowScene(w: number, h: number): Scene {
  const dot = (r: number) => sprite(r * 2 + 8, (c, s) => {
    const cx = s / 2;
    c.shadowColor = 'rgba(120,150,210,0.8)';
    c.shadowBlur = 4;
    c.beginPath(); c.arc(cx, cx, r, 0, TAU);
    c.fillStyle = 'rgba(255,255,255,0.95)'; c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(125,150,200,0.5)'; c.lineWidth = 0.8; c.stroke();
  });
  const crystal = sprite(30, (c, s) => {
    const cx = s / 2;
    c.strokeStyle = 'rgba(140,165,215,0.9)'; c.lineWidth = 1.1; c.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const x = Math.cos(a), y = Math.sin(a);
      c.beginPath(); c.moveTo(cx, cx); c.lineTo(cx + x * 11, cx + y * 11); c.stroke();
      c.beginPath();
      c.moveTo(cx + x * 6 - y * 2.4, cx + y * 6 + x * 2.4);
      c.lineTo(cx + x * 8.4, cx + y * 8.4);
      c.lineTo(cx + x * 6 + y * 2.4, cx + y * 6 - x * 2.4);
      c.stroke();
    }
    c.beginPath(); c.arc(cx, cx, 2, 0, TAU);
    c.fillStyle = 'rgba(255,255,255,0.95)'; c.fill();
  });
  const dots = [dot(1.1), dot(1.9), dot(2.8)];
  const n = clampN(Math.round((w * h) / 9000), 60, 180);
  const flakes = Array.from({ length: n }, () => {
    const r = rnd(0.8, 3.6);
    return {
      x: rnd(0, w), y: rnd(-h, h), r,
      speed: 12 + r * 14,
      amp: rnd(8, 30), freq: rnd(0.3, 0.9), phase: rnd(0, TAU),
      alpha: rnd(0.35, 0.9),
      img: r > 2.6 ? crystal : dots[Math.min(2, Math.floor(r - 0.8))],
    };
  });
  return {
    frame(c, cw, ch, dt, t) {
      const wind = Math.sin(t * 0.12) * 10;
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.x += wind * dt;
        if (f.y > ch + 12) { f.y = -12; f.x = rnd(0, cw); }
        if (f.x > cw + 12) f.x = -12;
        if (f.x < -12) f.x = cw + 12;
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.amp;
        const s = f.r * 2 + 8;
        c.globalAlpha = f.alpha;
        c.drawImage(f.img, x - s / 2, f.y - s / 2, s, s);
      }
      c.globalAlpha = 1;
    },
  };
}

/* ───────────────────────── Звёзды (dark) ───────────────────────── */
function starsScene(w: number, h: number): Scene {
  const nebula = document.createElement('canvas');
  nebula.width = w; nebula.height = h;
  {
    const c = nebula.getContext('2d')!;
    const g1 = c.createRadialGradient(w * 0.25, h * 0.3, 0, w * 0.25, h * 0.3, w * 0.5);
    g1.addColorStop(0, 'rgba(108,138,255,0.06)'); g1.addColorStop(1, 'rgba(108,138,255,0)');
    c.fillStyle = g1; c.fillRect(0, 0, w, h);
    const g2 = c.createRadialGradient(w * 0.8, h * 0.7, 0, w * 0.8, h * 0.7, w * 0.45);
    g2.addColorStop(0, 'rgba(200,75,255,0.05)'); g2.addColorStop(1, 'rgba(200,75,255,0)');
    c.fillStyle = g2; c.fillRect(0, 0, w, h);
  }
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
    x: rnd(0, w), y: rnd(0, h), r: rnd(0.4, 1.7),
    a: rnd(0.2, 0.9), sp: rnd(0.5, 2.5), ph: rnd(0, TAU),
    col: pick(colors),
  }));
  const giants = Array.from({ length: clampN(Math.round(w / 160), 6, 14) }, () => ({
    x: rnd(0, w), y: rnd(0, h * 0.85), s: rnd(14, 26),
    sp: rnd(0.3, 0.9), ph: rnd(0, TAU),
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
        if (k <= 0) { shoot = null; }
        else {
          const tx = shoot.x - shoot.vx * 0.14, ty = shoot.y - shoot.vy * 0.14;
          const grad = c.createLinearGradient(tx, ty, shoot.x, shoot.y);
          grad.addColorStop(0, 'rgba(220,235,255,0)');
          grad.addColorStop(1, `rgba(235,245,255,${0.85 * k})`);
          c.strokeStyle = grad; c.lineWidth = 1.6; c.lineCap = 'round';
          c.beginPath(); c.moveTo(tx, ty); c.lineTo(shoot.x, shoot.y); c.stroke();
          c.fillStyle = `rgba(255,255,255,${k})`;
          c.beginPath(); c.arc(shoot.x, shoot.y, 1.6, 0, TAU); c.fill();
        }
      }
    },
  };
}

/* ───────────────────────── Неоновые круги (vibrant) ───────────────────────── */
function ripplesScene(w: number, h: number): Scene {
  const palette = ['#c84bff', '#e040fb', '#8b5cf6', '#00e5ff', '#ff6b9d', '#f59e0b'];
  interface Ring { x: number; y: number; dx: number; dy: number; r: number; gr: number; age: number; life: number; col: string; lw: number }
  const spawn = (aged = 0): Ring => {
    const a = rnd(0, TAU);
    const sp = rnd(20, 70);
    return {
      x: rnd(0, w), y: rnd(0, h),
      dx: Math.cos(a) * sp, dy: Math.sin(a) * sp,
      r: rnd(3, 8), gr: rnd(30, 90),
      age: aged, life: rnd(3, 6),
      col: pick(palette), lw: rnd(1.5, 3),
    };
  };
  const rings: Ring[] = Array.from({ length: 10 }, () => spawn(rnd(0, 2.5)));
  let timer = 0;
  return {
    frame(c, cw, ch, dt) {
      timer -= dt;
      if (timer <= 0 && rings.length < 42) { rings.push(spawn()); timer = rnd(0.25, 0.6); }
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
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
    },
  };
}

/* ───────────────────────── Кибер-сетка (ocean) ───────────────────────── */
function gridScene(w: number, h: number): Scene {
  const cell = 44;
  const grid = document.createElement('canvas');
  grid.width = w; grid.height = h;
  {
    const c = grid.getContext('2d')!;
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
  }
  const colors = ['#00c8ff', '#00d4aa', '#ff2d95', '#7df9ff'];
  interface Runner { horiz: boolean; line: number; pos: number; dir: 1 | -1; speed: number; len: number; col: string; cool: number }
  const respawn = (): Runner => {
    const horiz = Math.random() < 0.5;
    const lines = Math.floor((horiz ? h : w) / cell);
    return {
      horiz, line: Math.floor(rnd(0, lines)),
      pos: rnd(0, horiz ? w : h),
      dir: Math.random() < 0.5 ? 1 : -1,
      speed: rnd(90, 220), len: rnd(60, 140),
      col: pick(colors), cool: 0,
    };
  };
  const runners = Array.from({ length: 16 }, respawn);
  return {
    frame(c, cw, ch, dt) {
      c.drawImage(grid, 0, 0, cw, ch);
      for (let i = 0; i < runners.length; i++) {
        const r = runners[i];
        const prevCell = Math.floor(r.pos / cell);
        r.pos += r.dir * r.speed * dt;
        r.cool -= dt;
        // Поворот на перекрёстке.
        if (r.cool <= 0 && Math.floor(r.pos / cell) !== prevCell && Math.random() < 0.2) {
          const cross = Math.round(r.pos / cell);
          const oldLine = r.line;
          r.horiz = !r.horiz;
          r.line = cross;
          r.pos = oldLine * cell;
          r.dir = Math.random() < 0.5 ? 1 : -1;
          r.cool = 0.5;
        }
        const limit = r.horiz ? cw : ch;
        if (r.pos < -r.len || r.pos > limit + r.len) { runners[i] = respawn(); continue; }
        const fixed = r.line * cell;
        const x1 = r.horiz ? r.pos - r.dir * r.len : fixed;
        const y1 = r.horiz ? fixed : r.pos - r.dir * r.len;
        const x2 = r.horiz ? r.pos : fixed;
        const y2 = r.horiz ? fixed : r.pos;
        const grad = c.createLinearGradient(x1, y1, x2, y2);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, r.col);
        c.strokeStyle = grad; c.lineWidth = 2; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
        c.shadowColor = r.col; c.shadowBlur = 10;
        c.fillStyle = r.col;
        c.beginPath(); c.arc(x2, y2, 2.4, 0, TAU); c.fill();
        c.shadowBlur = 0;
      }
    },
  };
}

/* ───────────────────────── Листопад (forest) ───────────────────────── */
function leavesScene(w: number, h: number): Scene {
  const leafColors = ['#e8c05a', '#d98e32', '#b4652a', '#8fae3c', '#5cc98a', '#c96f2f'];
  const sprites = leafColors.map((col) => sprite(26, (c, s) => {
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
  const n = clampN(Math.round((w * h) / 14000), 26, 70);
  const leaves = Array.from({ length: n }, () => {
    const sc = rnd(0.5, 1.3);
    return {
      x: rnd(0, w), y: rnd(-h, h), sc,
      vy: (18 + rnd(0, 27)) * sc,
      amp: rnd(20, 60), freq: rnd(0.4, 1.2), ph: rnd(0, TAU),
      rot: rnd(0, TAU), vr: rnd(-1.6, 1.6),
      fl: rnd(1.5, 3.5), flPh: rnd(0, TAU),
      img: pick(sprites), alpha: rnd(0.55, 0.95),
    };
  });
  return {
    frame(c, cw, ch, dt, t) {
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
    },
  };
}

/* ───────────────────────── Море и пляж (beach) ───────────────────────── */
function beachScene(w: number, h: number): Scene {
  const horizon = h * 0.56;
  const sandY = h * 0.84;
  const seaH = sandY - horizon;

  // Статичная база: небо, солнце, море, песок.
  const base = document.createElement('canvas');
  base.width = w; base.height = h;
  {
    const c = base.getContext('2d')!;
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
    c.fillStyle = sand; c.fillRect(0, sandY, w, h - sandY);
  }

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

  const ux = w * 0.16, uy = sandY + (h - sandY) * 0.55;
  const starX = w * 0.62, starY = sandY + (h - sandY) * 0.6;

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
    // Дым из трубы.
    for (let k = 0; k < 4; k++) {
      const age = (t * 0.5 + k * 0.25 + ph) % 1;
      c.globalAlpha = (1 - age) * 0.35;
      c.fillStyle = '#cfd8dc';
      c.beginPath();
      c.arc(10 - dir * age * 22, -22 - age * 26, 3 + age * 7, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
    c.fillStyle = '#33475c';
    c.beginPath(); c.moveTo(-34, 0); c.lineTo(34, 0); c.lineTo(26, 12); c.lineTo(-26, 12); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-32, 2); c.lineTo(32, 2); c.stroke();
    c.fillStyle = '#f2f4f6'; c.fillRect(-14, -10, 24, 10);
    c.fillStyle = '#33475c';
    for (let i = 0; i < 3; i++) c.fillRect(-10 + i * 8, -7, 4, 4);
    c.fillStyle = '#c0392b'; c.fillRect(6, -20, 8, 10);
    c.fillStyle = '#22303e'; c.fillRect(6, -22, 8, 3);
  }
  function drawUmbrella(c: Ctx) {
    c.save();
    c.translate(ux, uy); c.rotate(-0.12);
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
    // Полотенце.
    c.save();
    c.translate(ux + 44, uy + 2); c.rotate(0.08);
    c.fillStyle = '#fffaf0'; c.fillRect(-17, -9, 34, 18);
    c.fillStyle = '#9a620d';
    c.fillRect(-17, -9, 34, 4); c.fillRect(-17, 5, 34, 4);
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
      // Облака.
      for (const cl of clouds) {
        cl.x += cl.v * dt;
        if (cl.x > cw + 100) cl.x = -100;
        const s = 90 * cl.s;
        c.globalAlpha = 0.8;
        c.drawImage(cloud, cl.x - s / 2, cl.y - s / 2, s, s * 0.55);
      }
      c.globalAlpha = 1;
      // Волны.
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
      // Блики на воде.
      for (const s of sparkles) {
        const a = Math.pow(Math.max(0, Math.sin(t * 2 + s.ph)), 3) * 0.5;
        if (a <= 0.02) continue;
        c.globalAlpha = a; c.fillStyle = '#ffffff';
        c.fillRect(s.x, s.y, 1.6, 1.6);
      }
      c.globalAlpha = 1;
      // Корабли.
      for (const sh of ships) {
        sh.x += sh.v * dt;
        if (sh.v > 0 && sh.x > cw + 90) sh.x = -90;
        if (sh.v < 0 && sh.x < -90) sh.x = cw + 90;
        const bob = Math.sin(t * 1.2 + sh.ph) * 2;
        const dir = sh.v >= 0 ? 1 : -1;
        c.save();
        c.translate(sh.x, sh.y + bob);
        c.rotate(Math.sin(t * 1.2 + sh.ph) * 0.02);
        c.scale(dir * sh.s, sh.s);
        if (sh.kind === 'sail') drawSail(c);
        else drawSteamer(c, t, sh.ph, dir);
        c.restore();
      }
      // Пена прибоя.
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.beginPath();
      c.moveTo(0, sandY + 6);
      for (let x = 0; x <= cw; x += 12) {
        c.lineTo(x, sandY + Math.sin(x * 0.025 + t * 1.6) * 3);
      }
      c.lineTo(cw, sandY + 6);
      c.closePath(); c.fill();
      // Пляжный реквизит.
      drawUmbrella(c);
      drawStarfish(c);
      // Чайки.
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
  /** Внешнее переопределение (по умолчанию — глобальная настройка useDecor). */
  enabled?: boolean;
  zIndex?: number;
  style?: CSSProperties;
}

/** Анимированный фон страницы. Не выделяется, не перехватывает события. */
export default function ThemeBackground({ theme, enabled, zIndex = 0, style }: ThemeBackgroundProps) {
  const { themeBackground } = useDecor();
  const on = enabled ?? themeBackground;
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
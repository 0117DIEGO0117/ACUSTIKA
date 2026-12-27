import type { AudioEnergySnapshot, AuroraPalette, BookTheme, SunsetPalette } from '../types';
import type { SongPalette } from '../utils/palette';

export interface StarParticle {
  x: number;
  y: number;
  z: number;
  speed: number;
  size: number;
}

export interface SkyCloud {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  alpha: number;
}

export interface SkyFirefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
}

export interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface CityBuilding {
  x: number;
  w: number;
  h: number;
  layer: 0 | 1;
  cols: number;
  rows: number;
  seed: number;
  hasAntenna: boolean;
}

export interface NeonRing {
  radius: number;
  alpha: number;
  hue: string;
}

export interface WorldCanvasState {
  clouds: SkyCloud[];
  fireflies: SkyFirefly[];
  twinkles: Array<{ x: number; y: number; r: number; phase: number }>;
  shootingStars: ShootingStar[];
  birds: Array<{ x: number; y: number; speed: number; span: number; phase: number }>;
  buildings: CityBuilding[];
  traffic: Array<{ x: number; dir: 1 | -1; speed: number; color: string }>;
  nextShootIn: number;
}

export function createWorldCanvasState(): WorldCanvasState {
  const buildings: CityBuilding[] = [];
  for (let layer = 0; layer < 2; layer++) {
    let curX = 0;
    let idx = 0;
    while (curX < 1.05) {
      const w = layer === 0 ? 0.048 + ((idx * 17) % 5) * 0.011 : 0.056 + ((idx * 23) % 5) * 0.012;
      const centerX = curX + w * 0.5;
      // Architectural valley dip in center so skyline frames lyrics clearly on both sides
      const valleyFactor = Math.max(0.42, Math.min(1.25, 0.36 + Math.abs(centerX - 0.5) * 2.15));
      const baseH = layer === 0 ? 0.16 + ((idx * 31) % 10) * 0.022 : 0.11 + ((idx * 29) % 10) * 0.016;
      const h = baseH * valleyFactor;
      buildings.push({
        x: curX,
        w,
        h,
        layer: layer as 0 | 1,
        cols: layer === 0 ? 3 + (idx % 3) : 4 + (idx % 3),
        rows: Math.max(4, Math.round(h * 45)),
        seed: idx * 13 + layer * 97,
        hasAntenna: idx % 3 === 0,
      });
      curX += w * (layer === 0 ? 0.88 : 0.94);
      idx++;
    }
  }

  return {
    clouds: Array.from({ length: 8 }, (_, idx) => ({
      x: (idx / 8) * 1.25 - 0.12,
      y: 0.09 + (idx % 4) * 0.1,
      w: 0.18 + (idx % 3) * 0.08,
      h: 0.052 + (idx % 2) * 0.022,
      speed: 0.008 + (idx % 3) * 0.005,
      alpha: 0.34 + (idx % 3) * 0.14,
    })),
    fireflies: Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: 0.22 + Math.random() * 0.65,
      vx: (Math.random() - 0.5) * 0.036,
      vy: (Math.random() - 0.5) * 0.022,
      r: 2 + Math.random() * 3.2,
      phase: Math.random() * Math.PI * 2,
    })),
    twinkles: Array.from({ length: 95 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.72,
      r: 0.7 + Math.random() * 1.6,
      phase: Math.random() * Math.PI * 2,
    })),
    shootingStars: [],
    birds: Array.from({ length: 6 }, (_, i) => ({
      x: 0.1 + i * 0.08,
      y: 0.22 + (i % 3) * 0.045,
      speed: 0.032 + (i % 2) * 0.009,
      span: 8 + (i % 3) * 3,
      phase: i * 0.8,
    })),
    buildings,
    traffic: Array.from({ length: 14 }, (_, i) => ({
      x: Math.random(),
      dir: i % 2 === 0 ? 1 : -1,
      speed: 0.08 + (i % 4) * 0.035,
      color: i % 2 === 0 ? '#38bdf8' : '#fb7185',
    })),
    nextShootIn: 1.5,
  };
}

function drawCornerGlow(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  x: number,
  y: number,
  r: number,
  rgb: number[],
  a: number,
) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  const rr = Math.round(rgb[0]);
  const gg = Math.round(rgb[1]);
  const bb = Math.round(rgb[2]);
  g.addColorStop(0, `rgba(${rr}, ${gg}, ${bb}, ${a})`);
  g.addColorStop(0.55, `rgba(${rr}, ${gg}, ${bb}, ${a * 0.35})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function drawAuroraScene(
  canvas: HTMLCanvasElement,
  dt: number,
  phase: number,
  stars: StarParticle[],
  energy: AudioEnergySnapshot,
  palMode: AuroraPalette,
  pal: SongPalette,
): void {
  const w = Math.max(420, Math.round(window.innerWidth * 0.48));
  const h = Math.max(240, Math.round(window.innerHeight * 0.48));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  const pulse = energy.bass * 0.38 + energy.beat * 0.46;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#030408';
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'screen';
  const minDim = Math.min(w, h);

  const leftRgb =
    palMode === 'mono'
      ? [215, 222, 240]
      : palMode === 'album'
        ? pal.baseRgb
        : [168, 56, 255];
  const rightRgb =
    palMode === 'mono'
      ? [170, 180, 200]
      : palMode === 'album'
        ? [
            Math.min(255, pal.baseRgb[0] + 45),
            Math.min(255, pal.baseRgb[1] + 75),
            Math.min(255, pal.baseRgb[2] + 95),
          ]
        : [18, 212, 232];

  // Orbiting auroras moving gently around corners
  const lx = w * (0.1 + Math.sin(phase * 0.48) * 0.09);
  const ly = h * (0.82 + Math.cos(phase * 0.39) * 0.08);
  const rx = w * (0.9 + Math.cos(phase * 0.44) * 0.09);
  const ry = h * (0.2 + Math.sin(phase * 0.36) * 0.08);

  drawCornerGlow(ctx, w, h, lx, ly, minDim * (0.68 + pulse * 0.4), leftRgb, Math.min(0.88, 0.38 + pulse * 0.46));
  drawCornerGlow(ctx, w, h, rx, ry, minDim * (0.66 + energy.mid * 0.38), rightRgb, Math.min(0.84, 0.34 + energy.treble * 0.42 + energy.beat * 0.25));

  // Volumetric silky blurred aurora curtains (zero hard edges)
  ctx.save();
  ctx.filter = 'blur(24px)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let band = 0; band < 2; band++) {
    const rgb = band === 0 ? rightRgb : leftRgb;
    const baseY = h * (band === 0 ? 0.34 : 0.62);
    const ampY = h * (0.11 + energy.mid * 0.1 + energy.beat * 0.06);
    const alphaCore = Math.min(0.46, 0.2 + energy.energy * 0.18 + energy.beat * 0.16);

    ctx.beginPath();
    for (let x = -w * 0.1; x <= w * 1.1; x += Math.max(18, w / 24)) {
      const nx = x / w;
      const waveY =
        baseY +
        Math.sin(nx * 3.6 + phase * (band === 0 ? 0.8 : -0.65) + band * 1.9) * ampY +
        Math.cos(nx * 1.8 - phase * 0.42) * (ampY * 0.4);
      if (x === -w * 0.1) ctx.moveTo(x, waveY);
      else ctx.lineTo(x, waveY);
    }

    ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alphaCore.toFixed(3)})`;
    ctx.lineWidth = h * 0.24;
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${(alphaCore * 0.26).toFixed(3)})`;
    ctx.lineWidth = h * 0.07;
    ctx.stroke();
  }
  ctx.restore();

  if (energy.beat > 0.25) {
    drawCornerGlow(
      ctx,
      w,
      h,
      w * 0.5,
      h * 0.5,
      minDim * (0.35 + energy.beat * 0.35),
      leftRgb,
      energy.beat * 0.22,
    );
  }

  // Dynamic Z-axis star streaks accelerating with song energy
  const driftScale = 0.24 + energy.energy * 0.85 + energy.beat * 0.55;
  for (const st of stars) {
    const prevZ = st.z;
    st.z -= dt * st.speed * driftScale;
    if (st.z <= 0.05) {
      st.z = 1;
      st.x = Math.random();
      st.y = Math.random();
      continue;
    }
    const px = (st.x - 0.5) / st.z + 0.5;
    const py = (st.y - 0.5) / st.z + 0.5;
    const ox = (st.x - 0.5) / prevZ + 0.5;
    const oy = (st.y - 0.5) / prevZ + 0.5;
    if (px < 0 || px > 1 || py < 0 || py > 1) continue;
    const alpha = Math.min(0.85, (1 - st.z) * (0.35 + energy.beat * 0.55));
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
    ctx.lineWidth = st.size * (1.25 - st.z * 0.5);
    ctx.beginPath();
    ctx.moveTo(ox * w, oy * h);
    ctx.lineTo(px * w, py * h);
    ctx.stroke();
  }

  // Drifting volumetric foreground light-flare bokeh orbs
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const bx = w * (0.14 + 0.72 * ((Math.sin(phase * (0.22 + i * 0.05) + i * 1.7) + 1) * 0.5));
    const by = h * (0.16 + 0.68 * ((Math.cos(phase * (0.19 + i * 0.04) + i * 2.3) + 1) * 0.5));
    const br = minDim * (0.045 + (i % 3) * 0.025 + energy.beat * 0.04);
    const orbRgb = i % 2 === 0 ? rightRgb : leftRgb;
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    g.addColorStop(0, `rgba(${orbRgb[0]}, ${orbRgb[1]}, ${orbRgb[2]}, ${(0.18 + energy.beat * 0.2).toFixed(3)})`);
    g.addColorStop(1, `rgba(${orbRgb[0]}, ${orbRgb[1]}, ${orbRgb[2]}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Deterministic fast PRNG for crumpled paper facets per match-cut step. */
function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Renders serene, inviting editorial book paper texture: warm organic cotton fibers,
 * subtle sunlit gradient depth, and gentle peripheral vignette without harsh strokes or strobe flicker.
 */
export function drawPaperTextureCanvas(
  canvas: HTMLCanvasElement,
  theme: BookTheme,
  cutSeed: number,
  _filmFrame = 0,
  _beat = 0,
): void {
  const w = Math.max(640, Math.round(window.innerWidth * 0.6));
  const h = Math.max(360, Math.round(window.innerHeight * 0.6));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  const isNight = theme === 'night';
  const isLavender = theme === 'lavender';

  // 1. Warm tactile base gradient (subtle sunlit center -> gentle warm paper margin)
  const bg = ctx.createRadialGradient(
    w * 0.48,
    h * 0.44,
    Math.min(w, h) * 0.08,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.78,
  );
  if (isNight) {
    bg.addColorStop(0, '#181b28');
    bg.addColorStop(0.65, '#131520');
    bg.addColorStop(1, '#0d0f18');
  } else if (isLavender) {
    bg.addColorStop(0, '#e8ecf8');
    bg.addColorStop(0.65, '#dde2f2');
    bg.addColorStop(1, '#cfd6eb');
  } else {
    bg.addColorStop(0, '#f5f0e3');
    bg.addColorStop(0.65, '#ede6d4');
    bg.addColorStop(1, '#dfd5be');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const rand = mulberry32(104729 + cutSeed * 13);

  // 2. Very soft clouds of natural paper pulp tonal variation (barely perceptible, soothing)
  for (let b = 0; b < 6; b++) {
    const cx = (0.15 + rand() * 0.7) * w;
    const cy = (0.15 + rand() * 0.7) * h;
    const r = Math.min(w, h) * (0.3 + rand() * 0.3);
    const bright = b % 2 === 0;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const alpha = isNight ? 0.025 : bright ? 0.14 : 0.04;
    const col = bright
      ? isNight
        ? '210, 220, 248'
        : '255, 253, 246'
      : isNight
        ? '0, 0, 0'
        : '140, 118, 86';
    grad.addColorStop(0, `rgba(${col}, ${alpha})`);
    grad.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // 3. Delicate subtle cotton paper fibers & natural book speckles
  ctx.lineWidth = 0.65;
  for (let f = 0; f < 420; f++) {
    const fx = rand() * w;
    const fy = rand() * h;
    const flen = 2 + rand() * 4.5;
    const fang = rand() * Math.PI * 2;
    const darkF = rand() > 0.42;
    ctx.strokeStyle = isNight
      ? darkF
        ? 'rgba(0,0,0,0.14)'
        : 'rgba(255,255,255,0.03)'
      : darkF
        ? 'rgba(110, 92, 66, 0.075)'
        : 'rgba(255, 253, 246, 0.28)';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(fang) * flen, fy + Math.sin(fang) * flen);
    ctx.stroke();
  }

  // 4. Subtle book gutter shadow down the extreme left edge
  const gutter = ctx.createLinearGradient(0, 0, w * 0.09, 0);
  gutter.addColorStop(0, isNight ? 'rgba(0, 0, 0, 0.28)' : 'rgba(92, 74, 48, 0.10)');
  gutter.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gutter;
  ctx.fillRect(0, 0, w * 0.09, h);
}

export function drawIpodStudioBackdrop(
  canvas: HTMLCanvasElement,
  dt: number,
  phase: number,
  energy: AudioEnergySnapshot,
  pal: SongPalette,
  rings: NeonRing[],
  lastBeatAt: { val: number },
): void {
  const w = Math.max(420, Math.round(window.innerWidth * 0.45));
  const h = Math.max(240, Math.round(window.innerHeight * 0.45));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  ctx.globalCompositeOperation = 'source-over';
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.46, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  bg.addColorStop(0, `rgb(${Math.min(255, pal.baseRgb[0] * 0.58)}, ${Math.min(255, pal.baseRgb[1] * 0.58)}, ${Math.min(255, pal.baseRgb[2] * 0.58)})`);
  bg.addColorStop(0.55, `rgb(${Math.round(pal.darkRgb[0] * 0.65)}, ${Math.round(pal.darkRgb[1] * 0.65)}, ${Math.round(pal.darkRgb[2] * 0.65)})`);
  bg.addColorStop(1, '#04050a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Studio neon rings spawned on beats
  const now = performance.now();
  if (energy.beat > 0.48 && now - lastBeatAt.val > 260) {
    lastBeatAt.val = now;
    if (rings.length >= 6) rings.shift();
    rings.push({
      radius: Math.min(w, h) * 0.14,
      alpha: 0.52,
      hue: pal.accent || '#7dd3fc',
    });
  }

  ctx.globalCompositeOperation = 'screen';
  const cx = w * 0.5;
  const cy = h * 0.48;
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.radius += dt * Math.min(w, h) * (0.28 + energy.bass * 0.2);
    r.alpha -= dt * 0.34;
    if (r.alpha <= 0.01) {
      rings.splice(i, 1);
      continue;
    }
    ctx.strokeStyle = r.hue;
    ctx.globalAlpha = r.alpha;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Horizon floor studio reflection + subtle audio spectrum arcs behind iPod
  const floorY = h * 0.8;
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
  floorGrad.addColorStop(0, `rgba(${pal.baseRgb.join(',')}, ${0.14 + energy.bass * 0.18})`);
  floorGrad.addColorStop(1, 'rgba(4, 5, 10, 0.92)');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, w, h - floorY);

  // Subtle floor EQ mirror bars flanking the device
  const bars = energy.spectrum.length;
  const barW = Math.max(3, w * 0.008);
  const spread = w * 0.36;
  ctx.fillStyle = pal.accent || 'rgba(125, 211, 252, 0.55)';
  for (let i = 0; i < bars; i++) {
    const v = energy.spectrum[i] ?? 0;
    const barH = 4 + v * h * 0.11;
    const norm = (i / Math.max(1, bars - 1)) - 0.5;
    if (Math.abs(norm) < 0.16) continue; // keep center clear for iPod silhouette
    const bx = cx + norm * spread * 2;
    ctx.globalAlpha = 0.2 + v * 0.45;
    ctx.fillRect(bx - barW / 2, floorY - barH, barW, barH);
  }
  ctx.globalAlpha = 1;

  // Soft floating bokeh dust
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 16; i++) {
    const px = w * ((0.1 + ((i * 73) % 80) / 100 + Math.sin(phase * 0.3 + i) * 0.04));
    const py = h * ((0.15 + ((i * 41) % 65) / 100 + Math.cos(phase * 0.25 + i) * 0.03));
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.08 + energy.treble * 0.16).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, 2 + (i % 3) + energy.beat * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawClouds(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number, clouds: SkyCloud[], tint: string, alphaScale = 1) {
  for (const cl of clouds) {
    cl.x += dt * cl.speed;
    if (cl.x > 1.18) cl.x = -cl.w - 0.1;
    const cx = cl.x * w;
    const cy = cl.y * h;
    const cw = cl.w * w;
    const ch = cl.h * h;
    ctx.fillStyle = tint;
    ctx.globalAlpha = cl.alpha * alphaScale;
    const puffs: Array<[number, number, number, number]> = [
      [cx, cy, cw * 0.44, ch * 0.52],
      [cx - cw * 0.25, cy + ch * 0.12, cw * 0.3, ch * 0.42],
      [cx + cw * 0.25, cy + ch * 0.14, cw * 0.28, ch * 0.38],
    ];
    for (const [px, py, rx, ry] of puffs) {
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawWorldScenario(
  canvas: HTMLCanvasElement,
  dt: number,
  t: number,
  state: WorldCanvasState,
  energy: AudioEnergySnapshot,
  scenario: SunsetPalette,
  pal: SongPalette,
): void {
  const w = Math.max(480, Math.round(window.innerWidth * 0.52));
  const h = Math.max(270, Math.round(window.innerHeight * 0.52));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  ctx.globalCompositeOperation = 'source-over';
  const isNight = scenario === 'midnight-sky';
  const isCity = scenario === 'neon-city';
  const isAlbum = scenario === 'album';

  // 1. Sky Gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.86);
  if (isNight) {
    skyGrad.addColorStop(0, '#040714');
    skyGrad.addColorStop(0.54, '#0c1838');
    skyGrad.addColorStop(1, '#1d3263');
  } else if (isCity) {
    skyGrad.addColorStop(0, '#0d0720');
    skyGrad.addColorStop(0.52, '#2d124d');
    skyGrad.addColorStop(1, '#c02669');
  } else if (isAlbum) {
    skyGrad.addColorStop(0, `rgb(${pal.darkRgb.join(',')})`);
    skyGrad.addColorStop(0.55, `rgb(${pal.baseRgb.join(',')})`);
    skyGrad.addColorStop(1, pal.accent || '#ffd88a');
  } else {
    skyGrad.addColorStop(0, '#df5112');
    skyGrad.addColorStop(0.52, '#ff9838');
    skyGrad.addColorStop(1, '#ffe38e');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Stars & Shooting Stars for Night / City
  if (isNight || isCity) {
    for (const tw of state.twinkles) {
      const lum = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.4 + tw.phase));
      ctx.fillStyle = `rgba(255, 255, 255, ${(lum * (isCity ? 0.72 : 0.95)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(tw.x * w, tw.y * h, tw.r, 0, Math.PI * 2);
      ctx.fill();
    }

    state.nextShootIn -= dt;
    if (state.nextShootIn <= 0) {
      state.nextShootIn = 2.4 + Math.random() * 3.5;
      state.shootingStars.push({
        x: 0.15 + Math.random() * 0.65,
        y: 0.05 + Math.random() * 0.25,
        vx: 0.38 + Math.random() * 0.22,
        vy: 0.16 + Math.random() * 0.12,
        life: 0,
        maxLife: 0.85,
      });
    }
    for (let i = state.shootingStars.length - 1; i >= 0; i--) {
      const ss = state.shootingStars[i];
      ss.life += dt;
      ss.x += ss.vx * dt;
      ss.y += ss.vy * dt;
      if (ss.life >= ss.maxLife) {
        state.shootingStars.splice(i, 1);
        continue;
      }
      const alpha = Math.sin((ss.life / ss.maxLife) * Math.PI);
      ctx.strokeStyle = `rgba(220, 240, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ss.x * w, ss.y * h);
      ctx.lineTo((ss.x - ss.vx * 0.12) * w, (ss.y - ss.vy * 0.12) * h);
      ctx.stroke();
    }
  }

  // 3. Sun / Moon / Neon Orb + Beat Glow
  const baseOrb = Math.min(w, h) * (0.135 + energy.bass * 0.025 + energy.beat * 0.022);
  const orbR = isNight ? baseOrb * 0.76 : baseOrb;
  const orbX = isNight ? w * 0.79 : w * 0.5;
  const orbY = isNight ? h * 0.21 : isCity ? h * 0.63 : h * 0.62;
  const orbColor = isNight ? '#eef6ff' : isCity ? '#ff6ad5' : '#fff5cf';
  const haloGrad = ctx.createRadialGradient(orbX, orbY, orbR * 0.35, orbX, orbY, orbR * 2.6);
  haloGrad.addColorStop(0, isNight ? 'rgba(219, 234, 254, 0.92)' : isCity ? 'rgba(255, 110, 210, 0.72)' : 'rgba(255, 248, 210, 0.95)');
  haloGrad.addColorStop(0.4, isNight ? 'rgba(147, 197, 253, 0.26)' : isCity ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255, 210, 100, 0.48)');
  haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = haloGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = orbColor;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal retro sun stripes in Neon City
  if (isCity) {
    ctx.fillStyle = 'rgba(28, 12, 54, 0.55)';
    for (let s = 1; s <= 4; s++) {
      const sy = orbY + orbR * (0.15 + s * 0.18);
      ctx.fillRect(orbX - orbR, sy, orbR * 2, 2 + s * 1.1);
    }
  }

  // 4. Drifting Stylized Clouds
  if (!isCity) {
    drawClouds(ctx, w, h, dt, state.clouds, isNight ? '#cbd5e1' : '#fff8e8', isNight ? 0.32 : 1);
  }

  // 5. Animated Foreground Landscape (City Skyline OR Hills & Sunflowers)
  if (isCity) {
    const horizonY = h * 0.76;
    for (const b of state.buildings) {
      const bx = b.x * w;
      const bw = b.w * w;
      const bh = b.h * h;
      const by = horizonY - bh;
      ctx.fillStyle = b.layer === 0 ? '#140c29' : '#090616';
      ctx.fillRect(bx, by, bw, bh);

      if (b.hasAntenna) {
        ctx.fillStyle = '#090616';
        ctx.fillRect(bx + bw * 0.48, by - 12, 2, 12);
        const blink = Math.sin(t * 4 + b.seed) > 0;
        ctx.fillStyle = blink ? '#f43f5e' : 'rgba(244,63,94,0.25)';
        ctx.beginPath();
        ctx.arc(bx + bw * 0.48 + 1, by - 12, 2.2 + energy.beat * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glowing windows reacting gently to mids & treble
      const padX = bw * 0.16;
      const padY = 6;
      const cellW = (bw - padX * 2) / b.cols;
      const cellH = (bh - padY * 2) / b.rows;
      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c < b.cols; c++) {
          const hash = (b.seed + r * 7 + c * 13) % 11;
          if (hash > 6) continue;
          const isCyan = hash % 2 === 0;
          const pulseA = 0.35 + (energy.mid * 0.4 + energy.treble * 0.35) * ((hash + 1) / 7);
          ctx.fillStyle = isCyan
            ? `rgba(56, 189, 248, ${Math.min(0.95, pulseA)})`
            : `rgba(253, 224, 71, ${Math.min(0.95, pulseA)})`;
          ctx.fillRect(bx + padX + c * cellW + 1, by + padY + r * cellH + 1, Math.max(2, cellW - 3), Math.max(2, cellH - 3));
        }
      }
    }

    // Highway bridge traffic streaks
    ctx.fillStyle = '#070512';
    ctx.fillRect(0, horizonY - 4, w, 8);
    for (const tr of state.traffic) {
      tr.x += dt * tr.speed * tr.dir * (1 + energy.energy * 0.6);
      if (tr.x > 1.06) tr.x = -0.06;
      if (tr.x < -0.06) tr.x = 1.06;
      ctx.fillStyle = tr.color;
      ctx.fillRect(tr.x * w, horizonY - 2, 10, 3);
    }

    // Reflective bay / river ripples at the bottom
    const waterGrad = ctx.createLinearGradient(0, horizonY + 4, 0, h);
    waterGrad.addColorStop(0, '#1e0b36');
    waterGrad.addColorStop(1, '#060410');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY + 4, w, h - horizonY);

    for (let y = horizonY + 10; y < h; y += 7) {
      const waveOffset = Math.sin(y * 0.14 + t * 2.5) * (6 + energy.bass * 16);
      ctx.fillStyle = `rgba(255, 106, 213, ${(0.08 + energy.bass * 0.18).toFixed(3)})`;
      ctx.fillRect(w * 0.25 + waveOffset, y, w * 0.5, 2.2);
    }
  } else {
    // Rolling hills + birds + swaying blooms
    for (const bd of state.birds) {
      bd.x += dt * bd.speed;
      if (bd.x > 1.1) bd.x = -0.1;
      const bx = bd.x * w;
      const by = bd.y * h + Math.sin(t * 2 + bd.phase) * 4;
      const flap = Math.sin(t * 7 + bd.phase) * 4;
      ctx.strokeStyle = isNight ? 'rgba(203, 213, 225, 0.5)' : 'rgba(62, 24, 6, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx - bd.span, by + flap);
      ctx.quadraticCurveTo(bx - bd.span * 0.4, by - 3, bx, by);
      ctx.quadraticCurveTo(bx + bd.span * 0.4, by - 3, bx + bd.span, by + flap);
      ctx.stroke();
    }

    for (const ff of state.fireflies) {
      ff.x += dt * ff.vx * (1 + energy.energy * 1.4);
      ff.y += dt * (ff.vy + Math.sin(t * 2.2 + ff.phase) * 0.018);
      if (ff.x < -0.05) ff.x = 1.05;
      if (ff.x > 1.05) ff.x = -0.05;
      if (ff.y < 0.14) ff.y = 0.74;
      if (ff.y > 0.78) ff.y = 0.18;
      ctx.fillStyle = isNight
        ? `rgba(125, 211, 252, ${0.48 + energy.treble * 0.45})`
        : `rgba(255, 245, 190, ${0.5 + energy.treble * 0.42})`;
      ctx.beginPath();
      ctx.arc(ff.x * w, ff.y * h, ff.r * (0.7 + energy.beat * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = isNight ? '#070f21' : isAlbum ? 'rgba(18, 16, 26, 0.84)' : '#382008';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 14) {
      const nx = (x / w) * Math.PI * 2.4;
      const y = h * 0.76 + Math.sin(nx + 0.6) * (h * 0.036) + Math.cos(nx * 2.1 - t * 0.28) * (h * 0.012);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Multi-petal swaying sunflowers & botanical silhouettes
    const stems = 24;
    const swayBase = Math.sin(t * 1.55) * (5 + energy.bass * 12);
    for (let i = 0; i < stems; i++) {
      const sx = (i / (stems - 1)) * w;
      const stemH = h * (0.12 + ((i * 37) % 11) * 0.011);
      const topX = sx + swayBase * (0.7 + (i % 3) * 0.25);
      const topY = h - stemH;
      const stemColor = isNight ? '#0e1d36' : isAlbum ? 'rgba(28, 22, 34, 0.92)' : '#241404';
      ctx.strokeStyle = stemColor;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(sx, h);
      ctx.quadraticCurveTo(sx + swayBase * 0.4, h - stemH * 0.5, topX, topY);
      ctx.stroke();

      // Stem leaf silhouette
      const leafDir = i % 2 === 0 ? 1 : -1;
      const leafX = (sx + topX) * 0.5 + leafDir * 2;
      const leafY = h - stemH * 0.46;
      ctx.fillStyle = stemColor;
      ctx.beginPath();
      ctx.ellipse(leafX + leafDir * 7, leafY, 7.5, 3.2, leafDir * 0.45, 0, Math.PI * 2);
      ctx.fill();

      const bloomR = 10.5 + (i % 3) * 1.6 + energy.beat * 3;
      const petalCount = 10;
      ctx.fillStyle = isNight ? '#38bdf8' : isAlbum ? pal.accent || '#fbbf24' : '#fbbf24';
      for (let pIdx = 0; pIdx < petalCount; pIdx++) {
        const ang = (pIdx / petalCount) * Math.PI * 2 + t * 0.22 + i * 0.2;
        const px = topX + Math.cos(ang) * (bloomR * 0.62);
        const py = topY + Math.sin(ang) * (bloomR * 0.62);
        ctx.beginPath();
        ctx.ellipse(px, py, bloomR * 0.48, bloomR * 0.24, ang, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isNight ? '#bae6fd' : '#3a1b04';
      ctx.beginPath();
      ctx.arc(topX, topY, bloomR * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isNight ? '#ffffff' : '#66340b';
      ctx.beginPath();
      ctx.arc(topX, topY, bloomR * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Renders an animated Apple iOS Lock Screen studio wallpaper with liquid album orbs,
 * drifting glass dust, and a volumetric beat-reactive Flashlight beam toggle.
 */
export function drawLockscreenBackdrop(
  canvas: HTMLCanvasElement,
  phase: number,
  energy: AudioEnergySnapshot,
  pal: SongPalette,
  flashlightOn: boolean,
): void {
  const w = Math.max(480, Math.round(window.innerWidth * 0.5));
  const h = Math.max(270, Math.round(window.innerHeight * 0.5));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  const minDim = Math.min(w, h);
  ctx.globalCompositeOperation = 'source-over';
  const baseDark = `rgb(${Math.round(pal.darkRgb[0] * 0.45)}, ${Math.round(pal.darkRgb[1] * 0.45)}, ${Math.round(pal.darkRgb[2] * 0.48)})`;
  ctx.fillStyle = baseDark;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'screen';
  const r = pal.baseRgb[0];
  const g = pal.baseRgb[1];
  const b = pal.baseRgb[2];

  // Dynamic orbiting liquid wallpaper blobs
  const blobs: Array<[number, number, number, [number, number, number], number]> = [
    [
      0.28 + Math.sin(phase * 0.42) * 0.16,
      0.34 + Math.cos(phase * 0.31) * 0.15,
      minDim * (0.58 + energy.bass * 0.28),
      [r, g, b],
      0.42 + energy.energy * 0.26,
    ],
    [
      0.74 + Math.cos(phase * 0.36) * 0.15,
      0.66 + Math.sin(phase * 0.44) * 0.14,
      minDim * (0.54 + energy.mid * 0.26),
      [Math.min(255, r + 60), Math.min(255, g + 48), Math.min(255, b + 85)],
      0.35 + energy.beat * 0.24,
    ],
    [
      0.5,
      0.48 + Math.sin(phase * 0.27) * 0.08,
      minDim * (0.46 + energy.beat * 0.32),
      [Math.min(255, r + 90), Math.min(255, g + 80), Math.min(255, b + 65)],
      0.22 + energy.beat * 0.22,
    ],
  ];

  for (const [nx, ny, rad, col, alpha] of blobs) {
    drawCornerGlow(ctx, w, h, w * nx, h * ny, rad, col, Math.min(0.85, alpha));
  }

  // Interactive Flashlight Studio Volumetric Cone behind iPhone
  if (flashlightOn) {
    ctx.save();
    ctx.filter = 'blur(32px)';
    const beamCenter = w * 0.5 + Math.sin(phase * 0.75) * w * 0.18;
    const cone = ctx.createRadialGradient(
      w * 0.36,
      h * 0.92,
      8,
      beamCenter,
      h * 0.24,
      minDim * (0.95 + energy.beat * 0.35),
    );
    const beamA = Math.min(0.68, 0.34 + energy.bass * 0.24 + energy.beat * 0.18);
    cone.addColorStop(0, `rgba(255, 250, 232, ${beamA.toFixed(3)})`);
    cone.addColorStop(0.45, `rgba(255, 238, 185, ${(beamA * 0.42).toFixed(3)})`);
    cone.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(w * 0.3, h);
    ctx.lineTo(beamCenter - w * 0.3, 0);
    ctx.lineTo(beamCenter + w * 0.3, 0);
    ctx.lineTo(w * 0.44, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Rising subtle glass bokeh motes
  for (let i = 0; i < 24; i++) {
    const px = ((i * 0.137 + Math.sin(phase * 0.3 + i) * 0.04) % 1) * w;
    const py = (1 - ((phase * (0.04 + (i % 4) * 0.014) + i * 0.19) % 1.15)) * h;
    const pr = 1.4 + (i % 3) * 1.1 + energy.treble * 1.4;
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.16 + energy.beat * 0.26).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
}

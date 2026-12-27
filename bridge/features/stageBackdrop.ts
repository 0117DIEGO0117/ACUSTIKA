import type { AudioEnergySnapshot, StageMaterial } from '../types';
import type { SongPalette } from '../utils/palette';

export type RgbTuple = [number, number, number];

export interface StageThemePreset {
  id: string;
  label: string;
  swatch: string;
  deep: RgbTuple;
  mid: RgbTuple;
  highlight: RgbTuple;
  accent: string;
}

export const STAGE_THEMES: readonly StageThemePreset[] = [
  {
    id: 'auto',
    label: 'Auto',
    swatch: 'conic-gradient(from 0deg, #ff5f6d, #ffc371, #38ef7d, #3a7bd5, #a855f7, #ff5f6d)',
    deep: [22, 18, 34],
    mid: [64, 46, 86],
    highlight: [168, 108, 72],
    accent: '#ffd875',
  },
  {
    id: 'ember',
    label: 'Ember',
    swatch: 'linear-gradient(135deg, #c2410c, #f97316)',
    deep: [38, 12, 8],
    mid: [138, 44, 14],
    highlight: [232, 114, 34],
    accent: '#ffb35c',
  },
  {
    id: 'ocean',
    label: 'Ocean',
    swatch: 'linear-gradient(135deg, #0369a1, #22d3ee)',
    deep: [7, 24, 44],
    mid: [12, 74, 118],
    highlight: [28, 164, 198],
    accent: '#7ce8ff',
  },
  {
    id: 'forest',
    label: 'Forest',
    swatch: 'linear-gradient(135deg, #065f46, #34d399)',
    deep: [8, 28, 22],
    mid: [14, 88, 62],
    highlight: [36, 152, 108],
    accent: '#7ef0c4',
  },
  {
    id: 'violet',
    label: 'Violet',
    swatch: 'linear-gradient(135deg, #5b21b6, #a855f7)',
    deep: [24, 12, 46],
    mid: [82, 34, 144],
    highlight: [152, 78, 220],
    accent: '#d8b4fe',
  },
  {
    id: 'crimson',
    label: 'Crimson',
    swatch: 'linear-gradient(135deg, #9f1239, #f43f5e)',
    deep: [38, 8, 20],
    mid: [136, 22, 52],
    highlight: [218, 56, 94],
    accent: '#fda4af',
  },
  {
    id: 'gold',
    label: 'Gold',
    swatch: 'linear-gradient(135deg, #92400e, #fbbf24)',
    deep: [34, 22, 8],
    mid: [126, 82, 18],
    highlight: [214, 154, 42],
    accent: '#fde68a',
  },
  {
    id: 'mono',
    label: 'Mono',
    swatch: 'linear-gradient(135deg, #3f3f46, #d4d4d8)',
    deep: [14, 15, 19],
    mid: [48, 52, 62],
    highlight: [108, 114, 128],
    accent: '#f4f4f5',
  },
  {
    id: 'ambilight',
    label: 'Ambilight',
    swatch: 'linear-gradient(135deg, #e11d48, #2563eb)',
    deep: [24, 16, 40],
    mid: [110, 42, 118],
    highlight: [48, 132, 220],
    accent: '#a5b4fc',
  },
  {
    id: 'copper',
    label: 'Copper',
    swatch: 'linear-gradient(135deg, #7c2d12, #ea8c55)',
    deep: [36, 18, 12],
    mid: [122, 58, 34],
    highlight: [198, 112, 74],
    accent: '#fdba74',
  },
  {
    id: 'blue-hour',
    label: 'Blue Hour',
    swatch: 'linear-gradient(135deg, #1e3a8a, #60a5fa)',
    deep: [10, 18, 48],
    mid: [28, 58, 138],
    highlight: [78, 138, 224],
    accent: '#93c5fd',
  },
  {
    id: 'halo',
    label: 'Halo',
    swatch: 'linear-gradient(135deg, #0f766e, #f59e0b)',
    deep: [14, 28, 32],
    mid: [32, 108, 104],
    highlight: [212, 148, 52],
    accent: '#fcd34d',
  },
  {
    id: 'spatial',
    label: 'Spatial',
    swatch: 'linear-gradient(135deg, #312e81, #06b6d4)',
    deep: [14, 14, 42],
    mid: [54, 48, 142],
    highlight: [24, 168, 206],
    accent: '#67e8f9',
  },
  {
    id: 'graffiti',
    label: 'Graffiti',
    swatch: 'linear-gradient(135deg, #be185d, #84cc16)',
    deep: [32, 14, 34],
    mid: [146, 36, 98],
    highlight: [128, 188, 48],
    accent: '#bef264',
  },
];

export interface ResolvedStageColors {
  deep: RgbTuple;
  mid: RgbTuple;
  highlight: RgbTuple;
  accent: string;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function mixRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function boostRgb(rgb: RgbTuple, factor: number): RgbTuple {
  return [
    Math.min(255, rgb[0] * factor),
    Math.min(255, rgb[1] * factor),
    Math.min(255, rgb[2] * factor),
  ];
}

export function resolveStageColors(
  themeId: string,
  palette: SongPalette,
  albumBackdrop: boolean,
): ResolvedStageColors {
  const preset = STAGE_THEMES.find((t) => t.id === themeId) ?? STAGE_THEMES[0];
  if (themeId === 'auto') {
    const deep = boostRgb(palette.darkRgb, 0.9);
    const mid = palette.baseRgb;
    const highlight = boostRgb(palette.baseRgb, 1.48);
    return {
      deep,
      mid,
      highlight,
      accent: palette.accent || preset.accent,
    };
  }

  if (albumBackdrop) {
    return {
      deep: mixRgb(preset.deep, palette.darkRgb, 0.35),
      mid: mixRgb(preset.mid, palette.baseRgb, 0.38),
      highlight: mixRgb(preset.highlight, boostRgb(palette.baseRgb, 1.35), 0.35),
      accent: preset.accent,
    };
  }

  return {
    deep: preset.deep,
    mid: preset.mid,
    highlight: preset.highlight,
    accent: preset.accent,
  };
}

export interface StageBackdropRenderParams {
  material: StageMaterial;
  colors: ResolvedStageColors;
  isPlaying: boolean;
  intensity: number;
}

interface Ripple {
  nx: number;
  ny: number;
  age: number;
  maxAge: number;
}

export interface StageBackdropController {
  setParams: (next: StageBackdropRenderParams) => void;
  spawnRipple: (normX: number, normY: number) => void;
  setActive: (active: boolean) => void;
  destroy: () => void;
}

function rgba(rgb: RgbTuple, alpha: number): string {
  return `rgba(${clampByte(rgb[0])}, ${clampByte(rgb[1])}, ${clampByte(rgb[2])}, ${alpha})`;
}

export function createStageBackdropController(
  canvas: HTMLCanvasElement,
  getEnergy?: () => AudioEnergySnapshot,
): StageBackdropController {
  const ctx = canvas.getContext('2d', { alpha: false });
  let params: StageBackdropRenderParams = {
    material: 'liquid-glass',
    colors: {
      deep: [18, 22, 42],
      mid: [42, 54, 96],
      highlight: [94, 122, 188],
      accent: '#ffd875',
    },
    isPlaying: false,
    intensity: 1,
  };

  let curDeep: RgbTuple = [...params.colors.deep];
  let curMid: RgbTuple = [...params.colors.mid];
  let curHighlight: RgbTuple = [...params.colors.highlight];

  const ripples: Ripple[] = [];
  let active = false;
  let rafId = 0;
  let phase = 0;
  let lastTs = performance.now();

  const resize = () => {
    const scale = 0.25;
    const w = Math.max(240, Math.round(window.innerWidth * scale));
    const h = Math.max(140, Math.round(window.innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  };
  resize();
  window.addEventListener('resize', resize);

  const drawOrb = (
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    rgb: RgbTuple,
    alpha: number,
  ) => {
    const g = c.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, rgba(rgb, alpha));
    g.addColorStop(0.55, rgba(rgb, alpha * 0.42));
    g.addColorStop(1, rgba(rgb, 0));
    c.fillStyle = g;
    c.fillRect(0, 0, canvas.width, canvas.height);
  };

  const renderFrame = (now: number) => {
    if (!active || !ctx) {
      rafId = 0;
      return;
    }

    const dt = Math.min(0.06, Math.max(0.008, (now - lastTs) / 1000));
    lastTs = now;

    const energy = getEnergy?.();
    const bassBoost = energy ? energy.bass * 0.55 + energy.beat * 0.45 : 0;
    const midBoost = energy ? energy.mid * 0.45 : 0;

    const motionScale =
      (params.isPlaying ? 1.0 + bassBoost * 0.85 : 0.42) *
      Math.max(0.25, Math.min(2.0, params.intensity));
    phase += dt * motionScale;

    const lerpRate = Math.min(1, dt * 3.2);
    curDeep = mixRgb(curDeep, params.colors.deep, lerpRate);
    curMid = mixRgb(curMid, params.colors.mid, lerpRate);
    curHighlight = mixRgb(curHighlight, params.colors.highlight, lerpRate);

    const w = canvas.width;
    const h = canvas.height;
    const minDim = Math.min(w, h);

    // Base rich gradient
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, rgba(curDeep, 1));
    bgGrad.addColorStop(0.55, rgba(curMid, 0.94));
    bgGrad.addColorStop(1, rgba(curDeep, 1));
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Multi-orb luminous blooms shared across Liquid Glass / Water / Fluid
    ctx.globalCompositeOperation = 'screen';
    const orb1X = w * (0.28 + Math.sin(phase * 0.55) * 0.16);
    const orb1Y = h * (0.44 + Math.cos(phase * 0.42) * 0.18);
    drawOrb(ctx, orb1X, orb1Y, minDim * (0.85 + bassBoost * 0.24), curHighlight, Math.min(0.88, 0.62 + bassBoost * 0.22));

    const orb2X = w * (0.74 + Math.cos(phase * 0.37) * 0.15);
    const orb2Y = h * (0.58 + Math.sin(phase * 0.49) * 0.2);
    drawOrb(ctx, orb2X, orb2Y, minDim * (0.9 + midBoost * 0.18), curMid, Math.min(0.82, 0.58 + midBoost * 0.18));

    const orb3X = w * (0.52 + Math.sin(phase * 0.28 + 1.4) * 0.24);
    const orb3Y = h * (0.22 + Math.cos(phase * 0.33 + 0.7) * 0.14);
    drawOrb(ctx, orb3X, orb3Y, minDim * (0.72 + bassBoost * 0.2), boostRgb(curHighlight, 1.15), Math.min(0.65, 0.38 + bassBoost * 0.2));

    if (params.material === 'water') {
      // Animated wave interference bands and caustic filaments
      for (let band = 0; band < 4; band++) {
        ctx.beginPath();
        const baseY = h * (0.22 + band * 0.2);
        const amp = minDim * (0.045 + band * 0.01 + bassBoost * 0.025);
        const freq = 2.6 + band * 0.7;
        const speed = phase * (1.1 + band * 0.25);

        for (let x = 0; x <= w; x += 6) {
          const nx = (x / w) * Math.PI * freq;
          const y =
            baseY +
            Math.sin(nx + speed) * amp +
            Math.cos(nx * 1.7 - speed * 0.8) * (amp * 0.5);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rgba(boostRgb(curHighlight, 1.3), 0.13);
        ctx.lineWidth = Math.max(2, minDim * 0.032);
        ctx.stroke();
      }

      // Interactive concentric water ripples on click/splash
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rip = ripples[i];
        rip.age += dt;
        if (rip.age >= rip.maxAge) {
          ripples.splice(i, 1);
          continue;
        }
        const progress = rip.age / rip.maxAge;
        const radius = progress * minDim * 0.95;
        const alpha = (1 - progress) * 0.32;
        ctx.beginPath();
        ctx.arc(rip.nx * w, rip.ny * h, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.lineWidth = Math.max(1.5, minDim * 0.018 * (1 - progress));
        ctx.stroke();
      }
    } else if (params.material === 'fluid') {
      // Extra organic aurora ribbons
      const orb4X = w * (0.5 + Math.cos(phase * 0.65) * 0.32);
      const orb4Y = h * (0.78 + Math.sin(phase * 0.58) * 0.14);
      drawOrb(ctx, orb4X, orb4Y, minDim * 0.78, boostRgb(curHighlight, 1.25), 0.44);
    } else {
      // Liquid Glass: crisp drifting caustic light arc
      const glintX = w * (0.5 + Math.sin(phase * 0.35) * 0.28);
      const glintY = h * (0.35 + Math.cos(phase * 0.31) * 0.12);
      drawOrb(ctx, glintX, glintY, minDim * 0.58, [255, 248, 236], 0.14);
    }

    rafId = window.requestAnimationFrame(renderFrame);
  };

  return {
    setParams(next) {
      params = next;
    },
    spawnRipple(normX, normY) {
      if (ripples.length >= 6) ripples.shift();
      ripples.push({
        nx: Math.max(0, Math.min(1, normX)),
        ny: Math.max(0, Math.min(1, normY)),
        age: 0,
        maxAge: 1.8,
      });
    },
    setActive(nextActive) {
      if (active === nextActive) return;
      active = nextActive;
      if (active && !rafId) {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(renderFrame);
      } else if (!active && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    destroy() {
      active = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      window.removeEventListener('resize', resize);
    },
  };
}

export interface SongPalette {
  bgPrimary: string;
  bgSecondary: string;
  bgGlow: string;
  accent: string;
  accentSoft: string;
  baseRgb: [number, number, number];
  darkRgb: [number, number, number];
}

export const DEFAULT_PALETTE: SongPalette = {
  bgPrimary: '#131629',
  bgSecondary: '#0a0b14',
  bgGlow: 'rgba(98, 122, 232, 0.34)',
  accent: '#a9bfff',
  accentSoft: 'rgba(169, 191, 255, 0.22)',
  baseRgb: [36, 42, 74],
  darkRgb: [18, 22, 42],
};

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s * 100, l * 100];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function sampleImageAverageRgb(url: string): Promise<[number, number, number] | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const done = (val: [number, number, number] | null) => {
      img.onload = null;
      img.onerror = null;
      resolve(val);
    };
    const timeout = window.setTimeout(() => done(null), 4000);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return done(null);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [, s] = rgbToHsl(r, g, b);
          const w = 1 + s / 40;
          rSum += r * w;
          gSum += g * w;
          bSum += b * w;
          weightSum += w;
        }
        if (!weightSum) return done(null);
        done([rSum / weightSum, gSum / weightSum, bSum / weightSum]);
      } catch {
        done(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      done(null);
    };
    img.src = url;
  });
}

const paletteCache = new Map<string, SongPalette>();

export async function extractSongPalette(imageUrl?: string | null): Promise<SongPalette> {
  if (!imageUrl) return DEFAULT_PALETTE;
  const cached = paletteCache.get(imageUrl);
  if (cached) return cached;

  const avg = await sampleImageAverageRgb(imageUrl);
  if (!avg) return DEFAULT_PALETTE;

  const [h, s, l] = rgbToHsl(avg[0], avg[1], avg[2]);
  const baseSat = Math.min(Math.max(s, 28), 72);
  const primaryL = Math.min(Math.max(l * 0.45, 14), 24);
  const primaryRgb = hslToRgb(h, baseSat, primaryL);
  const secondaryRgb = hslToRgb(h + 24, baseSat, Math.min(primaryL * 0.55, 13));
  const glowRgb = hslToRgb(h, Math.max(s, 55), Math.min(Math.max(l, 45), 62));
  const accentRgb = hslToRgb(h, Math.max(s, 65), 74);

  const albumThemeRgb = hslToRgb(h, Math.min(Math.max(s, 20), 75), Math.min(Math.max(l * 0.65, 16), 34));
  const albumDarkRgb = hslToRgb(h, Math.min(Math.max(s, 20), 75), Math.min(Math.max(l * 0.4, 8), 20));

  const palette: SongPalette = {
    bgPrimary: rgbToHex(...primaryRgb),
    bgSecondary: rgbToHex(...secondaryRgb),
    bgGlow: `rgba(${glowRgb[0]}, ${glowRgb[1]}, ${glowRgb[2]}, 0.38)`,
    accent: rgbToHex(...accentRgb),
    accentSoft: `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.22)`,
    baseRgb: albumThemeRgb,
    darkRgb: albumDarkRgb,
  };
  if (paletteCache.size > 40) paletteCache.clear();
  paletteCache.set(imageUrl, palette);
  return palette;
}

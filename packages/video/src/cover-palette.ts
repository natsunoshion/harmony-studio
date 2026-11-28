export type Swatch = { h: number; s: number; l: number };

const PRESETS: Record<"claude" | "slate", Swatch[]> = {
  claude: [
    { h: 18, s: 0.62, l: 0.58 },
    { h: 36, s: 0.55, l: 0.62 },
    { h: 200, s: 0.3, l: 0.6 },
  ],
  slate: [
    { h: 212, s: 0.4, l: 0.56 },
    { h: 190, s: 0.42, l: 0.58 },
    { h: 250, s: 0.28, l: 0.62 },
  ],
};
const NEUTRAL: Swatch[] = [
  { h: 220, s: 0.35, l: 0.6 },
  { h: 280, s: 0.25, l: 0.62 },
  { h: 190, s: 0.3, l: 0.6 },
];

function toHsl(r: number, g: number, b: number): Swatch {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2,
    d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return { h: h < 0 ? h + 360 : h, s, l };
}

const cache = new Map<string, Swatch[]>();

/** Up to three dominant, distinct hues of an image (weighted towards saturated mid-tones). */
export function extractSwatches(src: string): Promise<Swatch[]> {
  const hit = cache.get(src);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => resolve(NEUTRAL);
    img.onload = () => {
      const size = 48;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(NEUTRAL);
      ctx.drawImage(img, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;
      const bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0, s: 0, l: 0 }));
      for (let i = 0; i < data.length; i += 4) {
        const p = toHsl(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
        const w = p.s * Math.max(0, 1 - Math.abs(p.l - 0.55) * 1.5);
        if (w < 0.05) continue;
        const bin = bins[Math.floor(p.h / 15) % 24];
        const rad = (p.h * Math.PI) / 180;
        bin.w += w;
        bin.x += Math.cos(rad) * w;
        bin.y += Math.sin(rad) * w;
        bin.s += p.s * w;
        bin.l += p.l * w;
      }
      const ranked = bins
        .filter((b) => b.w > 0)
        .map((b) => ({
          w: b.w,
          h: ((Math.atan2(b.y, b.x) * 180) / Math.PI + 360) % 360,
          s: b.s / b.w,
          l: b.l / b.w,
        }))
        .sort((a, b) => b.w - a.w);
      const picked: Swatch[] = [];
      const total = ranked.reduce((sum, b) => sum + b.w, 0);
      for (const b of ranked) {
        if (picked.length === 3) break;
        if (b.w < total * 0.04) break;
        if (picked.some((p) => Math.min(Math.abs(p.h - b.h), 360 - Math.abs(p.h - b.h)) < 28)) continue;
        picked.push({ h: b.h, s: b.s, l: b.l });
      }
      while (picked.length < 3) {
        const base = picked[0] ?? NEUTRAL[0];
        picked.push({ h: (base.h + 40 * picked.length) % 360, s: base.s * 0.7, l: base.l });
      }
      cache.set(src, picked);
      resolve(picked);
    };
    img.src = src;
  });
}

export function presetSwatches(palette: "cover" | "claude" | "slate") {
  return palette === "cover" ? null : PRESETS[palette];
}

export const NEUTRAL_SWATCHES = NEUTRAL;

export const hslStr = ({ h, s, l }: Swatch, alpha = 1) =>
  `hsl(${Math.round(h)} ${Math.round(Math.min(1, s) * 100)}% ${Math.round(Math.min(1, l) * 100)}% / ${alpha})`;

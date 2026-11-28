import { loadFont } from "@remotion/fonts";

export const HEAVY = '"Harmony Sans Heavy", "Harmony Sans Chinese", sans-serif';
export const BOLD = '"Harmony Sans Bold", "Harmony Sans Chinese", sans-serif';
export const MEDIUM = '"Harmony Sans Chinese", sans-serif';

let fontsReady: Promise<unknown> | undefined;
/** The cover fonts are large, so only stills that need them load them. */
export function loadCoverFonts() {
  fontsReady ??= Promise.all([
    loadFont({
      family: "Harmony Sans Heavy",
      url: new URL("../fonts/SourceHanSansSC-Heavy.woff2", import.meta.url).href,
      weight: "900",
    }),
    loadFont({
      family: "Harmony Sans Bold",
      url: new URL("../fonts/SourceHanSansSC-Bold.woff2", import.meta.url).href,
      weight: "700",
    }),
  ]).then(() => document.fonts.ready);
  return fontsReady;
}

let ctx: CanvasRenderingContext2D | null | undefined;
function width(text: string, font: string, weight: number, px: number, tracking: number) {
  ctx ??= typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!ctx) return [...text].length * px;
  ctx.font = `${weight} ${px}px ${font}`;
  return ctx.measureText(text).width + [...text].length * px * tracking;
}

const NO_LINE_START = /^[，。、；：！？）」』”’》〉,.;:!?)\]ー〜~…]/;

/** Best place to cut a line in two: balanced widths, preferring spaces and punctuation. */
function splitBalanced(text: string, measure: (s: string) => number) {
  const chars = [...text];
  let best = { cost: Infinity, at: Math.ceil(chars.length / 2) };
  for (let i = 1; i < chars.length; i++) {
    const left = chars.slice(0, i).join("").trimEnd();
    const right = chars.slice(i).join("").trimStart();
    if (!left || !right || NO_LINE_START.test(right)) continue;
    // Don't break inside a Latin word.
    if (/[A-Za-z0-9]/.test(chars[i - 1]) && /[A-Za-z0-9]/.test(chars[i])) continue;
    const imbalance = Math.abs(measure(left) - measure(right)) / measure(text);
    const natural = /\s/.test(chars[i - 1]) || /[、，,·・\-–—/]/.test(chars[i - 1]) ? -0.12 : 0;
    const cost = imbalance + natural;
    if (cost < best.cost) best = { cost, at: i };
  }
  return [chars.slice(0, best.at).join("").trimEnd(), chars.slice(best.at).join("").trimStart()];
}

export type Fitted = { px: number; lines: string[] };

/**
 * Largest font size (within [min, max]) that fits `text` into `boxWidth`, on one line or, when
 * that would be much smaller, on two balanced lines.
 */
export function fitText(
  text: string,
  opts: { font: string; weight: number; boxWidth: number; max: number; min: number; tracking?: number; allowTwo?: boolean },
): Fitted {
  const t = opts.tracking ?? 0;
  const at100 = (s: string) => width(s, opts.font, opts.weight, 100, t);
  const one = Math.min(opts.max, (opts.boxWidth / Math.max(1, at100(text))) * 100);
  if (!opts.allowTwo || one >= opts.max * 0.82 || [...text].length < 5)
    return { px: Math.max(opts.min, Math.floor(one)), lines: [text] };
  const lines = splitBalanced(text, at100);
  const two = Math.min(opts.max, (opts.boxWidth / Math.max(...lines.map(at100))) * 100);
  return two > one * 1.3
    ? { px: Math.max(opts.min, Math.floor(two)), lines }
    : { px: Math.max(opts.min, Math.floor(one)), lines: [text] };
}

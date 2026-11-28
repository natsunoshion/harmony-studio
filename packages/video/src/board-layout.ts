import { wrapsCardSymbol, analyze, keyAt, functionColors, type Project } from "@harmony/core";

export type BoardRow = { start: number; end: number };

export const ROWS_PER_PAGE = 2;

/** One row per score line so the board lines up with what the score shows; 4-bar rows otherwise. */
export function boardRows(project: Project): BoardRow[] {
  const duration = project.meta.durationSec;
  let starts = [...project.videoSettings.scoreCues]
    .map((c) => c.start)
    .sort((a, b) => a - b);
  if (!starts.length) {
    const downbeats = project.grid.downbeats;
    starts = downbeats.filter((_, i) => i % 4 === 0);
    if (!starts.length) {
      starts = [];
      for (let t = 0; t < duration; t += 10) starts.push(t);
    }
  }
  starts = starts.filter((t, i) => t < duration && (i === 0 || t - starts[i - 1] > 0.05));
  if (!starts.length || starts[0] > 0.5) starts.unshift(0);
  else starts[0] = 0;
  return starts.map((start, i) => ({ start, end: starts[i + 1] ?? duration }));
}

export function rowIndexAt(rows: BoardRow[], time: number) {
  let idx = 0;
  for (let i = 0; i < rows.length; i++) if (rows[i].start <= time) idx = i;
  return idx;
}

export type BoardCard = {
  id: string;
  ids: string[];
  symbol: string;
  wrap: boolean;
  roman: string;
  color: string;
  start: number;
  end: number;
};

export function rowCards(project: Project, row: BoardRow): BoardCard[] {
  const cards: BoardCard[] = [];
  const rowDur = Math.max(0.1, row.end - row.start);
  const sliver = Math.min(0.18, rowDur * 0.025);
  for (const c of [...project.chords].sort((a, b) => a.start - b.start)) {
    if (c.end <= row.start + 0.001 || c.start >= row.end - 0.001) continue;
    // Ignore tiny boundary slivers when a chord from an adjacent row overhangs by a few tens of ms
    if (c.start < row.start - 0.02 && c.end - row.start < sliver) continue;
    if (c.end > row.end + 0.02 && row.end - c.start < sliver) continue;
    const key = keyAt(project, c.start);
    const prev = cards.at(-1);
    const wrap = wrapsCardSymbol(project.id, c);
    if (prev && prev.wrap === wrap && prev.symbol === c.symbol && Math.abs(prev.end - c.start) < 0.001) {
      prev.end = Math.min(row.end, c.end);
      prev.ids.push(c.id);
      continue;
    }
    const a = analyze(c, key);
    cards.push({
      id: c.id,
      ids: [c.id],
      wrap,
      symbol: c.symbol,
      roman: a.roman,
      color: functionColors[a.func],
      start: Math.max(row.start, c.start),
      end: Math.min(row.end, c.end),
    });
  }
  // If we trimmed a tiny boundary sliver at either edge, snap the first/last card cleanly to the row boundary
  if (cards.length > 0) {
    if (cards[0].start - row.start > 0 && cards[0].start - row.start < sliver) {
      cards[0].start = row.start;
    }
    const last = cards.at(-1)!;
    if (row.end - last.end > 0 && row.end - last.end < sliver) {
      last.end = row.end;
    }
  }
  return cards;
}

/** Height/width of the score viewBox that ScoreRow uses with compactVertical (union of all rows). */
export function scoreUnionRatio(settings: Project["videoSettings"]) {
  const rows = settings.scoreCues.flatMap((c) => {
    const sh = settings.scoreSheets.find((s) => s.id === c.sheetId);
    if (!sh) return [];
    const x = c.anchorX ?? c.left;
    const y = (c.anchorY ?? (c.top + c.bottom) / 2) / sh.aspect;
    return [{ left: x - c.left, right: c.right - x, above: y - c.top / sh.aspect, below: c.bottom / sh.aspect - y }];
  });
  if (!rows.length) return 0;
  const w = Math.max(...rows.map((r) => r.left), 1) + Math.max(...rows.map((r) => r.right), 1);
  const h = Math.max(...rows.map((r) => r.above), 1) + Math.max(...rows.map((r) => r.below), 1);
  return h / w;
}

export const NOTE_LINE = 34;
const NOTE_PAD_X = 29;
const NOTE_PAD_Y = 11;
export const LEADER = 22;
export const LANE_GAP = 12;
export const BAND_MIN = 8;

// Real glyph widths of the note font; falls back to estimates where no canvas exists (tests).
let measureCtx: CanvasRenderingContext2D | null | undefined;
const widthCache = new Map<string, number>();
function measure(text: string, fontPx: number): number | null {
  if (measureCtx === undefined)
    measureCtx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measureCtx) return null;
  const key = `${fontPx}|${text}`;
  let w = widthCache.get(key);
  if (w === undefined) {
    measureCtx.font = `500 ${fontPx}px "Harmony Chinese", "Source Han Serif SC", serif`;
    w = measureCtx.measureText(text).width + [...text].length * fontPx * 0.02;
    widthCache.set(key, w);
  }
  return w;
}
/** Call once web fonts finish loading so cached fallback widths are dropped. */
export function resetTextMetrics() {
  widthCache.clear();
}

/** Greedy line breaking: CJK characters break anywhere (except before closing punctuation), Latin runs at spaces. */
function countLines(text: string, fontPx: number, inner: number) {
  // Closing punctuation never starts a line, so it travels with the glyph before it.
  const tokens = text.match(/[\u2e80-\uffff][，。、；：！？）」』”’》〉,.;:!?)]*|[^\s\u2e80-\uffff]+\s*|\s+/g) ?? [];
  let lines = 1;
  let x = 0;
  for (const tok of tokens) {
    const w = measure(tok, fontPx)!;
    if (x > 0 && x + w - (/\s$/.test(tok) ? measure(" ", fontPx)! : 0) > inner) {
      lines++;
      x = w;
    } else x += w;
  }
  return lines;
}

export function noteLines(n: PlacedNote, fontPx: number, maxLines: number) {
  const inner = Math.max(40, n.width - NOTE_PAD_X) - 2;
  const lines =
    measure("", fontPx) === null
      ? Math.ceil((noteNaturalWidth(n.text, fontPx) - 40) / inner)
      : countLines(n.text, fontPx, inner);
  return Math.min(maxLines, Math.max(1, lines));
}

const boxHeight = (n: PlacedNote, fontPx: number, maxLines: number) =>
  noteLines(n, fontPx, maxLines) * NOTE_LINE + NOTE_PAD_Y;

/**
 * Bottom offset of every note box. Upper-lane boxes clear any lower-lane box within a generous
 * horizontal margin so active card padding/shadows never clip or collide.
 */
export function noteBottoms(placed: PlacedNote[], fontPx: number, maxLines: number) {
  return placed.map((n) => {
    if (n.lane === 0) return LEADER;
    const under = placed.filter(
      (m) => m.lane === 0 && m.x < n.x + n.width + NOTE_GAP && m.x + m.width + NOTE_GAP > n.x,
    );
    return under.length ? LEADER + Math.max(...under.map((m) => boxHeight(m, fontPx, maxLines))) + LANE_GAP : LEADER;
  });
}

/**
 * Height the row reserves for its notes. Boxes starting at or right of `rise.fromX` may poke up by
 * `rise.by` into free space above the row (e.g. beside a label sitting at the left).
 */
export function bandHeight(
  placed: PlacedNote[],
  fontPx: number,
  maxLines: number,
  rise?: { fromX: number; by: number },
) {
  if (!placed.length) return BAND_MIN;
  const bottoms = noteBottoms(placed, fontPx, maxLines);
  const tops = placed.map((n, i) => {
    const top = bottoms[i] + boxHeight(n, fontPx, maxLines) + 4;
    return rise && n.x >= rise.fromX ? top - rise.by : top;
  });
  return Math.max(BAND_MIN, ...tops);
}

export type BoardNote = {
  id: string;
  text: string;
  start: number;
  end: number;
  anchor: number;
  color: string;
};

export type PlacedNote = BoardNote & { ax: number; x: number; width: number; lane: 0 | 1 };

const NOTE_GAP = 34;
const NOTE_MIN = 210;
const NOTE_MAX = 760;
// How far an upper-lane box may drift right of its anchor before the elbow gets confusing.
const UP_DRIFT = 48;

/** Estimated rendered width of a note at the board's annotation font size. */
export function noteNaturalWidth(text: string, fontPx: number) {
  const real = measure(text, fontPx);
  if (real !== null) return real + 40;
  let units = 0;
  for (const ch of text) units += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.62;
  return units * fontPx * 1.05 + 40;
}

/** Narrowest box width whose text really breaks into at most `lines` lines. */
function widthForLines(text: string, fontPx: number, lines: number) {
  const natural = noteNaturalWidth(text, fontPx);
  let w = (natural - 40) / lines + NOTE_PAD_X + 8;
  if (measure("", fontPx) === null) return w;
  while (w < NOTE_MAX && countLines(text, fontPx, w - NOTE_PAD_X - 2) > lines) w += 6;
  return w;
}

type Strategy = { compact: boolean; lift: boolean };
const STRATEGIES: Strategy[] = [
  { compact: false, lift: false },
  { compact: false, lift: true },
  { compact: true, lift: true },
];

/**
 * Tries a few greedy placements and keeps the shortest band. Lifting a note to the upper lane
 * is only worth it when it actually saves height; long elbows and clipped lines cost extra.
 */
export function placeNotes(notes: BoardNote[], width: number, toX: (t: number) => number, fontPx: number): PlacedNote[] {
  let best: PlacedNote[] = [];
  let bestScore = Infinity;
  for (const strategy of STRATEGIES) {
    const placed = placeGreedy(notes, width, toX, fontPx, strategy);
    const overflow = placed.reduce((sum, n) => sum + Math.max(0, noteLines(n, fontPx, 99) - 4), 0);
    const elbows = placed.reduce((sum, n) => sum + Math.max(0, n.x - n.ax, n.ax - n.x - n.width), 0);
    const lifted = placed.filter((n) => n.lane === 1).length;
    const score = bandHeight(placed, fontPx, 4) + 80 * overflow + 0.05 * elbows + 8 * lifted;
    if (score < bestScore) {
      best = placed;
      bestScore = score;
    }
  }
  return best;
}

function placeGreedy(
  notes: BoardNote[],
  width: number,
  toX: (t: number) => number,
  fontPx: number,
  { compact, lift }: Strategy,
): PlacedNote[] {
  const sorted = [...notes].sort((a, b) => a.anchor - b.anchor);
  const placed: PlacedNote[] = [];
  let end0 = -Infinity;
  let end1 = -Infinity;
  let upLeader = -Infinity;
  sorted.forEach((n, i) => {
    const ax = Math.max(0, Math.min(width, toX(n.anchor)));
    const nextAx = i + 1 < sorted.length ? Math.min(width, toX(sorted[i + 1].anchor)) : width + NOTE_GAP;
    const natural = noteNaturalWidth(n.text, fontPx);
    const twoLine = widthForLines(n.text, fontPx, 2);
    const want = Math.min(NOTE_MAX, width, Math.max(NOTE_MIN, compact && natural > NOTE_MIN ? twoLine : natural));
    const x0 = Math.max(ax, end0 + NOTE_GAP, upLeader + NOTE_GAP / 2);
    if (Math.min(nextAx - NOTE_GAP, width) - x0 >= want) {
      placed.push({ ...n, ax, x: x0, width: want, lane: 0 });
      end0 = x0 + want;
      return;
    }
    const x1 = Math.max(end1 + NOTE_GAP, Math.min(ax, width - want));
    if (lift && end0 + NOTE_GAP / 2 <= ax && x1 - ax <= UP_DRIFT && x1 + NOTE_MIN <= width) {
      const w = Math.min(want, width - x1);
      placed.push({ ...n, ax, x: x1, width: w, lane: 1 });
      end1 = x1 + w;
      upLeader = ax;
      return;
    }
    // Squeezed: keep a readable width (two lines when lifting is allowed, three otherwise)
    // and push the following notes right instead.
    const floor = lift ? twoLine : widthForLines(n.text, fontPx, 3);
    const target = Math.min(want, Math.max(NOTE_MIN, floor, nextAx - NOTE_GAP - x0));
    let x = x0;
    if (x + target > width) x = Math.max(end0 + NOTE_GAP, upLeader + NOTE_GAP / 2, width - target);
    const w = Math.max(80, Math.min(target, width - x));
    placed.push({ ...n, ax, x, width: w, lane: 0 });
    end0 = x + w;
  });
  return placed;
}

export function overviewLines(text: string, fontPx: number, width: number, maxLines = 3) {
  return Math.min(maxLines, Math.max(1, Math.ceil((noteNaturalWidth(text, fontPx) - 40) / width)));
}

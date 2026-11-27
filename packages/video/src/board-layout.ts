import { analyze, keyAt, functionColors, type Project } from "@harmony/core";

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
  roman: string;
  color: string;
  start: number;
  end: number;
};

export function rowCards(project: Project, row: BoardRow): BoardCard[] {
  const cards: BoardCard[] = [];
  for (const c of [...project.chords].sort((a, b) => a.start - b.start)) {
    if (c.end <= row.start + 0.001 || c.start >= row.end - 0.001) continue;
    const key = keyAt(project, c.start);
    const prev = cards.at(-1);
    if (prev && prev.symbol === c.symbol && Math.abs(prev.end - c.start) < 0.001) {
      prev.end = Math.min(row.end, c.end);
      prev.ids.push(c.id);
      continue;
    }
    const a = analyze(c, key);
    cards.push({
      id: c.id,
      ids: [c.id],
      symbol: c.symbol,
      roman: a.roman,
      color: functionColors[a.func],
      start: Math.max(row.start, c.start),
      end: Math.min(row.end, c.end),
    });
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
const NOTE_CHROME = 9 + 22;
export const BAND_MIN = 24;

export function noteLines(n: PlacedNote, fontPx: number, maxLines: number) {
  const text = noteNaturalWidth(n.text, fontPx) - 34;
  return Math.min(maxLines, Math.max(1, Math.ceil(text / Math.max(40, n.width - NOTE_PAD_X))));
}

export function bandHeight(placed: PlacedNote[], fontPx: number, maxLines: number) {
  if (!placed.length) return BAND_MIN;
  return Math.max(BAND_MIN, Math.max(...placed.map((n) => noteLines(n, fontPx, maxLines))) * NOTE_LINE + NOTE_CHROME + 4);
}

export type BoardNote = {
  id: string;
  text: string;
  start: number;
  end: number;
  anchor: number;
  color: string;
};

export type PlacedNote = BoardNote & { ax: number; x: number; width: number };

const NOTE_GAP = 18;
const NOTE_MIN = 210;
const NOTE_MAX = 600;

/** Estimated rendered width of a note at the board's annotation font size. */
export function noteNaturalWidth(text: string, fontPx: number) {
  let units = 0;
  for (const ch of text) units += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.62;
  return units * fontPx * 1.05 + 40;
}

/**
 * Left-to-right placement in a single lane: each note starts at its anchor (or right after the
 * previous note), takes its natural width up to NOTE_MAX, and never runs past the next anchor or the row end.
 */
export function placeNotes(notes: BoardNote[], width: number, toX: (t: number) => number, fontPx: number): PlacedNote[] {
  const sorted = [...notes].sort((a, b) => a.anchor - b.anchor);
  const placed: PlacedNote[] = [];
  let prevEnd = -Infinity;
  sorted.forEach((n, i) => {
    const ax = Math.max(0, Math.min(width, toX(n.anchor)));
    const nextAx = i + 1 < sorted.length ? toX(sorted[i + 1].anchor) : width;
    const want = Math.min(NOTE_MAX, Math.max(NOTE_MIN, noteNaturalWidth(n.text, fontPx)));
    let x = Math.max(ax, prevEnd + NOTE_GAP);
    const limit = Math.max(nextAx - NOTE_GAP, x + NOTE_MIN);
    let w = Math.min(want, limit - x, width - x);
    if (w < NOTE_MIN) {
      x = Math.max(prevEnd + NOTE_GAP, width - NOTE_MIN);
      w = Math.max(80, width - x);
    }
    placed.push({ ...n, ax, x, width: w });
    prevEnd = x + w;
  });
  return placed;
}

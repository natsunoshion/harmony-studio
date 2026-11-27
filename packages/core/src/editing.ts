import { type Project, type ChordEvent } from "./schema";
export type Snap = "Bar" | "Beat" | "½ Beat" | "Off";
export function gridPoints(p: Project, snap: Snap): number[] {
  const beats = p.grid.beats;
  if (snap === "Bar")
    return [...new Set([0, ...p.grid.downbeats, p.meta.durationSec])].sort(
      (a, b) => a - b,
    );
  if (snap === "½ Beat")
    return [
      ...new Set([
        0,
        ...beats.flatMap((b, i) =>
          i < beats.length - 1 ? [b, (b + beats[i + 1]) / 2] : [b],
        ),
        p.meta.durationSec,
      ]),
    ].sort((a, b) => a - b);
  return [...new Set([0, ...beats, p.meta.durationSec])].sort((a, b) => a - b);
}
export function snapTime(p: Project, time: number, snap: Snap) {
  const t = Math.max(0, Math.min(p.meta.durationSec, time));
  return snap === "Off"
    ? t
    : gridPoints(p, snap).reduce(
        (best, b) => (Math.abs(b - t) < Math.abs(best - t) ? b : best),
        0,
      );
}
export function nextPoint(p: Project, time: number, snap: Snap) {
  return (
    gridPoints(p, snap).find((b) => b > time + 0.001) ?? p.meta.durationSec
  );
}
export function insertChords(
  existing: ChordEvent[],
  incoming: ChordEvent[],
): ChordEvent[] {
  let result = existing.map((c) => ({ ...c }));
  for (const c of incoming) {
    result = result.flatMap((old) => {
      if (old.end <= c.start || old.start >= c.end) return [old];
      const parts: ChordEvent[] = [];
      if (old.start < c.start) parts.push({ ...old, end: c.start });
      if (old.end > c.end)
        parts.push({ ...old, id: crypto.randomUUID(), start: c.end });
      return parts;
    });
    result.push(c);
  }
  return result.sort((a, b) => a.start - b.start);
}
export function beatPosition(p: Project, t: number): number {
  const b = p.grid.beats;
  let i = b.findIndex((x) => x > t);
  if (i < 0) i = b.length - 1;
  else i = Math.max(1, i);
  return i - 1 + (t - b[i - 1]) / (b[i] - b[i - 1]);
}
export function timeAtBeat(p: Project, n: number): number {
  const b = p.grid.beats;
  const i = Math.max(0, Math.min(b.length - 2, Math.floor(n)));
  return b[i] + (n - i) * (b[i + 1] - b[i]);
}
export function pasteChords(
  p: Project,
  clip: ChordEvent[],
  at: number,
): ChordEvent[] {
  if (!clip.length) return [];
  const origin = beatPosition(p, Math.min(...clip.map((c) => c.start))),
    dest = beatPosition(p, at);
  return clip
    .map((c) => ({
      ...c,
      id: crypto.randomUUID(),
      start: Math.max(
        0,
        timeAtBeat(p, dest + beatPosition(p, c.start) - origin),
      ),
      end: Math.min(
        p.meta.durationSec,
        timeAtBeat(p, dest + beatPosition(p, c.end) - origin),
      ),
      source: "manual" as const,
    }))
    .filter((c) => c.end > c.start);
}
export function rollBoundary(
  chords: ChordEvent[],
  id: string,
  edge: "start" | "end",
  t: number,
): ChordEvent[] {
  const result = chords.map((c) => ({ ...c })),
    i = result.findIndex((c) => c.id === id);
  if (i < 0) return result;
  const c = result[i];
  const neighbor = result[i + (edge === "start" ? -1 : 1)];
  const shared =
    neighbor &&
    Math.abs((edge === "start" ? neighbor.end : neighbor.start) - c[edge]) <
      1e-6;
  const MIN_DUR = 0.02;
  if (!shared) {
    const lo = edge === "start" ? (neighbor?.end ?? 0) : c.start + MIN_DUR;
    const hi =
      edge === "end" ? (neighbor?.start ?? Infinity) : c.end - MIN_DUR;
    c[edge] = Math.max(lo, Math.min(hi, t));
    return result;
  }
  if (edge === "end") {
    const nextEnd = Math.max(c.start + MIN_DUR, t);
    c.end = nextEnd;
    // Consume any adjacent chords completely covered (or shrunk below MIN_DUR)
    const out: ChordEvent[] = [];
    for (let k = 0; k < result.length; k++) {
      if (k <= i) {
        out.push(result[k]);
        continue;
      }
      const n = result[k];
      if (n.end <= nextEnd + MIN_DUR) {
        // Fully swallowed (or near-zero sliver) — extend c.end cleanly to n.end if snapped close
        if (Math.abs(n.end - nextEnd) <= MIN_DUR) c.end = n.end;
        continue;
      }
      if (n.start < c.end) {
        n.start = c.end;
      }
      out.push(n);
    }
    return out;
  } else {
    const nextStart = Math.min(c.end - MIN_DUR, Math.max(0, t));
    c.start = nextStart;
    const out: ChordEvent[] = [];
    for (let k = 0; k < result.length; k++) {
      if (k >= i) {
        out.push(result[k]);
        continue;
      }
      const n = result[k];
      if (n.start >= nextStart - MIN_DUR) {
        if (Math.abs(n.start - nextStart) <= MIN_DUR) c.start = n.start;
        continue;
      }
      if (n.end > c.start) {
        n.end = c.start;
      }
      out.push(n);
    }
    return out;
  }
}

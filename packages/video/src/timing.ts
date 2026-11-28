import { analyze, keyAt, type Project, type ChordEvent } from "@harmony/core";
import { Note } from "tonal";

export const BOARD_INTRO_SEC = 3.4;
export const BOARD_OUTRO_SEC = 1.5;

export function videoTimeline(project: Project) {
  const s = project.videoSettings;
  const isBoard = s.layout === "standard" && s.standardStyle === "board";
  const introSec = isBoard && s.intro ? BOARD_INTRO_SEC : 0;
  const rawEndSec =
    s.endBar && s.endBar >= 1 && s.endBar <= project.grid.downbeats.length
      ? project.grid.downbeats[s.endBar - 1]
      : project.meta.durationSec;
  const musicEndSec = Math.max(0.5, Math.min(project.meta.durationSec, rawEndSec));
  const outroSec = isBoard
    ? s.outro
      ? Math.max(1, Math.min(10, s.outroDuration))
      : s.endBar != null
        ? BOARD_OUTRO_SEC
        : 0
    : 0;
  const totalSec = introSec + musicEndSec + outroSec;
  return { introSec, musicEndSec, outroSec, totalSec };
}

export const chordFrame = (
  seconds: number,
  fps: number,
  offsetFrames: number,
) => Math.round(seconds * fps) + offsetFrames;
export function frameState(project: Project, frame: number, fps: number) {
  const offset = project.videoSettings.visualOffsetFrames;
  const index = project.chords.findIndex(
    (c) =>
      frame >= chordFrame(c.start, fps, offset) &&
      frame < chordFrame(c.end, fps, offset),
  );
  const chord = project.chords[index] ?? null;
  const time = Math.max(0, (frame - offset) / fps);
  const key = keyAt(project, time);
  const previous =
    index > 0 && Math.abs(project.chords[index - 1].end - chord!.start) < 0.001
      ? project.chords[index - 1]
      : null;
  return {
    time,
    key,
    index,
    chord,
    previous,
    next: project.chords[index + 1] ?? null,
    age: chord ? frame - chordFrame(chord.start, fps, offset) : 9999,
    analysis: analyze(chord ?? "N", key),
    same: !!previous && previous.symbol === chord?.symbol,
  };
}
export function voiceNotes(chord: ChordEvent | null): number[] {
  if (!chord || chord.symbol === "N") return [];
  const a = analyze(chord, {
    id: "voicing",
    start: 0,
    tonic: "C",
    mode: "major",
  });
  const bass = Note.chroma(chord.symbol.split("/")[1] ?? a.notes[0]) ?? 0;
  return [
    ...new Set([
      48 + bass,
      ...a.notes.map((n) => {
        const pc = Note.chroma(n) ?? 0;
        return 48 + pc + (pc < bass ? 12 : 0);
      }),
    ]),
  ].sort((a, b) => a - b);
}
export function voiceLeading(from: number[], to: number[]): [number, number][] {
  if (!from.length || !to.length) return [];
  if (from.length > to.length)
    return voiceLeading(to, from).map(([a, b]) => [b, a]);
  const memo = new Map<string, { cost: number; pairs: [number, number][] }>();
  function search(
    i: number,
    mask: number,
  ): { cost: number; pairs: [number, number][] } {
    if (i === from.length) return { cost: 0, pairs: [] };
    const key = `${i}:${mask}`,
      cached = memo.get(key);
    if (cached) return cached;
    let best = { cost: Infinity, pairs: [] as [number, number][] };
    to.forEach((n, j) => {
      if (mask & (1 << j)) return;
      const rest = search(i + 1, mask | (1 << j));
      const cost = Math.abs(from[i] - n) + rest.cost;
      if (cost < best.cost)
        best = { cost, pairs: [[from[i], n], ...rest.pairs] };
    });
    memo.set(key, best);
    return best;
  }
  return search(0, 0).pairs;
}
export const fifths = [
  "C",
  "G",
  "D",
  "A",
  "E",
  "B",
  "Gb",
  "Db",
  "Ab",
  "Eb",
  "Bb",
  "F",
];
export function circleIndex(note: string) {
  return fifths.findIndex((n) => Note.chroma(n) === Note.chroma(note));
}
export function nearestAngle(from: number, to: number) {
  return from + ((to - from + 540) % 360) - 180;
}
export function circleRotation(project: Project) {
  let rotation = 0;
  return project.keyRegions.map((key, i) => {
    const target = -Math.max(0, circleIndex(key.tonic)) * 30;
    rotation = i === 0 ? target : nearestAngle(rotation, target);
    return rotation;
  });
}

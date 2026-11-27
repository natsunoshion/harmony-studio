import type { Project } from "./schema";
import { barAtTime, syncAutomaticScoreCues } from "./meter";
export function gridBpmAt(p: Project, time: number) {
  const bar = barAtTime(p, time),
    start = p.grid.downbeats[bar - 1] ?? p.grid.beats[0];
  const end = p.grid.downbeats[bar];
  const i = Math.max(0, p.grid.beats.indexOf(start));
  const j =
    end === undefined ? p.grid.beats.length - 1 : p.grid.beats.indexOf(end);
  return j > i
    ? (60 * (j - i)) / (p.grid.beats[j] - p.grid.beats[i])
    : p.grid.bpm;
}
/** Set a steady tempo inside an inclusive bar range, keeping its first beat fixed. */
export function setBarTempo(
  p: Project,
  first: number,
  last: number,
  bpm: number,
) {
  if (
    !Number.isInteger(first) ||
    !Number.isInteger(last) ||
    first < 1 ||
    last < first ||
    last > p.grid.downbeats.length ||
    !Number.isFinite(bpm) ||
    bpm < 20 ||
    bpm > 300
  )
    throw Error("请输入有效的小节范围和 20–300 BPM");
  const beats = p.grid.beats,
    i = beats.indexOf(p.grid.downbeats[first - 1]);
  const j =
    last < p.grid.downbeats.length
      ? beats.indexOf(p.grid.downbeats[last])
      : beats.length;
  const oldEnd = beats[j] ?? beats.at(-1)! + (beats.at(-1)! - beats.at(-2)!);
  const newEnd = beats[i] + ((j - i) * 60) / bpm,
    delta = newEnd - oldEnd;
  const changed = beats.map((t, n) =>
    n < i ? t : n < j ? beats[i] + ((n - i) * 60) / bpm : t + delta,
  );
  p.grid.downbeats = p.grid.downbeats.map((t) => changed[beats.indexOf(t)]);
  p.grid.beats = changed;
  const gaps = changed
    .slice(1)
    .map((t, n) => t - changed[n])
    .sort((a, b) => a - b);
  p.grid.bpm = 60 / gaps[Math.floor(gaps.length / 2)];
  syncAutomaticScoreCues(p);
}

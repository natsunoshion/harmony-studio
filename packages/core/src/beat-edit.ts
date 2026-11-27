import type { Project } from "./schema";
export type BeatDragMode = "single" | "ripple" | "stretch" | "tail-stretch";
/** Edit marker time only. Audio and chord events are never retimed. */
export function dragBeat(
  grid: Project["grid"],
  duration: number,
  index: number,
  target: number,
  mode: BeatDragMode,
): Project["grid"] {
  const beats = grid.beats;
  if (index < 0 || index >= beats.length || !Number.isFinite(target))
    return grid;
  const minGap = 0.01,
    old = beats[index];
  let anchor = index - 1;
  if (mode === "stretch" || mode === "tail-stretch") {
    const previous = [...grid.downbeats].reverse().find((t) => t < old);
    anchor = previous === undefined ? index - 1 : beats.indexOf(previous);
  }
  const lower = anchor >= 0 ? beats[anchor] + minGap * (index - anchor) : 0;
  const upper =
    mode === "single"
      ? (beats[index + 1] ?? duration) - minGap
      : duration - minGap;
  const next = Math.max(lower, Math.min(upper, target)),
    delta = next - old;
  const newBeatDur =
    mode === "tail-stretch" && anchor >= 0
      ? (next - beats[anchor]) / (index - anchor)
      : 0;
  const changed = beats.map((t, i) => {
    if (mode === "single") return i === index ? next : t;
    if (mode === "tail-stretch" && anchor >= 0) {
      return i <= anchor ? t : beats[anchor] + (i - anchor) * newBeatDur;
    }
    if (i >= index) return t + delta;
    if (mode === "stretch" && anchor >= 0 && i > anchor)
      return (
        beats[anchor] +
        ((t - beats[anchor]) * (next - beats[anchor])) / (old - beats[anchor])
      );
    return t;
  });
  return {
    ...grid,
    beats: changed,
    downbeats: grid.downbeats.map((t) => changed[beats.indexOf(t)]),
  };
}

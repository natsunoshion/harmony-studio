import type { Project } from "./schema";
export function meterRegions(p: Project) {
  return p.grid.meterRegions?.length
    ? p.grid.meterRegions
    : [{ bar: 1, numerator: p.grid.beatsPerBar, denominator: 4 as const }];
}
export function meterForBar(p: Project, bar: number) {
  return (
    [...meterRegions(p)].reverse().find((m) => m.bar <= bar) ??
    meterRegions(p)[0]
  );
}
export function barAtTime(p: Project, time: number) {
  const next = p.grid.downbeats.findIndex((t) => t > time + 0.000001);
  return Math.max(1, next < 0 ? p.grid.downbeats.length : next);
}
export function meterAt(p: Project, time: number) {
  return meterForBar(p, barAtTime(p, time));
}
export function barBeatLabel(p: Project, time: number) {
  const bar = barAtTime(p, time),
    start = p.grid.downbeats[bar - 1] ?? 0;
  const beat = Math.max(
    1,
    p.grid.beats.filter((t) => t >= start && t <= time + 0.000001).length,
  );
  return `${bar}.${beat}`;
}
/** Keep detected beat times (and the initial pickup); only regroup bar starts. */
export function rebuildMeterGrid(p: Project) {
  const first = p.grid.downbeats[0] ?? p.grid.beats[0];
  let index = Math.max(0, p.grid.beats.indexOf(first)),
    bar = 1;
  const downbeats: number[] = [];
  while (index < p.grid.beats.length) {
    downbeats.push(p.grid.beats[index]);
    index += meterForBar(p, bar).numerator;
    bar++;
  }
  p.grid.downbeats = downbeats;
  p.grid.beatsPerBar = meterForBar(p, 1).numerator;
  syncAutomaticScoreCues(p);
}
export function syncAutomaticScoreCues(p: Project) {
  const downbeats = p.grid.downbeats;
  for (const cue of p.videoSettings.scoreCues) {
    if (cue.timingSource === "auto" && cue.startBar) {
      const start = cue.startBar === 1 ? 0 : downbeats[cue.startBar - 1];
      if (start !== undefined) cue.start = start;
    }
  }
}
export function setMeter(p: Project, bar: number, numerator: number) {
  if (
    !Number.isInteger(bar) ||
    bar < 1 ||
    bar > p.grid.downbeats.length ||
    !Number.isInteger(numerator) ||
    numerator < 1 ||
    numerator > 16
  )
    throw new Error("请输入有效的小节和拍数");
  const regions = meterRegions(p).map((m) => ({ ...m }));
  const current = regions.find((m) => m.bar === bar);
  if (current) current.numerator = numerator;
  else regions.push({ bar, numerator, denominator: 4 });
  p.grid.meterRegions = regions.sort((a, b) => a.bar - b.bar);
  rebuildMeterGrid(p);
}

import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { projectSchema, setBarTempo, gridBpmAt } from "./index";
it("sets only the requested bars, anchors their first beat, and shifts later markers without changing music", () => {
  const p = projectSchema.parse(
    JSON.parse(
      readFileSync("docs/experiments/standard-harmony/project.json", "utf8"),
    ),
  );
  p.grid = {
    beats: Array.from({ length: 48 }, (_, i) => i * 0.6),
    downbeats: Array.from({ length: 12 }, (_, i) => i * 2.4),
    beatsPerBar: 4,
    bpm: 100,
    meterRegions: [{ bar: 1, numerator: 4, denominator: 4 }],
  };
  const chords = JSON.stringify(p.chords),
    audio = p.meta.audioFile;
  const cue = p.videoSettings.scoreCues[0];
  cue.start = 12;
  cue.timingSource = "manual";
  setBarTempo(p, 3, 5, 120);
  expect(p.grid.beats.slice(0, 9)).toEqual(
    Array.from({ length: 9 }, (_, i) => i * 0.6),
  );
  expect(p.grid.downbeats[2]).toBe(4.8);
  expect(p.grid.downbeats[5]).toBeCloseTo(10.8);
  expect(gridBpmAt(p, 7)).toBeCloseTo(120);
  expect(gridBpmAt(p, 11)).toBeCloseTo(100);
  expect(JSON.stringify(p.chords)).toBe(chords);
  expect(p.meta.audioFile).toBe(audio);
  expect(cue.start).toBe(12);
  expect(() => setBarTempo(p, 5, 3, 120)).toThrow();
  expect(projectSchema.safeParse(p).success).toBe(true);
});

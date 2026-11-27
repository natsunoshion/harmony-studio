import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  projectSchema,
  setMeter,
  barBeatLabel,
  meterAt,
  rebuildMeterGrid,
} from "./index";
it("supports 3/4 to 4/4 to 3/4 with pickup, preserving beats and manual cues", () => {
  const p = projectSchema.parse(
    JSON.parse(
      readFileSync("docs/experiments/standard-harmony/project.json", "utf8"),
    ),
  );
  p.meta.durationSec = 300;
  p.grid = {
    bpm: 120,
    beatsPerBar: 3,
    beats: Array.from({ length: 600 }, (_, i) => i * 0.5),
    downbeats: Array.from({ length: 199 }, (_, i) => (1 + i * 3) * 0.5),
  };
  const sheet = p.videoSettings.scoreSheets[0].id;
  p.videoSettings.scoreCues = [
    {
      id: "auto",
      sheetId: sheet,
      left: 0,
      right: 100,
      top: 0,
      bottom: 20,
      start: 74,
      startBar: 50,
      timingSource: "auto",
    },
    {
      id: "manual",
      sheetId: sheet,
      left: 0,
      right: 100,
      top: 20,
      bottom: 40,
      start: 90,
      startBar: 54,
      timingSource: "manual",
    },
  ];
  const beats = [...p.grid.beats];
  setMeter(p, 40, 4);
  setMeter(p, 50, 3);
  expect(p.grid.beats).toEqual(beats);
  expect(p.grid.downbeats[0]).toBe(0.5);
  expect(p.grid.downbeats[39]).toBe(59);
  expect(p.grid.downbeats[49]).toBe(79);
  expect(p.grid.downbeats[50]).toBe(80.5);
  expect(meterAt(p, 78.5).numerator).toBe(4);
  expect(meterAt(p, 79).numerator).toBe(3);
  expect(barBeatLabel(p, 78.5)).toBe("49.4");
  expect(barBeatLabel(p, 79)).toBe("50.1");
  expect(p.videoSettings.scoreCues.map((c) => c.start)).toEqual([79, 90]);
  expect(projectSchema.safeParse(p).success).toBe(true);
  p.grid.meterRegions = p.grid.meterRegions!.filter((m) => m.bar !== 40);
  rebuildMeterGrid(p);
  expect(p.grid.downbeats[49]).toBe(74);
  expect(p.videoSettings.scoreCues[1].start).toBe(90);
});

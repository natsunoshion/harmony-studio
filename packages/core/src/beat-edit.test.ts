import { it, expect } from "vitest";
import { dragBeat } from "./index";
const grid = {
  beats: [0, 1, 2, 3, 4, 5, 6],
  downbeats: [0, 3, 6],
  bpm: 60,
  beatsPerBar: 3,
  meterRegions: [{ bar: 1, numerator: 3, denominator: 4 as const }],
};
it("single adjustment moves only the chosen marker and its bar identity", () => {
  const next = dragBeat(grid, 10, 3, 3.3, "single");
  expect(next.beats).toEqual([0, 1, 2, 3.3, 4, 5, 6]);
  expect(next.downbeats).toEqual([0, 3.3, 6]);
  expect(grid.beats[3]).toBe(3);
});
it("ripple preserves later intervals even when tail markers move beyond the audio end", () => {
  expect(dragBeat(grid, 10, 3, 3.5, "ripple").beats).toEqual([
    0, 1, 2, 3.5, 4.5, 5.5, 6.5,
  ]);
  const next = dragBeat(grid, 7, 3, 9, "ripple");
  expect(next.beats[3]).toBeCloseTo(6.99);
  expect(next.beats.at(-1)).toBeCloseTo(9.99);
  expect(next.beats[4] - next.beats[3]).toBeCloseTo(1);
});
it("stretch holds the previous bar start and scales only its interior before shifting the tail", () => {
  const next = dragBeat(grid, 10, 3, 3.6, "stretch");
  expect(next.beats).toEqual([0, 1.2, 2.4, 3.6, 4.6, 5.6, 6.6]);
  expect(next.meterRegions).toEqual(grid.meterRegions);
  for (const mode of ["single", "ripple", "stretch", "tail-stretch"] as const) {
    const next = dragBeat(grid, 10, 3, -20, mode);
    expect(next.beats.every((b, i) => i === 0 || b > next.beats[i - 1])).toBe(
      true,
    );
  }
});
it("tail-stretch applies the dragged bar tempo to all subsequent beats and bars", () => {
  const next = dragBeat(grid, 20, 3, 3.6, "tail-stretch");
  expect(next.beats.map((b) => Number(b.toFixed(4)))).toEqual([
    0, 1.2, 2.4, 3.6, 4.8, 6.0, 7.2,
  ]);
  expect(next.downbeats.map((b) => Number(b.toFixed(4)))).toEqual([
    0, 3.6, 7.2,
  ]);
});

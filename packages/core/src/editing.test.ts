import { it, expect } from "vitest";
import {
  insertChords,
  rollBoundary,
  projectSchema,
  pasteChords,
  type ChordEvent,
} from "./index";
const c = (
  id: string,
  start: number,
  end: number,
  symbol = "C",
): ChordEvent => ({ id, start, end, symbol, source: "manual" });
it("overwriting preserves both sides and unique IDs", () => {
  const result = insertChords([c("a", 0, 4)], [c("b", 1, 2, "G")]);
  expect(result.map((c) => [c.start, c.end, c.symbol])).toEqual([
    [0, 1, "C"],
    [1, 2, "G"],
    [2, 4, "C"],
  ]);
  expect(new Set(result.map((c) => c.id)).size).toBe(3);
});
it("roll edits a shared boundary and clamps crossing", () => {
  expect(
    rollBoundary([c("a", 0, 2), c("b", 2, 4)], "a", "end", 3).map((c) => [
      c.start,
      c.end,
    ]),
  ).toEqual([
    [0, 3],
    [3, 4],
  ]);
  expect(rollBoundary([c("a", 0, 2), c("b", 3, 4)], "a", "end", 5)[0].end).toBe(
    3,
  );
  // Dragging a shared boundary to the end of the next chord removes the zero-length neighbor cleanly
  expect(
    rollBoundary([c("a", 0, 2), c("b", 2, 4), c("c", 4, 6)], "a", "end", 4).map(
      (x) => [x.id, x.start, x.end],
    ),
  ).toEqual([
    ["a", 0, 4],
    ["c", 4, 6],
  ]);
});
it("preserves relative beats when pasting across tempo changes", () => {
  const p = projectSchema.parse({
    id: "00000000-0000-4000-8000-000000000000",
    version: 1,
    meta: { title: "test", durationSec: 12, audioFile: "audio/original.wav" },
    grid: {
      beats: [0, 1, 2, 3, 4, 6, 8, 10, 12],
      downbeats: [0, 4],
      beatsPerBar: 4,
      bpm: 60,
    },
    keyRegions: [{ id: "k", start: 0, tonic: "C", mode: "major" }],
    sections: [],
    chords: [],
    annotations: [],
    videoSettings: {},
  });
  const pasted = pasteChords(p, [c("a", 0, 1), c("b", 1, 2)], 4);
  expect(pasted.map((c) => [c.start, c.end])).toEqual([
    [4, 6],
    [6, 8],
  ]);
  expect(() =>
    projectSchema.parse({ ...p, chords: [c("a", 0, 3), c("b", 2, 4)] }),
  ).toThrow();
});

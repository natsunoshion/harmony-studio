import { describe, it, expect } from "vitest";
import { demoProject } from "./demo";
import { progressionBlocks, progressionPosition } from "./progression";

describe("readable progression timeline", () => {
  it("joins contiguous repeats without changing source timing or losing event identities", () => {
    const p = structuredClone(demoProject);
    p.chords = [
      { id: "a", start: 0.01, end: 0.42, symbol: "E6", source: "auto" },
      { id: "b", start: 0.42, end: 2.64, symbol: "E6", source: "auto" },
      { id: "c", start: 2.64, end: 4.44, symbol: "E6", source: "auto" },
    ];
    const blocks = progressionBlocks(p);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].ids).toEqual(["a", "b", "c"]);
    expect(blocks[0].chord.end).toBe(4.44);
    expect(p.chords[0].end).toBe(0.42);
  });
  it("preserves gaps, inversions and key changes", () => {
    const p = structuredClone(demoProject);
    p.keyRegions = [
      { id: "k", start: 0, tonic: "C", mode: "major" },
      { id: "k2", start: 3, tonic: "F", mode: "major" },
    ];
    p.chords = [
      { id: "a", start: 0, end: 1, symbol: "Dm7", source: "auto" },
      { id: "b", start: 1.1, end: 2, symbol: "Dm7", source: "auto" },
      { id: "c", start: 2, end: 3, symbol: "Dm7/F", source: "auto" },
      { id: "d", start: 3, end: 4, symbol: "Dm7/F", source: "auto" },
    ];
    expect(progressionBlocks(p)).toHaveLength(4);
  });
  it("scrolls at constant speed across short and long chords", () => {
    const p = structuredClone(demoProject);
    p.chords = [
      { id: "a", start: 0, end: 0.1, symbol: "E6", source: "auto" },
      { id: "b", start: 0.1, end: 2, symbol: "C#m7", source: "auto" },
    ];
    const blocks = progressionBlocks(p);
    for (const t of [0, 0.05, 0.1, 0.5, 1.9, 2.5]) {
      expect(
        progressionPosition(blocks, t + 0.1) - progressionPosition(blocks, t),
      ).toBeCloseTo(13);
    }
    expect(blocks[1].x).toBe(blocks[0].width + 6);
    expect(progressionPosition(blocks, 0.1)).toBe(blocks[1].x);
    expect(progressionPosition(blocks, 0.05)).toBeCloseTo(blocks[1].x / 2);
  });
});

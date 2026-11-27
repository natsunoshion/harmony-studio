import { describe, it, expect } from "vitest";
import {
  analyze,
  normalizeSymbol,
  diatonicChord,
  type KeyRegion,
} from "./index";
const C: KeyRegion = { id: "c", start: 0, tonic: "C", mode: "major" },
  A: KeyRegion = { ...C, tonic: "A", mode: "minor" };
describe("functional harmony", () => {
  it.each([
    ["C", "I", "T"],
    ["Am", "vi", "T"],
    ["F", "IV", "S"],
    ["G", "V", "D"],
    ["D7", "V7/V", "secondary"],
    ["Fm", "iv", "borrowed"],
    ["Bb", "♭VII", "borrowed"],
    ["G/B", "V⁶", "D"],
    ["Bm7b5", "viiø7", "D"],
    ["C#dim7", "vii°7/ii", "secondary"],
    ["N", "—", "none"],
  ])("%s in C", (symbol, roman, func) =>
    expect(analyze(symbol, C)).toMatchObject({ roman, func }),
  );
  it("accepts harmonic minor dominant", () =>
    expect(analyze("E7", A)).toMatchObject({ roman: "V7", func: "D" }));
  it("handles minor submediant", () =>
    expect(analyze("F", A)).toMatchObject({ roman: "♭VI", func: "S" }));
  it("preserves overrides", () =>
    expect(
      analyze(
        {
          id: "x",
          start: 0,
          end: 1,
          symbol: "D7",
          source: "manual",
          analysisOverride: { roman: "II7", func: "chromatic" },
        },
        C,
      ).roman,
    ).toBe("II7"));
  it("normalizes input", () => expect(normalizeSymbol("am7")).toBe("Am7"));
  it("rejects invalid input", () =>
    expect(() => normalizeSymbol("potato")).toThrow());
  it("inserts secondary by degree", () =>
    expect(diatonicChord(C, 5, false, true)).toBe("D7"));
  it("does not mislabel tonic major triad with added tension (e.g. I(add#11)) as V/IV", () => {
    const E = { id: "e", start: 0, tonic: "E", mode: "major" as const };
    expect(analyze("E(add#11)", E).roman).toBe("I(add♯11)");
    expect(analyze("E7", E).roman).toBe("V7/IV");
  });
});

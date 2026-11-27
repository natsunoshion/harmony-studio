import { it, expect } from "vitest";
import {
  normalizeSymbol,
  getChord,
  toggleAddedTone,
  analyze,
  spellChordInKey,
} from "./index";
it("accepts spaced explicit additions without introducing a ninth", () => {
  expect(normalizeSymbol("Gmaj7 (add11)")).toBe("Gmaj7(add11)");
  expect(normalizeSymbol("g maj7 add11")).toBe("Gmaj7(add11)");
  expect(getChord("Gmaj7(add11)").notes).toEqual(["G", "B", "D", "F#", "C"]);
  expect(
    analyze("Gmaj7(add11)", { id: "g", start: 0, tonic: "G", mode: "major" })
      .notes,
  ).not.toContain("A");
});
it("adds and removes only selected extensions, keeping seven and slash bass", () => {
  const s = toggleAddedTone("Gmaj7/B", "11");
  expect(s).toBe("Gmaj7(add11)/B");
  expect(toggleAddedTone(s, "11")).toBe("Gmaj7/B");
  expect(getChord(toggleAddedTone("Gmaj7", "13")).notes).toEqual([
    "G",
    "B",
    "D",
    "F#",
    "E",
  ]);
  const altered = toggleAddedTone(toggleAddedTone("Abmaj7", "11"), "#11");
  expect(altered).toBe("Abmaj7(add#11)");
  expect(getChord(altered).notes).toEqual(["Ab", "C", "Eb", "G", "D"]);
  expect(normalizeSymbol(altered)).toBe(altered);
  expect(
    spellChordInKey("C#maj7(add11)", {
      id: "eb",
      start: 0,
      tonic: "Eb",
      mode: "major",
    }),
  ).toBe("Dbmaj7(add11)");
});
it("quality toggle removes the seventh but preserves the triad, added tones and bass", async () => {
  const { toggleChordQuality } = await import("./index");
  expect(toggleChordQuality("Gmaj7(add11)/B", "maj7")).toBe("G(add11)/B");
  expect(toggleChordQuality("G(add11)/B", "maj7")).toBe("Gmaj7(add11)/B");
  expect(toggleChordQuality("Gm7(add9)", "m7")).toBe("Gm(add9)");
  expect(toggleChordQuality("Gdim7", "dim7")).toBe("Gdim");
  expect(normalizeSymbol("Fbmaj7(add11)")).toBe("Fbmaj7(add11)");
  expect(getChord("Fbmaj7").notes).toEqual(["Fb", "Ab", "Cb", "Eb"]);
});
it("roman labels preserve extended and explicitly added tones", () => {
  const C = { id: "c", start: 0, tonic: "C", mode: "major" as const };
  expect(analyze("Cmaj9", C).roman).toBe("Imaj9");
  expect(analyze("Cmaj7(add11)", C).roman).toBe("Imaj7(add11)");
  expect(analyze("D7(add#11)", C).roman).toBe("V7(add♯11)/V");
  expect(analyze("G13", C).roman).toBe("V13");
});
it("supports suspended maj7/7/9, omitted tones (no3/no5), add2/add4/add6, m(maj7), dim(maj7), and m6/9", () => {
  expect(normalizeSymbol("Emaj7sus2(no5)")).toBe("Emaj7sus2(no5)");
  expect(getChord("Emaj7sus2(no5)").notes).toEqual(["E", "F#", "D#"]);
  expect(getChord("Emaj7sus2").notes).toEqual(["E", "F#", "B", "D#"]);
  expect(getChord("Emaj7sus4").notes).toEqual(["E", "A", "B", "D#"]);
  expect(getChord("Emaj9sus4").notes).toEqual(["E", "A", "B", "D#", "F#"]);
  expect(getChord("E7sus2").notes).toEqual(["E", "F#", "B", "D"]);
  expect(normalizeSymbol("Emaj9(omit3)")).toBe("Emaj9(no3)");
  expect(getChord("Emaj9(no3)").notes).toEqual(["E", "B", "D#", "F#"]);
  expect(normalizeSymbol("C(omit5)/g")).toBe("C(no5)/G");
  expect(getChord("Cadd2").notes).toEqual(["C", "D", "E", "G"]);
  expect(getChord("Cadd4").notes).toEqual(["C", "E", "F", "G"]);
  expect(normalizeSymbol("Cm(maj7)")).toBe("CmMaj7");
  expect(normalizeSymbol("Cm(maj9)")).toBe("CmMaj9");
  expect(normalizeSymbol("Cdim(maj7)")).toBe("CdimMaj7");
  expect(getChord("CdimMaj7").notes).toEqual(["C", "Eb", "Gb", "B"]);
  expect(normalizeSymbol("Cm6/9")).toBe("Cm6/9");
  expect(getChord("Cm6/9").notes).toEqual(["C", "Eb", "G", "A", "D"]);
  expect(getChord("Cmaj7b5").notes).toEqual(["C", "E", "Gb", "B"]);
  expect(getChord("Caugmaj7").notes).toEqual(["C", "E", "G#", "B"]);
  expect(getChord("Cm11b5").notes).toEqual(["C", "Eb", "Gb", "Bb", "D", "F"]);
  expect(normalizeSymbol("f7/eb")).toBe("F7/Eb");
  // Roman analysis on Emaj7sus2(no5) & Cm6/9 does not crash
  const E = { id: "e", start: 0, tonic: "E", mode: "major" as const };
  expect(analyze("Emaj7sus2(no5)", E).func).toBe("T");
  const C = { id: "c", start: 0, tonic: "C", mode: "minor" as const };
  expect(analyze("Cm6/9", C).notes).toEqual(["C", "Eb", "G", "A", "D"]);
});

import { expect, it } from "vitest";
import { Note, Chord } from "tonal";
import { readFileSync } from "node:fs";
import { analyze, projectSchema, setKeyRegion, spellChordInKey } from "./index";
const key = { id: "k", start: 0, tonic: "C#", mode: "minor" as const };
it("respells roots and bass without transposing or losing extensions", () => {
  for (const [before, after] of [
    ["Dbm9/Ab", "C#m9/G#"],
    ["Ab7", "G#7"],
    ["Fbmaj7", "Emaj7"],
    ["N", "N"],
  ]) {
    expect(spellChordInKey(before, key)).toBe(after);
    if (before !== "N")
      expect(Chord.get(before.split("/")[0]).notes.map(Note.chroma)).toEqual(
        Chord.get(after.split("/")[0]).notes.map(Note.chroma),
      );
  }
  expect(analyze("G#7", key)).toMatchObject({ roman: "V7", func: "D" });
});
it("applies only up to next key region, splits crossing chords, preserves overrides and validates persistence", () => {
  const p = projectSchema.parse(
    JSON.parse(
      readFileSync("docs/experiments/standard-harmony/project.json", "utf8"),
    ),
  );
  p.keyRegions = [
    { ...key, id: "old", start: 0, tonic: "C" },
    { ...key, id: "later", start: 20, tonic: "Eb" },
  ];
  p.chords = [
    {
      id: "one",
      start: 0,
      end: 25,
      symbol: "Dbm9/Ab",
      source: "manual",
      analysisOverride: { roman: "custom" },
    },
  ];
  setKeyRegion(p, 10, "C#", "minor");
  expect(p.chords.map((c) => [c.start, c.end, c.symbol])).toEqual([
    [0, 10, "Dbm9/Ab"],
    [10, 20, "C#m9/G#"],
    [20, 25, "Dbm9/Ab"],
  ]);
  expect(p.chords[1].analysisOverride?.roman).toBe("custom");
  expect(new Set(p.chords.map((c) => c.id)).size).toBe(3);
  setKeyRegion(p, 10, "E", "major");
  expect(p.keyRegions).toHaveLength(3);
  expect(projectSchema.safeParse(p).success).toBe(true);
  expect(() => setKeyRegion(p, p.meta.durationSec, "C", "minor")).toThrow();
});
it("respells chromatic chords in a flat key, including the saved bar-38 case", () => {
  const eb = { ...key, tonic: "Eb", mode: "major" as const };
  expect(spellChordInKey("C#maj7", eb)).toBe("Dbmaj7");
  expect(spellChordInKey("F#7/C#", eb)).toBe("Gb7/Db");
  expect(analyze("Dbmaj7", eb).roman).toBe("♭VIImaj7");
});
it("keeps chord-tone bass and secondary leading tones correctly spelled in flat keys", () => {
  const eb = { ...key, tonic: "Eb", mode: "major" as const };
  expect(spellChordInKey("G7/B", eb)).toBe("G7/B");
  expect(spellChordInKey("G7/Cb", eb)).toBe("G7/B");
  expect(spellChordInKey("Gbdim7", eb)).toBe("F#dim7");
});

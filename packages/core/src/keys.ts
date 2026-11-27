import { getChord } from "./chords";
import { Note, Scale } from "tonal";
import { analyze } from "./analysis";
import { keyAt, type KeyRegion, type Project } from "./schema";

/** Keep the pitches and chord quality; spell scale tones in the selected key. */
export function spellChordInKey(symbol: string, key: KeyRegion): string {
  if (symbol === "N") return symbol;
  const notes = Scale.get(`${key.tonic} ${key.mode}`).notes;
  if (key.mode === "minor") notes.push(Note.transpose(key.tonic, "7M"));
  const parallel = Scale.get(
    `${key.tonic} ${key.mode === "major" ? "minor" : "major"}`,
  ).notes;
  const flats = notes.some((n) => n.includes("b"));
  const chromatic = flats
    ? ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    : ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const spell = (note: string) =>
    notes.find((n) => Note.chroma(n) === Note.chroma(note)) ??
    parallel.find((n) => Note.chroma(n) === Note.chroma(note)) ??
    chromatic[Note.chroma(note) ?? 0];
  const [base, bass] = symbol.split("/");
  const chord = getChord(base);
  let root = spell(chord.tonic!);
  // Leading-tone and secondary dominant spellings follow their target, even in flat keys.
  if (analyze(symbol, key).func === "secondary") {
    const diminished = chord.notes.some(
      (n) => (Note.chroma(n)! - Note.chroma(chord.tonic!)! + 12) % 12 === 6,
    );
    for (const target of Scale.get(`${key.tonic} ${key.mode}`).notes) {
      const candidate = Note.transpose(target, diminished ? "-2m" : "5P");
      if (Note.chroma(candidate) === Note.chroma(chord.tonic!)) {
        root = candidate;
        break;
      }
    }
  }
  const renamed = base.replace(/^([A-G][b#]*)/, root);
  const renamedBass =
    bass &&
    (getChord(renamed).notes.find(
      (n) => Note.chroma(n) === Note.chroma(bass),
    ) ??
      spell(bass));
  return renamed + (renamedBass ? "/" + renamedBass : "");
}

/** Apply through the next key boundary, splitting a sustained chord if needed. */
export function setKeyRegion(
  project: Project,
  start: number,
  tonic: string,
  mode: KeyRegion["mode"],
) {
  if (!Number.isFinite(start) || start < 0 || start >= project.meta.durationSec)
    throw new Error("转调时间必须在音频范围内");
  const existing = project.keyRegions.find(
    (k) => Math.abs(k.start - start) < 0.000001,
  );
  if (existing) Object.assign(existing, { tonic, mode });
  else project.keyRegions.push({ id: crypto.randomUUID(), start, tonic, mode });
  project.keyRegions.sort((a, b) => a.start - b.start);
  const end =
    project.keyRegions.find((k) => k.start > start)?.start ??
    project.meta.durationSec;
  for (const boundary of [start, end]) {
    const crossing = project.chords.find(
      (c) => c.start < boundary && c.end > boundary,
    );
    if (crossing) {
      project.chords.push({
        ...crossing,
        id: crypto.randomUUID(),
        start: boundary,
      });
      crossing.end = boundary;
    }
  }
  const key = keyAt(project, start);
  for (const chord of project.chords) {
    if (chord.start >= start && chord.start < end)
      chord.symbol = spellChordInKey(chord.symbol, key);
  }
  project.chords.sort((a, b) => a.start - b.start);
}

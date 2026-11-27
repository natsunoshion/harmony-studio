import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Note, Interval } from "tonal";
import { projectSchema, normalizeSymbol } from "@harmony/core";
import { renderFrame, renderVideo, repository } from "./engine";
const out = join(repository, "docs/experiments/sheetsage2");
const rows = async (name: string) =>
  (await readFile(join(out, "prediction", name), "utf8"))
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"));
let imported;
try {
  imported = JSON.parse(await readFile(join(out, "project.json"), "utf8"));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  const audio = await readFile(join(out, "karakuri-30s.wav"));
  const form = new FormData();
  form.append(
    "file",
    new Blob([audio], { type: "audio/wav" }),
    "Karakuri 30s.wav",
  );
  const res = await fetch("http://127.0.0.1:8765/projects/import", {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(await res.text());
  imported = await res.json();
}
const qualities: Record<string, string> = {
  maj: "",
  min: "m",
  min7: "m7",
  minmaj7: "mMaj7",
  maj6: "6",
  min6: "m6",
  min9: "m9",
  min11: "m11",
  min13: "m13",
  hdim7: "m7b5",
  "sus4(b7)": "7sus4",
  "sus4(b7,9)": "9sus4",
  "maj(9)": "add9",
  "min(9)": "madd9",
  "maj6(9)": "6add9",
  "min6(9)": "m6add9",
};
function symbol(label: string) {
  if (label === "N") return "N";
  const m = label.match(/^([A-G][b#]*):([^/]+)(?:\/(.+))?$/);
  if (!m) throw new Error("Unmapped chord: " + label);
  let value = m[1] + (qualities[m[2]] ?? m[2].replace(/[(),]/g, ""));
  if (m[3] && m[3] !== "1") {
    const degree = m[3].match(/^([b#]*)(\d+)$/);
    if (!degree) throw new Error("Unknown inversion " + label);
    const steps = [0, 2, 4, 5, 7, 9, 11];
    const n = Number(degree[2]);
    const delta =
      steps[(n - 1) % 7] +
      12 * Math.floor((n - 1) / 7) +
      [...degree[1]].reduce((v, c) => v + (c === "#" ? 1 : -1), 0);
    value += "/" + Note.transpose(m[1], Interval.fromSemitones(delta));
  }
  return normalizeSymbol(value);
}
const chordRows = await rows("chord.lab");
const beatRows = await rows("beat.lab");
const keyRows = await rows("key.lab");
const sectionRows = await rows("structure.lab");
const beats = beatRows.map((r) => Number(r[0])).filter((t) => t >= 0 && t < 30);
if (beats.length < 2) throw new Error("No decoded beat grid");
const gaps = beats
  .slice(1)
  .map((t, i) => t - beats[i])
  .sort((a, b) => a - b);
const bpm = 60 / gaps[Math.floor(gaps.length / 2)];
const keys = keyRows
  .map((r, i) => {
    const [tonic, mode] = r[2].split(":");
    if (!["major", "minor"].includes(mode))
      throw new Error("Modal key requires explicit presentation: " + r[2]);
    return { id: "key" + i, start: i === 0 ? 0 : Number(r[0]), tonic, mode };
  })
  .filter((k) => k.start < 30);
const project = projectSchema.parse({
  ...imported,
  meta: {
    ...imported.meta,
    title: "からくりピエロ",
    artist: "40mP",
  },
  grid: {
    beats,
    downbeats: beatRows
      .filter((r) => Number(r[1]) === 1)
      .map((r) => Number(r[0]))
      .filter((t) => beats.includes(t)),
    beatsPerBar: Number(beatRows[0][2]),
    bpm,
  },
  keyRegions: keys,
  sections: sectionRows
    .map((r, i) => ({
      id: "section" + i,
      start: Number(r[0]),
      end: Math.min(30, Number(r[1])),
      label: r[2],
    }))
    .filter((s) => s.end > s.start),
  chords: chordRows
    .map((r, i) => ({
      id: "auto" + i,
      start: Number(r[0]),
      end: Math.min(30, Number(r[1])),
      symbol: symbol(r[2]),
      source: "auto",
    }))
    .filter((c) => c.end > c.start),
  videoSettings: {
    ...imported.videoSettings,
    pianoStyle: "photo",
    previewQuality: "full",
    intro: false,
    outro: false,
    visualOffsetFrames: 0,
    watermark: false,
    creator: "",
    watermarkPosition: "top-left",
  },
});
await writeFile(join(out, "project.json"), JSON.stringify(project, null, 2));
const saved = await fetch(`http://127.0.0.1:8765/projects/${project.id}`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(project),
});
if (!saved.ok) throw new Error(await saved.text());
const input = {
  project,
  energy: null,
  audioUrl: `http://127.0.0.1:8766/media/${project.id}`,
};
await renderFrame(
  input,
  Math.round(12 * project.videoSettings.fps),
  join(out, "preview.png"),
);
let last = -1;
await renderVideo(input, join(out, "sheetsage2-karakuri-36keys.mp4"), {
  onStage: console.log,
  onProgress: (p) => {
    const v = Math.floor(p * 10) * 10;
    if (v !== last) {
      console.log(v + "%");
      last = v;
    }
  },
});
console.log(
  "Completed automatic analysis video",
  project.id,
  project.chords.length,
  "chords",
);

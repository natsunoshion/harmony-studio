import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Note, Interval } from "tonal";
import { projectSchema, normalizeSymbol } from "@harmony/core";
import { renderFrame, renderVideo, repository } from "./engine";
const full = process.argv.includes("--full");
const out = join(
  repository,
  full ? "docs/experiments/ginsekai-full" : "docs/experiments/standard-harmony",
);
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
  const audio = await readFile(
    join(out, full ? "audio-full.wav" : "audio-30s.wav"),
  );
  const form = new FormData();
  form.append("file", new Blob([audio], { type: "audio/wav" }), "銀世界.wav");
  const res = await fetch("http://127.0.0.1:8765/projects/import", {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(await res.text());
  imported = await res.json();
}
const duration = imported.meta.durationSec;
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
const beats = beatRows
  .map((r) => Number(r[0]))
  .filter((t) => t >= 0 && t < duration);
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
  .filter((k) => k.start < duration);
const score = JSON.parse(
  await readFile(join(out, "score-assets.json"), "utf8"),
);
const meterCounts = new Map<number, number>();
for (const row of beatRows)
  meterCounts.set(Number(row[2]), (meterCounts.get(Number(row[2])) ?? 0) + 1);
const meter = [...meterCounts].sort((a, b) => b[1] - a[1])[0][0];
const barStarts = beatRows
  .filter((r) => Number(r[1]) === 1 && Number(r[2]) === meter)
  .map((r) => Number(r[0]));
let measure = 0;
const scoreCues = score.segments.map(
  (
    segment: {
      sheetId: string;
      top: number;
      bottom: number;
      bars: number;
      left: number;
      right: number;
    },
    i: number,
  ) => {
    const start =
      i === 0
        ? 0
        : (barStarts[measure] ??
          (barStarts.at(-1) ?? 0) +
            ((measure - barStarts.length + 1) * meter * 60) / bpm);
    measure += segment.bars;
    return {
      id: "score-" + i,
      sheetId: segment.sheetId,
      start,
      left: segment.left,
      right: segment.right,
      top: segment.top,
      bottom: segment.bottom,
    };
  },
);
const project = projectSchema.parse({
  ...imported,
  meta: {
    ...imported.meta,
    title: "銀世界",
    artist: "松本文紀",
  },
  grid: {
    beats,
    downbeats: beatRows
      .filter((r) => Number(r[1]) === 1 && Number(r[2]) === meter)
      .map((r) => Number(r[0]))
      .filter((t) => beats.includes(t)),
    beatsPerBar: meter,
    bpm,
  },
  keyRegions: keys,
  sections: sectionRows
    .map((r, i) => ({
      id: "section" + i,
      start: Number(r[0]),
      end: Math.min(duration, Number(r[1])),
      label: r[2],
    }))
    .filter((s) => s.end > s.start),
  chords: chordRows
    .map((r, i) => ({
      id: "auto" + i,
      start: Number(r[0]),
      end: Math.min(duration, Number(r[1])),
      symbol: symbol(r[2]),
      source: "auto",
    }))
    .filter((c) => c.end > c.start),
  videoSettings: {
    ...imported.videoSettings,
    layout: "standard",
    coverImage:
      "data:image/jpeg;base64," +
      (await readFile(join(out, "cover.jpg"))).toString("base64"),
    scoreSheets: score.sheets,
    scoreCues,
    scoreInk: "light",
    compactPiano: false,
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
const noteChord = project.chords.find((c) => c.start <= 12 && c.end > 12)!;
project.annotations = full
  ? []
  : [
      {
        id: "layout-explanation",
        kind: "custom",
        start: noteChord.start,
        end: noteChord.end,
        targetChordId: noteChord.id,
        source: "manual",
        text: "大七度让主和弦多了一层柔和的色彩。\n听旋律与低音之间的距离，也留意内声部的移动。",
      },
    ];
await writeFile(join(out, "project.json"), JSON.stringify(project, null, 2));
const saved = await fetch(`http://127.0.0.1:8765/projects/${project.id}`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(project),
});
if (!saved.ok) throw new Error(await saved.text());
const energyResult = await fetch(
  `http://127.0.0.1:8765/projects/${project.id}/energy`,
  { method: "POST" },
);
if (!energyResult.ok) throw new Error(await energyResult.text());
const input = {
  project,
  energy: await energyResult.json(),
  audioUrl: `http://127.0.0.1:8766/media/${project.id}`,
};
await renderFrame(
  input,
  Math.round(12 * project.videoSettings.fps),
  join(out, "preview.png"),
);
if (process.argv.includes("--still")) {
  await renderFrame(input, 12, join(out, "preview-opening.png"));
  await renderFrame(
    input,
    27 * project.videoSettings.fps,
    join(out, "preview-last-row.png"),
  );
  const last = project.videoSettings.scoreCues.at(-1)!;
  await renderFrame(
    {
      ...input,
      project: {
        ...project,
        videoSettings: {
          ...project.videoSettings,
          scoreCues: [{ ...last, start: 0 }],
        },
      },
    },
    12 * project.videoSettings.fps,
    join(out, "preview-last-page.png"),
  );
  process.exit(0);
}
let last = -1;
await renderVideo(
  input,
  join(out, full ? "ginsekai-full.mp4" : "standard-harmony-v4-30s.mp4"),
  {
    onStage: console.log,
    onProgress: (p) => {
      const v = Math.floor(p * 10) * 10;
      if (v !== last) {
        console.log(v + "%");
        last = v;
      }
    },
  },
);
console.log(
  "Completed automatic analysis video",
  project.id,
  project.chords.length,
  "chords",
);

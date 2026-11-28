import { z } from "zod";
import { Note } from "tonal";
import { canonicalChord, getChord } from "./chords";
export const harmonicSchema = z.object({
  roman: z.string(),
  func: z.enum(["T", "S", "D", "secondary", "borrowed", "chromatic", "none"]),
  notes: z.array(z.string()),
});
export type HarmonicAnalysis = z.infer<typeof harmonicSchema>;
export function normalizeSymbol(input: string): string {
  const s = canonicalChord(
    input
      .trim()
      .replace(/\s+/g, "")
      .replaceAll("♭", "b")
      .replaceAll("♯", "#")
      .replaceAll("ø", "m7b5")
      .replaceAll("°", "dim")
      .replaceAll("△", "maj")
      .replace(/[()]/g, "")
      .replace(/^([a-g])/, (x) => x.toUpperCase())
      .replace(/\/([a-g])([b#]*)$/, (_, n, acc) => "/" + n.toUpperCase() + acc),
  );
  if (s.toUpperCase() === "N") return "N";
  if (getChord(s).empty) throw new Error("无法识别和弦，请输入 Am7、D7 或 G/B");
  return s;
}
const time = z.number().finite().nonnegative();
export const chordSchema = z
  .object({
    id: z.string().min(1),
    start: time,
    end: time,
    symbol: z.string().refine((s) => {
      try {
        return normalizeSymbol(s) === s;
      } catch {
        return false;
      }
    }, "Invalid canonical chord"),
    source: z.enum(["auto", "manual"]),
    confidence: z.number().min(0).max(1).optional(),
    wrapCardSymbol: z.boolean().optional(),
    analysisOverride: harmonicSchema.partial().optional(),
  })
  .refine((c) => c.end > c.start, "Chord must have positive duration");
export const keySchema = z.object({
  id: z.string(),
  start: time,
  tonic: z.string().refine((n) => !Note.get(n).empty),
  mode: z.enum(["major", "minor"]),
});
const embeddedImage = z
  .string()
  .regex(/^data:image\/(png|jpeg|webp|svg\+xml);base64,/);
export const coverSchema = z.object({
  template: z.enum(["showcase", "cutout", "blur"]).default("cutout"),
  tone: z.enum(["light", "dark"]).default("light"),
  palette: z.enum(["cover", "claude", "slate"]).default("cover"),
  textSide: z.enum(["left", "right"]).default("left"),
  headline: z.string().max(40).default(""),
  tag: z.string().max(20).default("和声分析"),
  subtitle: z.string().max(80).optional(),
  motif: z.enum(["progression", "keys", "none"]).default("progression"),
  subject: embeddedImage.optional(),
  subjectScale: z.number().min(0.5).max(1.8).default(1),
  subjectX: z.number().min(-0.5).max(0.5).default(0),
  subjectY: z.number().min(-0.5).max(0.5).default(0),
  size: z.enum(["1080p", "4K", "bilibili"]).default("1080p"),
});
export const videoSchema = z.object({
  sourceLabel: z.string().max(160).default(""),
  layout: z.enum(["midnight", "standard"]).default("midnight"),
  standardStyle: z.enum(["glass", "board"]).default("board"),
  boardPalette: z.enum(["cover", "claude", "slate"]).default("cover"),
  boardTone: z.enum(["dark", "light"]).default("dark"),
  coverImage: embeddedImage.optional(),
  scoreSheets: z
    .array(
      z.object({
        id: z.string(),
        image: embeddedImage,
        aspect: z.number().positive(),
      }),
    )
    .default([]),
  scoreCues: z
    .array(
      z
        .object({
          id: z.string(),
          sheetId: z.string(),
          left: z.number().min(0).max(99).default(0),
          right: z.number().min(1).max(100).default(100),
          startBar: z.number().int().positive().optional(),
          timingSource: z.enum(["auto", "manual"]).optional(),
          anchorX: z.number().min(0).max(100).optional(),
          anchorY: z.number().min(0).max(100).optional(),
          start: time,
          top: z.number().min(0).max(99).default(0),
          bottom: z.number().min(1).max(100).default(100),
        })
        .refine((c) => c.bottom > c.top && c.right > c.left),
    )
    .default([]),
  scoreInk: z.enum(["light", "original"]).default("light"),
  compactPiano: z.boolean().default(false),
  aspect: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  theme: z.enum(["Midnight", "Paper"]).default("Midnight"),
  intro: z.boolean().default(true),
  introDuration: z.number().min(3).max(6).default(4),
  introMode: z.enum(["overlay", "silent"]).default("overlay"),
  outro: z.boolean().default(true),
  outroDuration: z.number().positive().default(6),
  endBar: z.number().int().positive().optional(),
  transitions: z.boolean().default(true),
  autoAnnotations: z.boolean().default(true),
  density: z.enum(["low", "standard", "high"]).default("standard"),
  progressions: z.boolean().default(true),
  language: z.enum(["zh", "en", "both"]).default("both"),
  roman: z.boolean().default(true),
  piano: z.boolean().default(true),
  pianoStyle: z.enum(["classic", "photo"]).default("classic"),
  circle: z.boolean().default(true),
  voiceLeading: z.boolean().default(true),
  beats: z.boolean().default(true),
  progress: z.boolean().default(true),
  watermark: z.boolean().default(false),
  creator: z.string().default(""),
  watermarkPosition: z
    .enum(["top-left", "top-right", "bottom-left", "bottom-right"])
    .default("top-right"),
  outroText: z.string().default(""),
  fps: z.union([z.literal(30), z.literal(60)]).default(60),
  resolution: z.enum(["1080p", "4K"]).default("1080p"),
  visualOffsetFrames: z.number().int().min(-2).max(2).default(-1),
  previewQuality: z.enum(["draft", "full"]).default("draft"),
  cover: coverSchema.default({}),
});
export const gridSchema = z.object({
  beats: z.array(time).min(2),
  downbeats: z.array(time),
  beatsPerBar: z.number().int().min(1).max(16),
  bpm: z.number().positive(),
  meterRegions: z
    .array(
      z.object({
        bar: z.number().int().positive(),
        numerator: z.number().int().min(1).max(16),
        denominator: z.literal(4),
      }),
    )
    .optional(),
});
export const projectSchema = z
  .object({
    id: z.string().uuid(),
    version: z.literal(1),
    meta: z.object({
      title: z.string().min(1),
      artist: z.string().optional(),
      durationSec: z.number().positive(),
      audioFile: z.string().regex(/^audio\/original\.(mp3|wav|flac|m4a)$/),
    }),
    grid: gridSchema,
    gridHistory: z
      .array(z.object({ savedAt: z.string(), grid: gridSchema }))
      .max(10)
      .optional(),
    keyRegions: z.array(keySchema).min(1),
    sections: z.array(
      z.object({ id: z.string(), start: time, end: time, label: z.string() }),
    ),
    chords: z.array(chordSchema),
    annotations: z.array(
      z.object({
        id: z.string(),
        kind: z.enum([
          "secondary",
          "borrowed",
          "cadence",
          "modulation",
          "progression",
          "special",
          "custom",
          "overview",
        ]),
        start: time,
        end: time,
        text: z.string(),
        targetChordId: z.string().optional(),
        chordIds: z.array(z.string()).optional(),
        source: z.enum(["auto", "manual"]),
        hidden: z.boolean().optional(),
      }),
    ),
    videoSettings: videoSchema,
  })
  .superRefine((p, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (
      p.grid.meterRegions?.some(
        (m, i) =>
          (i === 0 && m.bar !== 1) ||
          (i > 0 && m.bar <= p.grid.meterRegions![i - 1].bar),
      )
    )
      fail("Meter regions must begin at bar 1 and be sorted and unique");
    if (p.grid.beats.some((b, i) => i > 0 && b <= p.grid.beats[i - 1]))
      fail("Beats must be sorted and unique");
    if (p.grid.downbeats.some((b) => !p.grid.beats.includes(b)))
      fail("Downbeats must belong to beats");
    if (
      p.chords.some(
        (c, i) =>
          c.end > p.meta.durationSec + 0.001 ||
          (i > 0 && c.start < p.chords[i - 1].end - 0.000001),
      )
    )
      fail("Chords must be sorted, within duration and non-overlapping");
    if (new Set(p.chords.map((c) => c.id)).size !== p.chords.length)
      fail("Duplicate chord IDs");
    if (
      p.keyRegions[0].start !== 0 ||
      p.keyRegions.some(
        (k, i) =>
          k.start >= p.meta.durationSec ||
          (i > 0 && k.start <= p.keyRegions[i - 1].start),
      )
    )
      fail("Key regions must start at zero and be strictly sorted");
    if (p.sections.some((s) => s.end <= s.start || s.end > p.meta.durationSec))
      fail("Invalid section bounds");
  });
export type Project = z.infer<typeof projectSchema>;
export type ChordEvent = z.infer<typeof chordSchema>;
export type KeyRegion = z.infer<typeof keySchema>;
export const keyAt = (p: Project, t: number) =>
  [...p.keyRegions].reverse().find((k) => k.start <= t) ?? p.keyRegions[0];
export const functionColors: Record<HarmonicAnalysis["func"], string> = {
  T: "#4FC1B0",
  S: "#E6B450",
  D: "#F07A5F",
  secondary: "#E27AC9",
  borrowed: "#9B8CFF",
  chromatic: "#8A8F98",
  none: "#5E616B",
};
export const functionNames: Record<HarmonicAnalysis["func"], string> = {
  T: "Tonic",
  S: "Subdominant",
  D: "Dominant",
  secondary: "Secondary dominant",
  borrowed: "Borrowed",
  chromatic: "Chromatic",
  none: "No chord",
};

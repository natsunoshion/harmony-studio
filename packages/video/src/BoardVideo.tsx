import React, { useEffect, useMemo, useState } from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  analyze,
  barAtTime,
  cardSymbolLines,
  functionColors,
  keyAt,
  meterAt,
  type Project,
} from "@harmony/core";
import { ChordSymbol, RomanNumeral, ScoreRow } from "@harmony/ui";
import type { VideoProps } from "./HarmonyVideo";
import { AudioSpectrum } from "./AudioSpectrum";
import { frameState, videoTimeline } from "./timing";
import {
  bandHeight,
  boardRows,
  noteBottoms,
  overviewLines,
  placeNotes,
  NOTE_LINE,
  LANE_GAP,
  LEADER,
  rowCards,
  resetTextMetrics,
  rowIndexAt,
  scoreUnionRatio,
  ROWS_PER_PAGE,
  type BoardNote,
  type BoardRow,
  type PlacedNote,
} from "./board-layout";
import "./board-video.css";

const LANE = 1264;
const NOTE_FONT = 24;

/** Leader from the chord dot to the note box, as one stroke with rounded elbows (y grows upward from the band floor). */
function leaderPath(n: PlacedNote, bottom: number, band: number) {
  const x0 = n.ax + 0.75;
  const xt = Math.max(n.x + 1.5, Math.min(x0, n.x + n.width - 8));
  const Y = (v: number) => band - v;
  if (Math.abs(xt - x0) < 2) return `M${x0},${Y(2.75)}V${Y(bottom + 1)}`;
  // Run the horizontal part through the empty gap under the box, never along another box's edge.
  const mid = n.lane === 1 && bottom > LEADER ? bottom - LANE_GAP / 2 : LEADER / 2;
  const s = Math.sign(xt - x0);
  const r = Math.min(5, Math.abs(xt - x0) / 2, mid - 3);
  return (
    `M${x0},${Y(2.75)}V${Y(mid - r)}Q${x0},${Y(mid)} ${x0 + s * r},${Y(mid)}` +
    `H${xt - s * r}Q${xt},${Y(mid)} ${xt},${Y(mid + r)}V${Y(bottom + 1)}`
  );
}
// Vertical rhythm of the right column; must match board-video.css.
const V = { top: 40, bottom: 34, header: 34, headerGap: 18, scorePad: 20, scoreMax: 320, labelGap: 14, label: 22, pageGap: 10, rowGap: 14, card: 100, track: 26, notesGap: 8, overviewPad: 0, scoreMin: 230 };
// Invisible PROGRESSION label at the left of the label row; first-row notes clear of it may rise into that row.
const LABEL_BOX_W = 190;
const OVERVIEW_FONT = 24;
const SHEEN_EVERY = 8;
const OVERVIEW_TEXT_W = LANE - 340;

type Palette = { h: number; s: number; accent: number; accentS: number };
const PALETTES: Record<"claude" | "slate", Palette> = {
  claude: { h: 40, s: 0.1, accent: 15, accentS: 0.62 },
  slate: { h: 215, s: 0.16, accent: 200, accentS: 0.42 },
};
const DEFAULT_PALETTE: Palette = { h: 218, s: 0.28, accent: 200, accentS: 0.5 };
const paletteCache = new Map<string, Palette>();

function hsl(r: number, g: number, b: number) {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2,
    d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return { h: h < 0 ? h + 360 : h, s, l };
}

/** Base hue from the cover's average colour, accent from its most saturated mid-tone pixels. */
function useCoverPalette(coverImage?: string): Palette {
  const [palette, setPalette] = useState<Palette>(
    () => (coverImage && paletteCache.get(coverImage)) || DEFAULT_PALETTE,
  );
  useEffect(() => {
    if (!coverImage) return setPalette(DEFAULT_PALETTE);
    const hit = paletteCache.get(coverImage);
    if (hit) return setPalette(hit);
    let alive = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 32, 32);
      const d = ctx.getImageData(0, 0, 32, 32).data;
      let r = 0,
        g = 0,
        b = 0,
        best = -1,
        accent = DEFAULT_PALETTE.accent;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i];
        g += d[i + 1];
        b += d[i + 2];
        const p = hsl(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
        const score = p.s * (1 - Math.abs(p.l - 0.55) * 1.6);
        if (score > best) {
          best = score;
          accent = p.h;
        }
      }
      const n = d.length / 4;
      const avg = hsl(r / n / 255, g / n / 255, b / n / 255);
      const result = { h: avg.h, s: Math.min(0.42, Math.max(0.16, avg.s)), accent, accentS: 0.5 };
      paletteCache.set(coverImage, result);
      if (alive) setPalette(result);
    };
    img.src = coverImage;
    return () => {
      alive = false;
    };
  }, [coverImage]);
  return palette;
}

function themeVars({ h, s, accent, accentS }: Palette, light: boolean): React.CSSProperties {
  const p = (k: number) => `${Math.round(Math.min(1, k) * 100)}%`;
  const vars = light
    ? {
        "--bg": `hsl(${h} ${p(s * 0.5)} 95%)`,
        "--glow-a": `hsl(${accent} ${p(accentS)} 72% / 0.2)`,
        "--glow-b": `hsl(${h} ${p(s)} 80% / 0.25)`,
        "--wave-1": `hsl(${h} ${p(s)} 89% / 0.85)`,
        "--wave-2": `hsl(${h} ${p(s * 1.1)} 84% / 0.6)`,
        "--wave-3": `hsl(${accent} ${p(accentS)} 72% / 0.3)`,
        "--wave-line": `hsl(${accent} ${p(accentS)} 50% / 0.35)`,
        "--accent": `hsl(${accent} ${p(accentS * 1.1)} 46%)`,
      }
    : {
        "--bg": `hsl(${h} ${p(s * 0.7)} 11%)`,
        "--glow-a": `hsl(${accent} ${p(accentS * 1.1)} 46% / 0.16)`,
        "--glow-b": `hsl(${h} ${p(s)} 40% / 0.14)`,
        "--wave-1": `hsl(${h} ${p(s * 0.9)} 16% / 0.7)`,
        "--wave-2": `hsl(${h} ${p(s)} 20% / 0.55)`,
        "--wave-3": `hsl(${accent} ${p(accentS * 0.9)} 34% / 0.26)`,
        "--wave-line": `hsl(${accent} ${p(accentS * 1.2)} 74% / 0.22)`,
        "--accent": `hsl(${accent} ${p(Math.max(0.45, accentS * 1.2))} 72%)`,
      };
  return vars as React.CSSProperties;
}

function wavePoints(t: number, baseY: number, amp: number, len: number, speed: number, phase: number) {
  const pts: string[] = [];
  for (let x = 0; x <= 1920; x += 32) {
    const y =
      baseY +
      amp * Math.sin((2 * Math.PI * x) / len + t * speed + phase) +
      amp * 0.35 * Math.sin((2 * Math.PI * x) / (len * 0.47) - t * speed * 0.6 + phase * 1.7);
    pts.push(`${x} ${y.toFixed(1)}`);
  }
  return pts;
}
const waveFill = (pts: string[]) => `M0 1080 L${pts.join(" L")} L1920 1080 Z`;

function BoardBackdrop({ time }: { time: number }) {
  return (
    <div className="board-backdrop">
      <div className="board-glow" />
      <svg className="board-waves" viewBox="0 0 1920 1080" preserveAspectRatio="none">
        <path d={waveFill(wavePoints(time, 836, 30, 1900, 0.22, 0))} fill="var(--wave-1)" />
        <path d={waveFill(wavePoints(time, 912, 24, 1400, -0.18, 1.3))} fill="var(--wave-2)" />
        <path d={waveFill(wavePoints(time, 986, 18, 2300, 0.27, 2.6))} fill="var(--wave-3)" />
        <path
          d={`M${wavePoints(time, 806, 26, 1650, 0.2, 0.8).join(" L")}`}
          fill="none"
          stroke="var(--wave-line)"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}

const CHORD_RE = /^([A-G])([b#]?)(m(?!aj)|dim|aug|sus[24]?)?(.*?)(?:\/([A-G][b#]?))?$/;
/** Rendered width of a chord symbol in em, calibrated against ChordSymbol in the board font. */
function symbolEm(symbol: string) {
  const m = CHORD_RE.exec(symbol);
  if (!m) return symbol.length * 0.6;
  const quality = m[3] === "m" ? 0.7 : (m[3]?.length ?? 0) * 0.45;
  return (0.7 + (m[2] ? 0.65 : 0) + quality + m[4].length * 0.3 + (m[5] ? (m[5].length + 1) * 0.36 : 0)) * 1.05;
}
const fit = (em: number, room: number, base: number, min: number) => Math.max(min, Math.min(base, room / em));

const prettyTonic = (t: string) => t.replace(/^([A-G])b/, "$1♭").replace(/^([A-G])#/, "$1♯");
const keyName = (k: { tonic: string; mode: string }) =>
  `${prettyTonic(k.tonic)} ${k.mode === "minor" ? "小调" : "大调"}`;
const clock = (sec: number) =>
  `${Math.floor(sec / 60).toString().padStart(2, "0")}:${Math.floor(sec % 60).toString().padStart(2, "0")}`;

function BoardRowView({
  project,
  row,
  placed,
  band,
  maxLines,
  time,
  state,
  activeChordId,
  chordPop,
}: {
  project: Project;
  row: BoardRow;
  placed: PlacedNote[];
  band: number;
  maxLines: number;
  time: number;
  state: "past" | "active" | "future";
  activeChordId: string | null;
  chordPop: number;
}) {
  const span = Math.max(0.001, row.end - row.start);
  const toX = (t: number) => ((t - row.start) / span) * LANE;
  const bottoms = noteBottoms(placed, NOTE_FONT, maxLines);
  const cards = useMemo(() => rowCards(project, row), [project.chords, project.keyRegions, row]);
  const changes = project.keyRegions.filter(
    (k) => k.start > 0.05 && k.start >= row.start - 0.05 && k.start < row.end - 0.05,
  );
  const progress = state === "past" ? LANE : state === "future" ? 0 : Math.max(0, Math.min(LANE, toX(time)));
  return (
    <div className={`board-row is-${state}`}>
      <div className="board-notes" style={{ height: band }}>
        {placed.map((n, i) => {
          const status = time >= n.end ? "past" : time >= n.start ? "active" : "future";
          const bottom = bottoms[i];
          return (
            <React.Fragment key={n.id}>
              <div
                className={`board-note is-${status}`}
                style={{ left: n.x, bottom, width: n.width, borderLeftColor: n.color, WebkitLineClamp: maxLines }}
              >
                {n.text.replaceAll("<->", "↔").replaceAll("->", "→").replaceAll("<-", "←")}
              </div>
              <svg className={`board-leader is-${status}`} width={LANE} height={band} style={{ color: n.color }}>
                <path d={leaderPath(n, bottom, band)} />
              </svg>
              <i className={`board-dot is-${status}`} style={{ left: n.ax - 2.5, color: n.color }} />
            </React.Fragment>
          );
        })}
      </div>
      <div className="board-cards">
        <span className="board-bar">{barAtTime(project, row.start + 0.001)}</span>
        {cards.map((c) => {
          const left = toX(c.start);
          const width = Math.max(4, toX(c.end) - left - 6);
          const active = !!activeChordId && c.ids.includes(activeChordId) && state === "active";
          const played = active ? Math.max(0, Math.min(width, toX(time) - left)) : 0;
          const narrow = width < 96;
          const room = width - (narrow ? 19 : 30);
          const split = c.wrap ? cardSymbolLines(c.symbol) : undefined;
          return (
            <div
              key={c.id + row.start}
              className={`board-card${active ? " is-active" : ""}${narrow ? " is-narrow" : ""}`}
              style={
                {
                  left,
                  width,
                  "--sym": `${fit(symbolEm(split?.[0] ?? c.symbol), room, split || narrow ? 28 : 34, 15)}px`,
                  "--rom": `${fit(c.roman.length * 0.5, room, narrow ? 19 : 23, 12)}px`,
                  "--fn": c.color,
                  transform: active ? `translateY(${-3 * chordPop}px)` : undefined,
                } as React.CSSProperties
              }
            >
              {played > 0 && <span className="board-card-played" style={{ width: played }} />}
              <span className="board-card-stripe" />
              <div className={split ? "board-card-symbol is-stacked" : "board-card-symbol"}>
                <ChordSymbol symbol={split?.[0] ?? c.symbol} />
                {split && <span className="board-card-addition">{split[1].replaceAll("b", "♭").replaceAll("#", "♯")}</span>}
              </div>
              {project.videoSettings.roman && (
                <div className="board-card-roman">
                  <RomanNumeral value={c.roman} />
                </div>
              )}
            </div>
          );
        })}
        {state === "active" && <i className="board-playhead" style={{ left: toX(time) - 1.5 }} />}
      </div>
      <div className="board-track">
        <i className="board-track-fill" style={{ width: progress }} />
        {changes.map((k) => (
          <span key={k.id} className="board-modulation" style={{ left: Math.min(LANE - 150, toX(k.start)) }}>
            转 {keyName(k)}
          </span>
        ))}
      </div>
    </div>
  );
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

// Board cover slot in the 1920x1080 canvas (see .board-album / .board-cover).
const COVER_SLOT = { x: 56, y: 92, size: 480 };
const INTRO_COVER = { x: 290, y: 220, size: 640 };
const OUTRO_LEAD = 0.9;
type TextSlot = { x: number; y: number; size: number; spacing: number };
// Where .board-source, the title h1 and .board-artist sit in the album column.
const TEXT_SLOTS: Record<"source" | "title" | "artist", TextSlot> = {
  source: { x: 56, y: 40, size: 22, spacing: 1 },
  title: { x: 56, y: 600, size: 52, spacing: 2 },
  artist: { x: 56, y: 670.4, size: 26, spacing: 2 },
};

const textUnits = (text: string, latin: number) => {
  let units = 0;
  for (const ch of text) units += ch.charCodeAt(0) > 0x2e80 ? 1 : latin;
  return Math.max(1, units);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Record-sleeve opening: the record slides out from behind the cover while the title comes in,
 * slides back into the sleeve, then the sleeve flies into the board's cover slot.
 */
function BoardIntro({ rawTime: t, project }: { rawTime: number; project: Project }) {
  const settings = project.videoSettings;
  const appear = easeOutCubic(t / 0.7);
  const slide = easeInOutCubic((t - 0.35) / 0.9) - easeInOutCubic((t - 1.7) / 0.5);
  const fly = easeInOutCubic((t - 2.0) / 0.85);

  const size = lerp(INTRO_COVER.size, COVER_SLOT.size, fly) * (0.94 + 0.06 * appear);
  const x = lerp(INTRO_COVER.x, COVER_SLOT.x, fly) + (lerp(INTRO_COVER.size, COVER_SLOT.size, fly) - size) / 2;
  const y = lerp(INTRO_COVER.y, COVER_SLOT.y, fly) + (lerp(INTRO_COVER.size, COVER_SLOT.size, fly) - size) / 2;

  const title = project.meta.title;
  const titleSize = Math.max(64, Math.min(150, 520 / textUnits(title, 0.55)));
  // Source, title and artist stack centred beside the record, then each flies to its board slot.
  const lines: { key: string; text: string; className: string; from: TextSlot; to: TextSlot; delay: number }[] = [];
  const stackH = 33 + 14 + titleSize * 1.2 + 14 + 51;
  let top = 540 - stackH / 2;
  if (settings.sourceLabel) {
    lines.push({ key: "source", text: settings.sourceLabel, className: "board-intro-source", from: { x: 1300, y: top, size: 22, spacing: 3 }, to: TEXT_SLOTS.source, delay: 0 });
  }
  top += 33 + 14;
  lines.push({ key: "title", text: title, className: "board-intro-title", from: { x: 1300, y: top, size: titleSize, spacing: titleSize * 0.06 }, to: TEXT_SLOTS.title, delay: 0.05 });
  top += titleSize * 1.2 + 14;
  if (project.meta.artist) {
    lines.push({ key: "artist", text: project.meta.artist, className: "board-intro-artist", from: { x: 1300, y: top, size: 34, spacing: 4 }, to: TEXT_SLOTS.artist, delay: 0.1 });
  }

  return (
    <div className="board-intro" aria-hidden="true">
      <div
        className="board-intro-sleeve"
        style={{ left: x, top: y, width: size, height: size, opacity: appear }}
      >
        <div
          className="board-intro-record"
          style={{ left: `${3 + 52 * slide}%`, opacity: t < 2.2 ? 1 : 0 }}
        >
          <div className="board-intro-record-disc" style={{ transform: `rotate(${t * 140}deg)` }}>
            <div
              className="board-intro-record-label"
              style={settings.coverImage ? { backgroundImage: `url("${settings.coverImage}")` } : undefined}
            />
          </div>
          <div className="board-intro-record-sheen" />
        </div>
        <div className="board-intro-cover" style={{ borderRadius: size * 0.071 }}>
          {settings.coverImage ? <Img src={settings.coverImage} /> : <div className="board-cover-empty" />}
        </div>
      </div>
      {lines.map(({ key, text, className, from, to, delay }) => {
        const enter = easeOutCubic((t - 0.55 - delay * 2) / 0.75);
        // The cover leads; text follows and drops to its row first, so it never crosses the sleeve.
        const moveX = easeInOutCubic((t - 2.3 - delay) / 0.95);
        const moveY = easeOutCubic((t - 2.3 - delay) / 0.95);
        return (
          <div
            key={key}
            className={className}
            style={{
              left: lerp(from.x, to.x, moveX) + (1 - enter) * 48,
              top: lerp(from.y, to.y, moveY),
              fontSize: lerp(from.size, to.size, moveX),
              letterSpacing: lerp(from.spacing, to.spacing, moveX),
              opacity: enter,
            }}
          >
            {text}
          </div>
        );
      })}
    </div>
  );
}

/** Closing card; `oTime` is negative during the crossfade that starts before the music stops. */
function BoardOutro({ oTime, outroSec, project }: { oTime: number; outroSec: number; project: Project }) {
  const closing = project.videoSettings.outroText.trim() || "Thanks for listening";
  const enter = easeOutCubic((oTime + 0.55) / 0.75);
  const size = Math.min(150, 1000 / textUnits(closing, 0.44));
  return (
    <div className="board-outro" style={{ opacity: enter }} aria-hidden="true">
      <p
        className="board-outro-thanks"
        style={{
          fontSize: size,
          letterSpacing: `${0.01 + 0.05 * (1 - enter)}em`,
          filter: `blur(${(1 - enter) * 10}px)`,
          transform: `scale(${0.97 + 0.03 * enter})`,
          backgroundPosition: `${10 + 80 * easeInOutCubic((oTime + 0.3) / (outroSec + 0.3))}% 50%`,
        }}
      >
        {closing}
      </p>
    </div>
  );
}

export function BoardVideo({ project, audioUrl, energy }: VideoProps) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const tl = useMemo(() => videoTimeline(project), [project]);
  const [fontEpoch, setFontEpoch] = useState(0);
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => {
      if (!alive) return;
      resetTextMetrics();
      setFontEpoch((e) => e + 1);
    });
    return () => {
      alive = false;
    };
  }, []);
  const introFrames = Math.round(tl.introSec * fps);
  const rawTime = frame / fps;
  const rawMusicTime = (frame - introFrames) / fps;
  const endMusicFrame = Math.round(tl.musicEndSec * fps);
  // Freeze board playhead & chord state right at the Finis bar during outro fade-out
  const musicFrame = Math.min(Math.max(0, frame - introFrames), endMusicFrame);
  const inIntro = tl.introSec > 0 && frame < introFrames;
  const outroT = rawMusicTime - tl.musicEndSec;
  const inOutro = tl.outroSec > 0 && outroT >= -OUTRO_LEAD;

  const boardIntroOpacity = inIntro ? easeInOutCubic((rawTime - 2.6) / 0.75) : 1;
  // The board starts dissolving before the playhead stops so the closing card is already in place.
  const boardOutroOpacity =
    inOutro && project.videoSettings.outro
      ? 1 - easeInOutCubic((outroT + OUTRO_LEAD) / (OUTRO_LEAD + 0.15))
      : 1;
  const boardOpacity = boardIntroOpacity * boardOutroOpacity;

  const { chord, time, key, age } = frameState(project, musicFrame, fps);
  const settings = project.videoSettings;
  const light = settings.boardTone === "light";
  const coverPalette = useCoverPalette(settings.coverImage);
  const palette = settings.boardPalette === "cover" ? coverPalette : PALETTES[settings.boardPalette];

  const cues = useMemo(() => [...settings.scoreCues].sort((a, b) => a.start - b.start), [settings.scoreCues]);
  const cue = [...cues].reverse().find((c) => c.start <= time + 0.025);
  const cueAge = cue ? Math.max(0, time - cue.start) : 1;
  const section = project.sections.find((s) => s.start <= time && time < s.end);

  const rows = useMemo(
    () => boardRows(project),
    [settings.scoreCues, project.grid.downbeats, project.meta.durationSec],
  );
  const notes: BoardNote[] = useMemo(
    () =>
      project.annotations
        .filter((a) => a.source === "manual" && a.kind !== "overview" && !a.hidden && a.text.trim().length > 0)
        .map((a) => {
          const target =
            (a.targetChordId ? project.chords.find((c) => c.id === a.targetChordId) : undefined) ??
            project.chords.find((c) => c.start <= a.start + 0.05 && a.start < c.end);
          const an = target ? analyze(target, keyAt(project, target.start)) : null;
          return {
            id: a.id,
            text: a.text.trim(),
            start: a.start,
            end: a.end,
            anchor: a.start,
            color: an ? functionColors[an.func] : "#f4efe6",
          };
        }),
    [project.annotations, project.chords, project.keyRegions],
  );

  const overviews = useMemo(
    () =>
      project.annotations
        .filter((a) => a.source === "manual" && a.kind === "overview" && !a.hidden && a.text.trim().length > 0)
        .sort((a, b) => a.start - b.start),
    [project.annotations],
  );

  const rowIdx = rowIndexAt(rows, time);
  const page = Math.floor(rowIdx / ROWS_PER_PAGE);
  const pageRows = rows.slice(page * ROWS_PER_PAGE, page * ROWS_PER_PAGE + ROWS_PER_PAGE);
  const pageStart = pageRows[0]?.start ?? 0;
  const pageEnd = pageRows.at(-1)?.end ?? project.meta.durationSec;
  // One overview per page keeps the layout stable: the one playing now, else the latest one already started.
  const pageOverviews = overviews.filter((a) => a.start < pageEnd - 0.05 && a.end > pageStart + 0.05);
  const overview =
    pageOverviews.find((a) => a.start <= time && time < a.end) ??
    [...pageOverviews].reverse().find((a) => a.start <= time) ??
    pageOverviews[0];
  const overviewStart = overview ? Math.max(pageStart, overview.start) : 0;
  const overviewEnd = overview ? Math.min(pageEnd, overview.end) : 0;
  const overviewFadeIn = overview
    ? Math.max(0, Math.min(1, (time - overviewStart) / 0.35))
    : 0;
  const overviewFadeOut = overview
    ? Math.max(0, Math.min(1, (overviewEnd - time) / 0.45))
    : 0;
  const overviewOpacity = overview
    ? time < overviewStart - 0.05 || time >= overviewEnd
      ? 0
      : Math.min(overviewFadeIn, overviewFadeOut)
    : 0;
  const overviewH = overview
    ? overviewLines(overview.text.trim(), OVERVIEW_FONT, OVERVIEW_TEXT_W) * NOTE_LINE + V.overviewPad
    : 0;
  const pageAge = time - (pageRows[0]?.start ?? 0);
  const pageEase = 1 - Math.pow(1 - (page === 0 ? 1 : Math.min(1, pageAge / 0.35)), 3);

  const layout = useMemo(() => {
    const ratio = scoreUnionRatio(settings);
    const scoreFull = ratio ? Math.min(V.scoreMax, (LANE - V.scorePad) * ratio) : 0;
    const labelRow = Math.max(V.label, overviewH);
    const available =
      1080 - V.top - V.bottom - V.header - V.headerGap - scoreFull - V.scorePad - V.labelGap - labelRow - V.pageGap -
      (pageRows.length - 1) * V.rowGap - pageRows.length * (V.notesGap + V.card + V.track);
    const rise = overviewH ? undefined : { fromX: LABEL_BOX_W, by: V.label + V.pageGap };
    const placed = pageRows.map((row) => {
      const span = Math.max(0.001, row.end - row.start);
      const rowNotes = notes.filter((n) => n.anchor >= row.start - 0.1 && n.anchor < row.end - 0.1);
      return placeNotes(rowNotes, LANE, (t) => ((t - row.start) / span) * LANE, NOTE_FONT);
    });
    let maxLines = 4;
    const bandsAt = (lines: number) => placed.map((p, i) => bandHeight(p, NOTE_FONT, lines, i === 0 ? rise : undefined));
    let bands = bandsAt(maxLines);
    const need = () => bands.reduce((a, b) => a + b, 0);
    // Give up score height before clipping notes, and only clip once the score hits its floor.
    const scoreRoom = ratio ? Math.max(0, scoreFull - Math.min(scoreFull, V.scoreMin)) : 0;
    let shrink = Math.min(scoreRoom, Math.max(0, need() - available));
    while (maxLines > 1 && need() > available + shrink) {
      maxLines--;
      bands = bandsAt(maxLines);
      shrink = Math.min(scoreRoom, Math.max(0, need() - available));
    }
    return { placed, bands, maxLines, scoreMax: scoreFull - shrink };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rows, notes, overviewH, settings.scoreCues, settings.scoreSheets, fontEpoch]);
  const scoreStyle = { maxHeight: layout.scoreMax, ...(cueAge < 0.1 ? { opacity: 0.72 + 2.8 * cueAge } : {}) };

  const chordPop = chord
    ? spring({ frame: Math.max(0, Math.round(age)), fps, config: { damping: 18, stiffness: 260, mass: 0.6 } })
    : 1;

  const sortedKeys = useMemo(() => [...project.keyRegions].sort((a, b) => a.start - b.start), [project.keyRegions]);
  const keyIdx = sortedKeys.findIndex((k) => k.id === key.id);
  const prevKey = keyIdx > 0 ? sortedKeys[keyIdx - 1] : null;
  const keyAge = time - key.start;
  const modulating = !!prevKey && keyAge >= 0 && keyAge <= 2.4;
  const meter = meterAt(project, time + 0.5 / fps);
  const sectionLabel = section?.label.trim() ?? "";

  return (
    <AbsoluteFill>
      <div
        className={`board-video${light ? " is-light" : ""}`}
        style={{ transform: `scale(${width / 1920})`, ...themeVars(palette, light) }}
      >
        <BoardBackdrop time={rawTime} />
        <div
          className="board-stage-layer"
          style={{
            opacity: boardOpacity,
            visibility: boardOpacity > 0.002 ? "visible" : "hidden",
          }}
        >
        <aside className="board-album">
          <div className="board-source" style={{ opacity: inIntro ? 0 : 1 }}>{settings.sourceLabel}</div>
          <div
            className="board-cover"
            style={{ opacity: inIntro ? 0 : 1 }}
          >
            {settings.coverImage ? <Img src={settings.coverImage} /> : <div className="board-cover-empty" />}
          </div>
          <div className="board-title-row">
            <h1 style={{ opacity: inIntro ? 0 : 1 }}>{project.meta.title}</h1>
            <div className={`board-key-badge${modulating ? " is-modulating" : ""}`}>
              {modulating && prevKey ? (
                <span>
                  {prettyTonic(prevKey.tonic)}
                  {prevKey.mode === "minor" ? "m" : ""} → {prettyTonic(key.tonic)}
                  {key.mode === "minor" ? "m" : ""}
                </span>
              ) : (
                <span>{keyName(key)}</span>
              )}
              <em>
                {meter.numerator}/{meter.denominator}
              </em>
            </div>
          </div>
          <p className="board-artist" style={{ opacity: inIntro ? 0 : 1 }}>{project.meta.artist}</p>
          <AudioSpectrum energy={energy} time={time} />
          <div className="board-clock">
            <div className="board-clock-track">
              <i style={{ width: `${Math.min(100, (time / tl.musicEndSec) * 100)}%` }} />
            </div>
            <div className="board-clock-times">
              <span>{clock(Math.min(time, tl.musicEndSec))}</span>
              <span>-{clock(Math.max(0, tl.musicEndSec - time))}</span>
            </div>
          </div>
        </aside>
        <main className="board-main">
          <header className="board-header">
            {sectionLabel && (
              <span className="board-section">
                {sectionLabel.toUpperCase()}
              </span>
            )}
            {cue && (
              <span className="board-page-no">
                {cues.indexOf(cue) + 1} / {cues.length}
              </span>
            )}
          </header>
          {cue && (
            <div className="board-score">
              <ScoreRow
                settings={settings}
                cue={cue}
                compactVertical
                lightInk={!light && settings.scoreInk === "light"}
                data-score-cue={cue.id}
                style={scoreStyle}
              />
            </div>
          )}
          <div className="board-label" style={{ height: Math.max(V.label, overviewH) }}>
            {overview && overviewOpacity > 0.005 && (
              <div
                className={`board-overview${overview.start <= time && time < overview.end ? " is-active" : ""}`}
                style={{
                  opacity: overviewOpacity,
                }}
              >
                <svg
                  className="board-overview-star"
                  viewBox="0 0 24 24"
                  width="26"
                  height="26"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="overview-star-gold" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#f0ca72" />
                      <stop offset="55%" stopColor="#d49b3c" />
                      <stop offset="100%" stopColor="#a66e20" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M12 2.4l2.92 5.92 6.53.95-4.73 4.61 1.12 6.51L12 17.32l-5.84 3.07 1.12-6.51L2.55 9.27l6.53-.95L12 2.4z"
                    fill="url(#overview-star-gold)"
                    stroke="#8a5a18"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
                <p
                  style={{
                    backgroundPosition: `${10 + 80 * ((Math.sin((time - overviewStart) * 0.8) + 1) / 2)}% 50%`,
                  }}
                >
                  {overview.text
                    .trim()
                    .replaceAll("<->", "↔")
                    .replaceAll("->", "→")
                    .replaceAll("<-", "←")}
                </p>
              </div>
            )}
          </div>
          <div
            className="board-page"
            style={{
              opacity: 0.4 + 0.6 * pageEase,
              transform: `translateY(${(1 - pageEase) * 14}px)`,
            }}
          >
            {pageRows.map((row, i) => {
              const idx = page * ROWS_PER_PAGE + i;
              return (
                <BoardRowView
                  key={row.start}
                  project={project}
                  row={row}
                  placed={layout.placed[i] ?? []}
                  band={layout.bands[i] ?? 24}
                  maxLines={layout.maxLines}
                  time={time}
                  state={idx < rowIdx ? "past" : idx === rowIdx ? "active" : "future"}
                  activeChordId={chord?.id ?? null}
                  chordPop={chordPop}
                />
              );
            })}
          </div>
        </main>
        {settings.watermark && settings.creator && <div className="board-credit">{settings.creator}</div>}
        </div>
        {inIntro && (
          <BoardIntro rawTime={rawTime} project={project} />
        )}
        {inOutro && settings.outro && (
          <BoardOutro
            oTime={outroT}
            outroSec={tl.outroSec}
            project={project}
          />
        )}
        {inOutro && !settings.outro && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 25,
              background: "#000",
              pointerEvents: "none",
              opacity: Math.pow(clamp01(outroT / (tl.outroSec - 1 / fps)), 0.85),
            }}
            aria-hidden="true"
          />
        )}
      </div>
      {audioUrl && (
        <Sequence from={introFrames}>
          <Audio
            src={audioUrl}
            volume={(audioFrame) => {
              const tSec = audioFrame / fps;
              if (tl.outroSec <= 0) return 1;
              if (tSec <= tl.musicEndSec) return 1;
              // Without the closing card, sound and picture share one steady fade that lands on the last frame.
              const fade = settings.outro
                ? clamp01((tSec - tl.musicEndSec) / Math.min(1.3, tl.outroSec))
                : Math.pow(
                    clamp01((tSec - tl.musicEndSec) / (tl.outroSec - 1 / fps)),
                    0.85,
                  );
              return Math.pow(1 - fade, 2);
            }}
          />
        </Sequence>
      )}
    </AbsoluteFill>
  );
}

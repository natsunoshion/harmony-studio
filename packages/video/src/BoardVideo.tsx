import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, Audio, Img, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  analyze,
  barAtTime,
  functionColors,
  keyAt,
  meterAt,
  type Project,
} from "@harmony/core";
import { ChordSymbol, RomanNumeral, ScoreRow } from "@harmony/ui";
import type { VideoProps } from "./HarmonyVideo";
import { AudioSpectrum } from "./AudioSpectrum";
import { frameState } from "./timing";
import {
  bandHeight,
  boardRows,
  noteLines,
  placeNotes,
  rowCards,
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
// Vertical rhythm of the right column; must match board-video.css.
const V = { top: 40, bottom: 34, header: 34, headerGap: 18, scorePad: 20, scoreMax: 320, labelGap: 14, label: 22, pageGap: 10, rowGap: 14, card: 100, track: 26 };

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
      }
    : {
        "--bg": `hsl(${h} ${p(s * 0.7)} 11%)`,
        "--glow-a": `hsl(${accent} ${p(accentS * 1.1)} 46% / 0.16)`,
        "--glow-b": `hsl(${h} ${p(s)} 40% / 0.14)`,
        "--wave-1": `hsl(${h} ${p(s * 0.9)} 16% / 0.7)`,
        "--wave-2": `hsl(${h} ${p(s)} 20% / 0.55)`,
        "--wave-3": `hsl(${accent} ${p(accentS * 0.9)} 34% / 0.26)`,
        "--wave-line": `hsl(${accent} ${p(accentS * 1.2)} 74% / 0.22)`,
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
  const cards = useMemo(() => rowCards(project, row), [project.chords, project.keyRegions, row]);
  const changes = project.keyRegions.filter(
    (k) => k.start > 0.05 && k.start >= row.start - 0.05 && k.start < row.end - 0.05,
  );
  const progress = state === "past" ? LANE : state === "future" ? 0 : Math.max(0, Math.min(LANE, toX(time)));
  return (
    <div className={`board-row is-${state}`}>
      <div className="board-notes" style={{ height: band }}>
        <span className="board-bar">{barAtTime(project, row.start + 0.001)}</span>
        {placed.map((n) => {
          const status = time >= n.end ? "past" : time >= n.start ? "active" : "future";
          return (
            <React.Fragment key={n.id}>
              <div
                className={`board-note is-${status}`}
                style={{ left: n.x, width: n.width, borderLeftColor: n.color, WebkitLineClamp: maxLines }}
              >
                {n.text}
              </div>
              <i className={`board-leader is-${status}`} style={{ left: n.ax, color: n.color }} />
              {n.x - n.ax > 2 && (
                <i
                  className={`board-leader-h is-${status}`}
                  style={{ left: n.ax, width: n.x - n.ax, color: n.color }}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
      <div className="board-cards">
        {cards.map((c) => {
          const left = toX(c.start);
          const width = Math.max(4, toX(c.end) - left - 6);
          const active = !!activeChordId && c.ids.includes(activeChordId) && state === "active";
          const played = active ? Math.max(0, Math.min(width, toX(time) - left)) : 0;
          return (
            <div
              key={c.id + row.start}
              className={`board-card${active ? " is-active" : ""}${width < 96 ? " is-narrow" : ""}`}
              style={
                {
                  left,
                  width,
                  "--fn": c.color,
                  transform: active ? `translateY(${-3 * chordPop}px)` : undefined,
                } as React.CSSProperties
              }
            >
              {played > 0 && <span className="board-card-played" style={{ width: played }} />}
              <span className="board-card-stripe" />
              <div className="board-card-symbol">
                <ChordSymbol symbol={c.symbol} />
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

export function BoardVideo({ project, audioUrl, energy }: VideoProps) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const { chord, time, key, age } = frameState(project, frame, fps);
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
        .filter((a) => a.source === "manual" && !a.hidden && a.text.trim().length > 0)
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
            anchor: target ? Math.max(target.start, a.start - 0.05) : a.start,
            color: an ? functionColors[an.func] : "#f4efe6",
          };
        }),
    [project.annotations, project.chords, project.keyRegions],
  );

  const rowIdx = rowIndexAt(rows, time);
  const page = Math.floor(rowIdx / ROWS_PER_PAGE);
  const pageRows = rows.slice(page * ROWS_PER_PAGE, page * ROWS_PER_PAGE + ROWS_PER_PAGE);
  const pageAge = time - (pageRows[0]?.start ?? 0);
  const pageEase = 1 - Math.pow(1 - (page === 0 ? 1 : Math.min(1, pageAge / 0.35)), 3);

  const layout = useMemo(() => {
    const ratio = scoreUnionRatio(settings);
    const scoreH = ratio ? Math.min(V.scoreMax, (LANE - V.scorePad) * ratio) + V.scorePad : 0;
    const available =
      1080 - V.top - V.bottom - V.header - V.headerGap - scoreH - V.labelGap - V.label - V.pageGap -
      (pageRows.length - 1) * V.rowGap - pageRows.length * (V.card + V.track);
    const placed = pageRows.map((row) => {
      const span = Math.max(0.001, row.end - row.start);
      const rowNotes = notes.filter((n) => n.anchor >= row.start - 0.001 && n.anchor < row.end - 0.001);
      return placeNotes(rowNotes, LANE, (t) => ((t - row.start) / span) * LANE, NOTE_FONT);
    });
    let maxLines = 4;
    let bands = placed.map((p) => bandHeight(p, NOTE_FONT, maxLines));
    while (maxLines > 1 && bands.reduce((a, b) => a + b, 0) > available) {
      maxLines--;
      bands = placed.map((p) => bandHeight(p, NOTE_FONT, maxLines));
    }
    return { placed, bands, maxLines };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rows, notes, settings.scoreCues, settings.scoreSheets]);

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
        <BoardBackdrop time={time} />
        <aside className="board-album">
          <div className="board-source">{settings.sourceLabel}</div>
          <div className="board-cover">
            {settings.coverImage ? <Img src={settings.coverImage} /> : <div className="board-cover-empty" />}
          </div>
          <div className="board-title-row">
            <h1>{project.meta.title}</h1>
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
          <p className="board-artist">{project.meta.artist}</p>
          <AudioSpectrum energy={energy} time={time} />
          <div className="board-clock">
            <div className="board-clock-track">
              <i style={{ width: `${Math.min(100, (time / project.meta.durationSec) * 100)}%` }} />
            </div>
            <div className="board-clock-times">
              <span>{clock(time)}</span>
              <span>-{clock(Math.max(0, project.meta.durationSec - time))}</span>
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
                SCORE {cues.indexOf(cue) + 1} / {cues.length}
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
                style={cueAge < 0.1 ? { opacity: 0.72 + 2.8 * cueAge } : undefined}
              />
            </div>
          )}
          <div className="board-label">PROGRESSION</div>
          <div
            className="board-page"
            style={{ opacity: 0.4 + 0.6 * pageEase, transform: `translateY(${(1 - pageEase) * 14}px)` }}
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
      {audioUrl && <Audio src={audioUrl} />}
    </AbsoluteFill>
  );
}

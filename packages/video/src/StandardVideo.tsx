import { ScoreRow } from "@harmony/ui";
import React, { useEffect, useMemo, useState } from "react";
import { progressionBlocks, progressionPosition } from "./progression";
import { AudioSpectrum } from "./AudioSpectrum";
import {
  AbsoluteFill,
  Audio,
  Img,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  meterAt,
  analyze,
  keyAt,
  functionColors,
  energyAt,
} from "@harmony/core";
import { ChordSymbol, RomanNumeral } from "@harmony/ui";
import type { VideoProps } from "./HarmonyVideo";
import { frameState, voiceNotes } from "./timing";
import { PhotoKeys } from "./PhotoKeys";
import "./standard-video.css";

const blurredCoverCache = new Map<string, string>();
function usePreblurredCover(coverImage?: string): string | null {
  const [blurred, setBlurred] = useState<string | null>(() =>
    coverImage ? (blurredCoverCache.get(coverImage) ?? null) : null,
  );
  useEffect(() => {
    if (!coverImage) {
      setBlurred(null);
      return;
    }
    const hit = blurredCoverCache.get(coverImage);
    if (hit) {
      setBlurred(hit);
      return;
    }
    let alive = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!alive) return;
      const w = 640,
        h = 360;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.2;
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      // Halve down to 1/32 and double back up: identical in WebKit (no ctx.filter) and Chromium.
      const resample = (src: HTMLCanvasElement, f: number) => {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(src.width * f));
        c.height = Math.max(1, Math.round(src.height * f));
        const g = c.getContext("2d")!;
        g.imageSmoothingQuality = "high";
        g.drawImage(src, 0, 0, c.width, c.height);
        return c;
      };
      let c = canvas;
      for (let i = 0; i < 5; i++) c = resample(c, 0.5);
      for (let i = 0; i < 5; i++) c = resample(c, 2);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(c, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h);
      const d = px.data;
      for (let i = 0; i < d.length; i += 4) {
        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        for (let k = 0; k < 3; k++) d[i + k] = l + (d[i + k] - l) * 1.7;
      }
      ctx.putImageData(px, 0, 0);
      const url = canvas.toDataURL("image/jpeg", 0.9);
      blurredCoverCache.set(coverImage, url);
      setBlurred(url);
    };
    img.src = coverImage;
    return () => {
      alive = false;
    };
  }, [coverImage]);
  return blurred;
}

const StandardBackdrop = React.memo(function StandardBackdrop({
  coverImage,
}: {
  coverImage?: string;
}) {
  const preblurred = usePreblurredCover(coverImage);
  return (
    <div
      className="standard-backdrop"
      style={{ transform: "translateZ(0)", willChange: "transform" }}
    >
      {preblurred ? (
        <img
          src={preblurred}
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      ) : (
        <div className="standard-backdrop-blur">
          <div className="standard-backdrop-enlarged">
            {coverImage ? (
              <Img src={coverImage} />
            ) : (
              <div className="standard-cover-colors" />
            )}
          </div>
        </div>
      )}
      <div className="standard-shade" />
    </div>
  );
});

type FeedNote = {
  id: string;
  text: string;
  symbol: string;
  label?: string;
  roman: string;
  color: string;
};

const FEED_FOCUS_Y = 78;
const FEED_GAP = 14;
const FEED_KICKER = 40;
const FEED_LINE = 46;

// Must mirror .standard-feed-text: 32px CJK serif across ~1264px, clamped to two lines.
function feedRowHeight(n: FeedNote) {
  if (!n.text) return n.id === "live" ? 84 : FEED_KICKER;
  let units = 0;
  for (const ch of n.text) units += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.56;
  return FEED_KICKER + FEED_LINE * Math.min(2, Math.max(1, Math.ceil(units / 37)));
}

function CommentaryFeed({
  notes,
  pos,
  upcoming,
  showRoman,
}: {
  notes: FeedNote[];
  pos: number;
  upcoming: boolean;
  showRoman: boolean;
}) {
  const scales = notes.map((_, i) => 1 - 0.18 * Math.min(1, Math.abs(i - pos)));
  const tops: number[] = [];
  let y = 0;
  notes.forEach((n, i) => {
    tops.push(y);
    y += feedRowHeight(n) * scales[i] + FEED_GAP;
  });
  const k = Math.floor(pos);
  const anchorY = tops[k] + (pos - k) * ((tops[k + 1] ?? tops[k]) - tops[k]);
  const rows = [];
  for (let i = Math.max(0, k - 2); i <= Math.min(notes.length - 1, k + 3); i++) {
    const n = notes[i];
    const offset = i - pos;
    const dist = Math.min(1, Math.abs(offset));
    const focusOpacity = upcoming ? 0.62 : 1;
    const restOpacity = offset < 0 ? 0.36 : 0.5;
    rows.push(
      <div
        key={n.id}
        className={`standard-feed-row${n.id === "live" ? " is-live" : ""}`}
        style={{
          transform: `translateY(${FEED_FOCUS_Y + tops[i] - anchorY}px) scale(${scales[i]})`,
          opacity: focusOpacity + (restOpacity - focusOpacity) * dist,
        }}
      >
        <div className="standard-feed-kicker" style={{ color: n.color }}>
          {n.label && <span className="standard-feed-label">{n.label}</span>}
          {n.symbol && <ChordSymbol symbol={n.symbol} />}
          {showRoman && n.roman && <RomanNumeral value={n.roman} />}
        </div>
        {n.text && <div className="standard-feed-text">{n.text}</div>}
      </div>,
    );
  }
  return <div className="standard-commentary-feed">{rows}</div>;
}

const clock = (sec: number) =>
  `${Math.floor(sec / 60).toString().padStart(2, "0")}:${Math.floor(sec % 60).toString().padStart(2, "0")}`;

function PageTicks({ index, count }: { index: number; count: number }) {
  const tick = Math.max(3, Math.min(12, 260 / count - 4));
  return (
    <span className="standard-page-pill standard-glass">
      <span className="standard-page-ticks">
        {Array.from({ length: count }, (_, i) => (
          <i
            key={i}
            style={{ width: tick }}
            className={i === index ? "is-on" : i < index ? "is-past" : undefined}
          />
        ))}
      </span>
      {index + 1}
      <em>/</em>
      {count}
    </span>
  );
}

export function StandardVideo({ project, audioUrl, energy }: VideoProps) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const state = frameState(project, frame, fps);
  const { chord, analysis, time, key, previous, age } = state;
  const settings = project.videoSettings;
  const color = functionColors[analysis.func];
  const cues = [...settings.scoreCues].sort((a, b) => a.start - b.start);
  const cue = [...cues].reverse().find((c) => c.start <= time + 0.025);
  const sheet = settings.scoreSheets.find((s) => s.id === cue?.sheetId);
  const manualNotes = useMemo(
    () =>
      project.annotations
        .filter((a) => a.source === "manual" && !a.hidden && a.text.trim().length > 0)
        .sort((a, b) => a.start - b.start),
    [project.annotations],
  );
  const feedNotes: FeedNote[] = useMemo(
    () =>
      manualNotes.map((n) => {
        if (n.kind === "overview")
          return { id: n.id, text: n.text, symbol: "", roman: "", label: "提示", color: "#c9a7f5" };
        const target =
          (n.targetChordId
            ? project.chords.find((c) => c.id === n.targetChordId)
            : undefined) ??
          project.chords.find((c) => c.start <= n.start + 0.05 && n.start < c.end) ??
          project.chords.find((c) => c.start < n.end && c.end > n.start);
        const a = target ? analyze(target, keyAt(project, target.start)) : null;
        return {
          id: n.id,
          text: n.text,
          symbol: target?.symbol ?? "",
          roman: a?.roman ?? "",
          color: a ? functionColors[a.func] : "#f4efe6",
        };
      }),
    [manualNotes, project.chords, project.keyRegions],
  );
  const feed = feedNotes.length
    ? feedNotes
    : [
        {
          id: "live",
          text: "",
          symbol: chord?.symbol ?? "N",
          roman: analysis.roman,
          color,
        },
      ];
  let focusIdx = -1;
  for (let i = 0; i < manualNotes.length; i++) {
    if (manualNotes[i].start <= time) focusIdx = i;
    else break;
  }
  const upcoming = feedNotes.length > 0 && focusIdx < 0;
  if (focusIdx < 0) focusIdx = 0;
  const sinceFocus = upcoming || !feedNotes.length ? Infinity : time - manualNotes[focusIdx].start;
  const scrollT = Math.min(1, sinceFocus / 0.45);
  const feedPos =
    focusIdx > 0 && scrollT < 1 ? focusIdx - 1 + (1 - Math.pow(1 - scrollT, 3)) : focusIdx;
  const anchor = 255;
  const blocks = useMemo(
    () => progressionBlocks(project),
    [project.chords, project.keyRegions],
  );
  const scrollPosition = progressionPosition(blocks, time);

  // Subtle spring lift when entering a chord
  const chordPop = chord
    ? spring({
        frame: Math.max(0, Math.round(age * fps)),
        fps,
        config: { damping: 18, stiffness: 260, mass: 0.6 },
      })
    : 1;

  // Subtle smooth fade-in on new score rows (starts at 0.72 so paused/seeked frames stay crisp & bright!)
  const cueAge = cue ? Math.max(0, time - cue.start) : 1;
  const scoreOpacity = 0.72 + 0.28 * Math.min(1, cueAge / 0.1);

  // Modulation banner during first 2.4s after a key change
  const sortedKeys = useMemo(
    () => [...project.keyRegions].sort((a, b) => a.start - b.start),
    [project.keyRegions],
  );
  const keyIdx = sortedKeys.findIndex((k) => k.id === key.id);
  const prevKey = keyIdx > 0 ? sortedKeys[keyIdx - 1] : null;
  const keyAge = time - key.start;
  const showModulation = !!prevKey && keyAge >= 0 && keyAge <= 2.4;
  const modOpacity = showModulation
    ? Math.min(1, keyAge / 0.22) * Math.min(1, (2.4 - keyAge) / 0.35)
    : 0;
  return (
    <AbsoluteFill>
      <div
        className="standard-video"
        style={{ transform: `scale(${width / 1920})` }}
      >
        <StandardBackdrop coverImage={settings.coverImage} />
        <header className="standard-header">
          <span className="standard-source">{settings.sourceLabel}</span>
          <span className="standard-header-right">
            {showModulation && prevKey && (
              <span
                className="standard-mod-pill"
                style={{ opacity: modOpacity }}
              >
                转调 · {prevKey.tonic}
                {prevKey.mode === "minor" ? "m" : ""} → {key.tonic}
                {key.mode === "minor" ? "m" : ""}
              </span>
            )}
            <span className="standard-key-pill standard-glass">
              {key.tonic} {key.mode === "major" ? "大调" : "小调"}
              <i>·</i>
              {meterAt(project, time + 0.5 / fps).numerator}/
              {meterAt(project, time + 0.5 / fps).denominator}
            </span>
          </span>
        </header>
        <aside className="standard-album">
          <div className="standard-cover">
            {settings.coverImage ? (
              <Img src={settings.coverImage} />
            ) : (
              <div
                className="standard-vinyl"
                style={{ transform: `rotate(${time * 9}deg)` }}
              >
                <div className="standard-vinyl-label">
                  <span>{project.meta.title.slice(0, 1)}</span>
                  <i />
                </div>
              </div>
            )}
          </div>
          <h1>{project.meta.title}</h1>
          <p>{project.meta.artist}</p>
          <AudioSpectrum energy={energy} time={time} />
          <div className="standard-clock">
            <div className="standard-clock-track">
              <i
                style={{
                  width: `${Math.min(100, (time / project.meta.durationSec) * 100)}%`,
                }}
              />
            </div>
            <div className="standard-clock-times">
              <span>{clock(time)}</span>
              <span>-{clock(Math.max(0, project.meta.durationSec - time))}</span>
            </div>
          </div>
          {settings.compactPiano && (
            <div className="standard-piano-case">
              <div className="standard-piano-inner">
                <PhotoKeys
                  notes={voiceNotes(chord)}
                  old={voiceNotes(previous)}
                  age={(age * 60) / fps}
                  color={color}
                  oldColor={color}
                />
              </div>
            </div>
          )}
        </aside>
        <main className="standard-analysis">
          <section className="standard-score">
            <div className="standard-section-label">
              <span className="standard-section-title">乐谱</span>
              <span className="standard-section-rule" />
              {cue && <PageTicks index={cues.indexOf(cue)} count={cues.length} />}
            </div>
            <div className="standard-score-frame standard-glass">
              {sheet && cue && (
                <ScoreRow
                  settings={settings}
                  cue={cue}
                  compactVertical
                  lightInk={settings.scoreInk === "light"}
                  data-score-cue={cue.id}
                  style={scoreOpacity < 1 ? { opacity: scoreOpacity } : undefined}
                />
              )}
            </div>
          </section>
          <section className="standard-progression">
            <div className="standard-section-label">
              <span className="standard-section-title">和声进行</span>
              <span className="standard-section-rule" />
            </div>
            <div className="standard-chord-scroll">
              {blocks.map((block) => {
                const c = block.chord;
                const left = anchor + block.x - scrollPosition,
                  blockWidth = block.width;
                if (left + blockWidth < 0 || left > 1264) return null;
                const a = analyze(c, keyAt(project, c.start)),
                  cellColor = functionColors[a.func],
                  active = !!chord && block.ids.includes(chord.id),
                  past = c.end < time;
                const isNarrow = blockWidth < 132;
                const played = active
                  ? Math.max(0, Math.min(blockWidth, anchor - left))
                  : 0;
                return (
                  <div
                    key={c.id}
                    className={`standard-chord-cell${active ? " is-active" : ""}${isNarrow ? " is-narrow" : ""}${past ? " is-past" : ""}`}
                    style={
                      {
                        left,
                        width: Math.max(4, blockWidth),
                        "--fn": cellColor,
                        transform: active
                          ? `translateY(${-3 * chordPop}px)`
                          : undefined,
                      } as React.CSSProperties
                    }
                  >
                    {played > 0 && (
                      <span
                        className="standard-chord-played"
                        style={{ width: played }}
                      />
                    )}
                    <div className="standard-chord-label">
                      <ChordSymbol symbol={c.symbol} />
                    </div>
                    {settings.roman && (
                      <div className="standard-roman-cell">
                        <RomanNumeral value={a.roman} />
                      </div>
                    )}
                    <span className="standard-chord-fn" />
                  </div>
                );
              })}
              <div
                className="standard-playhead"
                style={
                  {
                    left: anchor,
                    "--playhead-glow": color,
                  } as React.CSSProperties
                }
              />
            </div>
          </section>
          <section
            className="standard-explanation"
            data-active-chord={chord?.symbol ?? "N"}
          >
            <CommentaryFeed
              notes={feed}
              pos={feedPos}
              upcoming={upcoming}
              showRoman={settings.roman}
            />
          </section>
        </main>
        {settings.watermark && settings.creator && (
          <div className="standard-credit">{settings.creator}</div>
        )}
      </div>
      {audioUrl && <Audio src={audioUrl} />}
    </AbsoluteFill>
  );
}

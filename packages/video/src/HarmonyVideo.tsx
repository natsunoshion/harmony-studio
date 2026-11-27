import React from "react";
import { StandardVideo } from "./StandardVideo";
import { BoardVideo } from "./BoardVideo";
import { AbsoluteFill, Audio, useCurrentFrame, useVideoConfig } from "remotion";
import { ChordSymbol, RomanNumeral } from "@harmony/ui";
import {
  analyze,
  keyAt,
  functionColors,
  functionNames,
  energyAt,
  type Project,
  type Energy,
} from "@harmony/core";
import {
  Background,
  VideoPiano,
  FifthsCircle,
  VideoTimeline,
  BeatDots,
} from "./components";
import { frameState, chordFrame } from "./timing";
import {
  clamp,
  phase,
  frames,
  mixColor,
  mix,
  easeInCubic,
  easeInOutQuart,
} from "./motion";
import "./fonts";
import "./video.css";
export type VideoProps = {
  project: Project;
  audioUrl?: string;
  energy?: Energy | null;
  focus?: "all" | "chord" | "piano" | "circle" | "timeline" | "background";
};
const textures = [
  new URL("../textures/grain-0.png", import.meta.url).href,
  new URL("../textures/grain-1.png", import.meta.url).href,
  new URL("../textures/grain-2.png", import.meta.url).href,
  new URL("../textures/grain-3.png", import.meta.url).href,
  new URL("../textures/grain-4.png", import.meta.url).href,
  new URL("../textures/grain-5.png", import.meta.url).href,
  new URL("../textures/grain-6.png", import.meta.url).href,
  new URL("../textures/grain-7.png", import.meta.url).href,
];
export function HarmonyVideo(props: VideoProps) {
  const s = props.project.videoSettings;
  return s.layout === "standard" ? (
    s.standardStyle === "board" ? <BoardVideo {...props} /> : <StandardVideo {...props} />
  ) : (
    <MidnightVideo {...props} />
  );
}
function MidnightVideo({
  project,
  audioUrl,
  energy = null,
  focus = "all",
}: VideoProps) {
  const frame = useCurrentFrame(),
    { fps, width } = useVideoConfig();
  const state = frameState(project, frame, fps),
    { time, chord, previous, age, analysis, key, same } = state;
  const settings = project.videoSettings,
    full = settings.previewQuality === "full";
  const color = functionColors[analysis.func],
    oldColor = previous
      ? functionColors[analyze(previous, keyAt(project, previous.start)).func]
      : color;
  const blended = mixColor(oldColor, color, phase(age, frames(60, fps)));
  const nextColor = state.next
    ? functionColors[analyze(state.next, keyAt(project, state.next.start)).func]
    : color;
  const section = project.sections.find((s) => s.start <= time && s.end > time),
    sectionStart = section?.start ?? 0,
    sectionEnd = section?.end ?? project.meta.durationSec;
  const sectionScale =
    1 +
    0.025 *
      clamp((time - sectionStart) / Math.max(0.1, sectionEnd - sectionStart));
  const sinceSection = (time - sectionStart) * fps;
  const sectionIdx = section ? project.sections.indexOf(section) : 0;
  const camera =
    sectionIdx > 0 && sinceSection < frames(40, fps)
      ? mix(1.025, 1, phase(sinceSection, frames(40, fps), easeInOutQuart))
      : sectionScale;
  const envelope = energyAt(energy, time);
  const breathe = 1 + 0.012 * envelope.low;
  const progress = chord
    ? clamp((time - chord.start) / (chord.end - chord.start))
    : 0;
  const inProgress = same ? 1 : phase(age, frames(18, fps));
  const outgoing =
    previous && !same ? 1 - phase(age, frames(10, fps), easeInCubic) : 0;
  const heroStyle = (enter: boolean): React.CSSProperties =>
    ({
      "--symbol-size": `${Math.min(240, 1050 / ((enter ? chord?.symbol.length : previous?.symbol.length) ?? 1))}px`,
      opacity: enter ? inProgress : outgoing,
      transform: `translateY(${enter ? (1 - inProgress) * 45 : -phase(age, frames(10, fps), easeInCubic) * 30}%)`,
      filter:
        full && age < frames(18, fps)
          ? `blur(${enter ? (1 - inProgress) * 10 : (1 - outgoing) * 8}px)`
          : undefined,
    }) as React.CSSProperties;
  const show = (part: string) => focus === "all" || focus === part;
  const primaryName =
    settings.language === "en"
      ? functionNames[analysis.func]
      : {
          T: "主功能",
          S: "下属功能",
          D: "属功能",
          secondary: "副属和弦",
          borrowed: "借用和弦",
          chromatic: "变化和弦",
          none: "无和弦",
        }[analysis.func] +
        (settings.language === "both"
          ? " · " + functionNames[analysis.func]
          : "");
  const showModulation =
    key.start > 0 && time >= key.start && time < key.start + 2.5;
  return (
    <AbsoluteFill>
      <div
        className="harmony-video"
        style={{
          width: 1920,
          height: 1080,
          transform: `scale(${width / 1920})`,
          transformOrigin: "top left",
        }}
      >
        <Background
          frame={frame}
          fps={fps}
          color={blended}
          nextColor={nextColor}
          full={full}
        />
        <div className="video-camera" style={{ transform: `scale(${camera})` }}>
          <header className="video-header">
            <span>
              {project.meta.title}
              {project.meta.artist ? " · " + project.meta.artist : ""}
            </span>
            <span>
              {section?.label ?? "Harmony Study"} <i>·</i>{" "}
              {key.tonic.replaceAll("b", "♭").replaceAll("#", "♯")}{" "}
              {key.mode === "major" ? "大调" : "小调"}
            </span>
          </header>
          {show("chord") && (
            <div
              className="hero-group"
              style={{ transform: `scale(${breathe})` }}
            >
              <div className="hero-symbol-window">
                <div
                  className="hero-symbol"
                  data-active-chord={chord?.symbol ?? "N"}
                  style={heroStyle(true)}
                >
                  <ChordSymbol symbol={chord?.symbol ?? "N"} size="xl" />
                </div>
                {outgoing > 0 && (
                  <div
                    className="hero-symbol outgoing"
                    style={heroStyle(false)}
                  >
                    <ChordSymbol symbol={previous!.symbol} size="xl" />
                  </div>
                )}
              </div>
              {settings.roman && (
                <div
                  className="hero-roman"
                  style={{
                    color: blended,
                    opacity: same
                      ? 1
                      : phase(age - frames(4, fps), frames(18, fps)),
                    transform: `translateY(${same ? 0 : (1 - phase(age - frames(4, fps), frames(18, fps))) * 20}%)`,
                  }}
                >
                  <RomanNumeral value={analysis.roman} />
                </div>
              )}
              <div className="duration-track">
                <i
                  style={{
                    width: `${progress * 100}%`,
                    background: color + "b3",
                  }}
                />
              </div>
              <div
                className="hero-function"
                style={{ opacity: phase(age, frames(12, fps)) }}
              >
                {primaryName}
              </div>
            </div>
          )}
          {settings.beats && show("chord") && (
            <div className="header-beats">
              <BeatDots project={project} time={time} fps={fps} />
            </div>
          )}
          {show("circle") && settings.circle && (
            <FifthsCircle
              project={project}
              frame={frame}
              fps={fps}
              chord={chord}
              previous={previous}
              age={age}
              color={blended}
            />
          )}
          {show("piano") && settings.piano && (
            <VideoPiano
              style={settings.pianoStyle}
              chord={chord}
              previous={previous}
              age={same ? 9999 : age}
              fps={fps}
              color={blended}
              oldColor={oldColor}
              voiceLines={settings.voiceLeading && !same}
            />
          )}
          {show("timeline") && (
            <VideoTimeline project={project} time={time} color={color} />
          )}
          {showModulation && (
            <div
              className="modulation-marker"
              style={{
                opacity: phase((time - key.start) * fps, frames(18, fps)),
              }}
            >
              转调 → {key.tonic} {key.mode === "major" ? "大调" : "小调"}
            </div>
          )}
          {settings.watermark && settings.creator && (
            <div className={`video-watermark ${settings.watermarkPosition}`}>
              {settings.creator}
            </div>
          )}
        </div>
        {settings.progress && (
          <div className="song-progress">
            {(project.sections.length
              ? project.sections
              : [{ id: "whole", start: 0, end: project.meta.durationSec }]
            ).map((s) => (
              <div
                key={s.id}
                style={{
                  position: "absolute",
                  left: `${(s.start / project.meta.durationSec) * 100}%`,
                  width: `calc(${((s.end - s.start) / project.meta.durationSec) * 100}% - 4px)`,
                  height: 2,
                  background: "#ffffff15",
                }}
              >
                <i
                  style={{
                    display: "block",
                    height: 2,
                    width: `${clamp((time - s.start) / (s.end - s.start)) * 100}%`,
                    background: color,
                  }}
                />
              </div>
            ))}{" "}
          </div>
        )}
        {full && (
          <div
            className="video-grain"
            style={{
              backgroundImage: `url(${textures[Math.floor(frame / Math.max(1, Math.round(frames(2, fps)))) % 8]})`,
            }}
          />
        )}
      </div>
      {audioUrl && focus === "all" && <Audio src={audioUrl} />}
    </AbsoluteFill>
  );
}

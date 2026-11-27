import { meterAt, barAtTime } from "@harmony/core";
import React from "react";
import { PhotoKeys, photoKeyX } from "./PhotoKeys";
import { Note } from "tonal";
import { ChordSymbol, RomanNumeral } from "@harmony/ui";
import {
  analyze,
  keyAt,
  functionColors,
  type Project,
  type ChordEvent,
} from "@harmony/core";
import { noise2D } from "@remotion/noise";
import { clamp, phase, frames, soft, mix } from "./motion";
import {
  voiceNotes,
  voiceLeading,
  circleIndex,
  fifths,
  nearestAngle,
  circleRotation,
  chordFrame,
} from "./timing";
const noteLabel = (note: string) =>
  note.replaceAll("b", "♭").replaceAll("#", "♯");
export function Background({
  frame,
  fps,
  color,
  nextColor,
  full,
}: {
  frame: number;
  fps: number;
  color: string;
  nextColor: string;
  full: boolean;
}) {
  const seconds = frame / fps;
  return (
    <>
      <div className="video-base" />
      {full && (
        <>
          <div
            className="video-light"
            style={{
              background: color,
              left: -150 + noise2D("first", seconds / 20, 0) * 130,
              top: -180 + noise2D("first", 0, seconds / 20) * 100,
            }}
          />
          <div
            className="video-light"
            style={{
              background: nextColor,
              left: 1050 + noise2D("second", seconds / 20, 0) * 130,
              top: 280 + noise2D("second", 0, seconds / 20) * 100,
            }}
          />
        </>
      )}
      <div className="video-vignette" />
    </>
  );
}
const whites = [0, 2, 4, 5, 7, 9, 11];
function keyX(midi: number) {
  const i = midi - 48,
    pc = ((i % 12) + 12) % 12;
  return (
    ((Math.floor(i / 12) * 7 +
      (whites.includes(pc)
        ? whites.indexOf(pc) + 0.5
        : whites.filter((n) => n < pc).length)) *
      1100) /
    14
  );
}
export function VideoPiano({
  style = "classic",
  chord,
  previous,
  age,
  fps,
  color,
  oldColor,
  voiceLines,
}: {
  style?: "classic" | "photo";
  chord: ChordEvent | null;
  previous: ChordEvent | null;
  age: number;
  fps: number;
  color: string;
  oldColor: string;
  voiceLines: boolean;
}) {
  const notes = voiceNotes(chord),
    old = voiceNotes(previous),
    pairs = voiceLeading(old, notes);
  const bass = notes[0];
  const shared = notes.filter((n) => old.includes(n));
  const switchAge = age / frames(1, fps);
  const position = style === "photo" ? photoKeyX : keyX;
  const paths = voiceLines ? pairs.filter(([a, b]) => a !== b) : [];
  return (
    <div className="video-piano">
      <svg
        className="voice-paths"
        viewBox="0 0 1100 100"
        preserveAspectRatio="none"
        aria-label="Voice leading"
      >
        {switchAge >= 0 &&
          switchAge < 34 &&
          paths.map(([a, b]) => (
            <path
              key={`${a}:${b}`}
              d={`M ${position(a)} 92 Q ${(position(a) + position(b)) / 2} ${Math.max(0, 64 - Math.abs(position(a) - position(b)) * 0.15)} ${position(b)} 92`}
              fill="none"
              stroke={color}
              strokeWidth={1.5}
              opacity={0.6 * (1 - clamp((switchAge - 14) / 20))}
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={1 - phase(switchAge, 14)}
            />
          ))}
      </svg>
      {style === "photo" ? (
        <PhotoKeys
          notes={notes}
          old={old}
          age={switchAge}
          color={color}
          oldColor={oldColor}
        />
      ) : (
        Array.from({ length: 24 }, (_, i) => {
          const pc = i % 12,
            white = whites.includes(pc),
            midi = 48 + i;
          const current = notes.includes(midi),
            was = old.includes(midi);
          const strength = shared.includes(midi)
            ? 1
            : current
              ? clamp((switchAge - 6) / 6)
              : was
                ? 1 - clamp(switchAge / 8)
                : 0;
          const x =
            ((Math.floor(i / 12) * 7 +
              (white
                ? whites.indexOf(pc)
                : whites.filter((n) => n < pc).length - 0.32)) *
              1100) /
            14;
          return (
            <div
              key={midi}
              className={`video-piano-key ${white ? "white" : "black"}`}
              style={{
                left: x,
                width: ((white ? 1 : 0.64) * 1100) / 14 - 2,
                transform: `translateY(${strength * 2}px)`,
                zIndex: white ? 1 : 2,
              }}
            >
              <div
                className="key-color"
                style={{
                  background: current ? color : oldColor,
                  opacity: strength * (white ? 0.85 : 1),
                  filter: midi === bass ? "brightness(.85)" : undefined,
                  boxShadow: strength > 0.1 ? `0 0 24px ${color}80` : undefined,
                }}
              />
              {current && white && (
                <span>
                  {midi === bass
                    ? "R"
                    : noteLabel(Note.fromMidi(midi).replace(/\d/g, ""))}
                </span>
              )}
              {midi === bass && <small className="bass-label">Bass</small>}
            </div>
          );
        })
      )}
    </div>
  );
}
export function FifthsCircle({
  project,
  frame,
  fps,
  chord,
  previous,
  age,
  color,
}: {
  project: Project;
  frame: number;
  fps: number;
  chord: ChordEvent | null;
  previous: ChordEvent | null;
  age: number;
  color: string;
}) {
  const time = (frame - project.videoSettings.visualOffsetFrames) / fps;
  const key = keyAt(project, time),
    ki = project.keyRegions.indexOf(key),
    rotations = circleRotation(project);
  const rotation =
    ki > 0
      ? mix(
          rotations[ki - 1],
          rotations[ki],
          phase(
            frame -
              chordFrame(
                key.start,
                fps,
                project.videoSettings.visualOffsetFrames,
              ),
            frames(90, fps),
          ),
        )
      : rotations[0];
  const root = chord?.symbol.match(/^[A-G][b#]?/)?.[0],
    oldRoot = previous?.symbol.match(/^[A-G][b#]?/)?.[0];
  const target = root ? circleIndex(root) * 30 : 0;
  const old = oldRoot ? circleIndex(oldRoot) * 30 : target;
  const angle = mix(old, nearestAngle(old, target), soft(age, fps)) + rotation;
  const point = (a: number, r = 112) => [
    150 + Math.sin((a * Math.PI) / 180) * r,
    150 - Math.cos((a * Math.PI) / 180) * r,
  ];
  const [cx, cy] = point(angle),
    a = chord ? analyze(chord, key) : null;
  const solve =
    a?.func === "secondary" && root
      ? Note.transpose(root, a.roman.startsWith("vii") ? "2m" : "4P")
      : null;
  const solved = solve ? point(circleIndex(solve) * 30 + rotation) : null;
  return (
    <svg className="fifths-circle" viewBox="0 0 300 300">
      <defs>
        <marker
          id="secondary-arrow"
          markerWidth="7"
          markerHeight="7"
          refX="6"
          refY="3.5"
          orient="auto"
        >
          <path d="M0,0 L7,3.5 L0,7" fill={color} />
        </marker>
      </defs>
      <circle cx="150" cy="150" r="112" fill="none" stroke="#ffffff15" />
      <circle cx="150" cy="150" r="73" fill="none" stroke="#ffffff0c" />
      {[-1, 0, 1].map((d) => {
        const theta = rotation + circleIndex(key.tonic) * 30 + d * 30;
        const l = point(theta - 15),
          r = point(theta + 15);
        return (
          <path
            key={d}
            d={`M150 150 L${l[0]} ${l[1]} A112 112 0 0 1 ${r[0]} ${r[1]} Z`}
            fill="#4FC1B014"
          />
        );
      })}
      {fifths.map((note, i) => {
        const [x, y] = point(i * 30 + rotation, 137),
          [mx, my] = point(i * 30 + rotation, 84);
        return (
          <g key={note}>
            <text
              x={x}
              y={y + 7}
              textAnchor="middle"
              fill="#EDEEF2"
              fontSize="24"
            >
              {noteLabel(note)}
            </text>
            <text
              x={mx}
              y={my + 5}
              textAnchor="middle"
              fill="#EDEEF280"
              fontSize="16"
            >
              {noteLabel(Note.transpose(note, "6M"))}m
            </text>
          </g>
        );
      })}
      {root && (
        <>
          <circle cx={cx} cy={cy} r="14" fill={color} opacity=".2" />
          <circle cx={cx} cy={cy} r="7" fill={color} />
          {Array.from({ length: 8 }, (_, j) => {
            const trail =
              mix(
                old,
                nearestAngle(old, target),
                soft(Math.max(0, age - frames(j + 1, fps)), fps),
              ) + rotation;
            const [x, y] = point(trail);
            return (
              <circle
                key={j}
                cx={x}
                cy={y}
                r="2"
                fill={color}
                opacity={(8 - j) / 40}
              />
            );
          })}
        </>
      )}
      {solved && (
        <path
          d={`M${cx} ${cy} Q150 150 ${solved[0]} ${solved[1]}`}
          stroke={color}
          fill="none"
          strokeWidth="1.5"
          markerEnd="url(#secondary-arrow)"
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={1 - phase(age, frames(12, fps))}
        />
      )}
      <text
        x="150"
        y="147"
        textAnchor="middle"
        fill="#EDEEF280"
        fontSize="12"
        letterSpacing="2"
      >
        KEY
      </text>
      <text x="150" y="174" textAnchor="middle" fill="#EDEEF2" fontSize="26">
        {noteLabel(key.tonic)}
        {key.mode === "minor" ? "m" : ""}
      </text>
    </svg>
  );
}
export function VideoTimeline({
  project,
  time,
  color,
}: {
  project: Project;
  time: number;
  color: string;
}) {
  const width = 1728,
    anchor = width * 0.32,
    pps = 98;
  const x = (t: number) => anchor + (t - time) * pps;
  return (
    <div className="video-timeline">
      <div className="timeline-mask">
        {project.grid.downbeats.map((t, i) => {
          const xx = x(t);
          return xx < 0 || xx > width ? null : (
            <div className="video-bar" key={t} style={{ left: xx }}>
              {i % 4 === 0 ? i + 1 : ""}
            </div>
          );
        })}
        {project.sections.map((s) => (
          <div
            key={s.id}
            className="video-section"
            style={{ left: x(s.start) }}
          >
            {s.label}
          </div>
        ))}
        {project.chords.map((chord) => {
          const xx = x(chord.start),
            w = (chord.end - chord.start) * pps - 4;
          if (xx + w < 0 || xx > width) return null;
          const analysis = analyze(chord, keyAt(project, chord.start)),
            current = chord.start <= time && time < chord.end,
            c = functionColors[analysis.func];
          return (
            <div
              key={chord.id}
              className="video-chord-block"
              style={{
                left: xx,
                width: Math.max(1, w),
                opacity: chord.end <= time ? 0.3 : current ? 1 : 0.65,
                background: current ? c + "2e" : "transparent",
                borderColor: current ? c + "99" : "#ffffff14",
                borderTopColor: current ? c : "#ffffff14",
              }}
            >
              <ChordSymbol symbol={chord.symbol} />
              {project.videoSettings.roman && (
                <RomanNumeral value={analysis.roman} />
              )}
            </div>
          );
        })}
      </div>
      <div className="video-timeline-head" style={{ left: anchor }}>
        <i />
        <i />
      </div>
    </div>
  );
}
export function BeatDots({
  project,
  time,
  fps,
}: {
  project: Project;
  time: number;
  fps: number;
}) {
  const i = project.grid.beats.findIndex((b) => b > time) - 1;
  const idx =
    i < 0
      ? time >= project.grid.beats.at(-1)!
        ? project.grid.beats.length - 1
        : 0
      : i;
  const meter = meterAt(project, time + 0.5 / fps);
  const barStart =
    project.grid.downbeats[barAtTime(project, time + 0.5 / fps) - 1];
  const within = Math.max(0, idx - project.grid.beats.indexOf(barStart));
  const last = project.grid.beats[idx] ?? 0,
    age = (time - last) * fps;
  const pulse =
    age < frames(12, fps)
      ? Math.sin(clamp(age / frames(12, fps)) * Math.PI)
      : 0;
  return (
    <div className="beat-dots">
      {Array.from({ length: meter.numerator }, (_, j) => (
        <i
          key={j}
          style={{
            opacity: j === within % meter.numerator ? 1 : 0.22,
            transform: `scale(${j === within % meter.numerator ? 1 + pulse * (j === 0 ? 0.32 : 0.25) : 1})`,
          }}
        />
      ))}
    </div>
  );
}

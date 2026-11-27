import React from "react";
import { Note } from "tonal";
export function ChordSymbol({
  symbol,
  size = "md",
  triangle = false,
}: {
  symbol: string;
  size?: "md" | "lg" | "xl";
  triangle?: boolean;
}) {
  const m =
    /^([A-G])([b#]{0,2})(m(?!aj)|dim|aug|sus[24]?)?(.*?)(?:\/([A-G][b#]{0,2}))?$/.exec(
      symbol,
    );
  if (!m)
    return (
      <span className={`chord-symbol ${size}`}>
        {symbol === "N" ? "—" : symbol}
      </span>
    );
  const display = (s: string) => s.replaceAll("b", "♭").replaceAll("#", "♯");
  return (
    <span className={`chord-symbol ${size}`} aria-label={symbol}>
      <span>{m[1]}</span>
      {m[2] && (
        <span
          className="accidental"
          style={m[2].length > 1 ? { letterSpacing: "-0.12em" } : undefined}
        >
          {display(m[2])}
        </span>
      )}
      <span className="quality">{m[3]}</span>
      <sup>{display(triangle ? m[4].replace("maj", "△") : m[4])}</sup>
      {m[5] && (
        <span className="bass">
          <span>/</span>
          <span>{m[5][0]}</span>
          {m[5].length > 1 && (
            <span
              className="accidental"
              style={m[5].length > 2 ? { letterSpacing: "-0.12em" } : undefined}
            >
              {display(m[5].slice(1))}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
export function RomanNumeral({ value }: { value: string }) {
  return (
    <span className="roman">
      {value.split("/").map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 && "/"}
          <span className={i ? "roman-target" : ""}>
            {part
              .split(/(maj(?:7|9|11|13)|[0-9]+)/g)
              .map((s, j) =>
                /^(maj(?:7|9|11|13)|[0-9]+)$/.test(s) ? (
                  <sup key={j}>{s}</sup>
                ) : (
                  <React.Fragment key={j}>{s}</React.Fragment>
                ),
              )}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}
export function PianoKeys({
  notes,
  color,
  bass,
  onPlay,
}: {
  notes: string[];
  color: string;
  bass?: string;
  onPlay?: (note: string) => void;
}) {
  // Build a single standard root/bass-position voicing within the 24-key (C3..B4) range
  const rawChromas = notes
    .map((n) => Note.chroma(n))
    .filter((c): c is number => typeof c === "number");
  const bassChroma = bass ? Note.chroma(bass) : rawChromas[0];
  const ordered: number[] = [];
  if (typeof bassChroma === "number") {
    ordered.push(bassChroma);
    for (const c of rawChromas) {
      if (!ordered.includes(c)) ordered.push(c);
    }
  } else {
    for (const c of rawChromas) {
      if (!ordered.includes(c)) ordered.push(c);
    }
  }
  const activeIndices = new Set<number>();
  let cursor = -1;
  for (const pc of ordered) {
    let idx = pc;
    while (idx <= cursor) idx += 12;
    if (idx < 24) {
      activeIndices.add(idx);
      cursor = idx;
    }
  }
  const bassIdx = ordered.length ? ordered[0] : -1;
  const whites = [0, 2, 4, 5, 7, 9, 11];
  return (
    <div className="piano" role="group" aria-label="Chord piano">
      {Array.from({ length: 24 }, (_, i) => {
        const pc = i % 12,
          white = whites.includes(pc);
        const x =
          Math.floor(i / 12) * 7 +
          (white
            ? whites.indexOf(pc)
            : whites.filter((v) => v < pc).length - 0.32);
        const selected = activeIndices.has(i);
        return (
          <button
            key={i}
            title={Note.fromMidi(48 + i)}
            aria-label={`Play ${Note.fromMidi(48 + i)}`}
            className={`piano-key ${white ? "white" : "black"}`}
            style={{
              left: `${(x / 14) * 100}%`,
              width: `${((white ? 1 : 0.64) / 14) * 100}%`,
              background: selected ? color : undefined,
              filter:
                selected && i === bassIdx ? "brightness(.82)" : undefined,
            }}
            onClick={() => onPlay?.(Note.fromMidi(48 + i))}
          >
            {selected && white && (
              <small>{Note.fromMidi(48 + i).replace(/\d/g, "")}</small>
            )}
          </button>
        );
      })}
    </div>
  );
}
export * from "./ScoreRow";

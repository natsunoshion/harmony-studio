import React, { useId } from "react";
import { Img } from "remotion";
import anchors from "../assets/visiano/anchors.json";
import shapes from "../assets/visiano/key-shapes.json";
import transform from "../assets/visiano/photo-transform.json";
import { phase, mixColor } from "./motion";
// Three complete octaves, cropped from the same calibrated photograph.
const firstMidi = 41,
  lastMidi = 76;
const cropLeft = shapes.find((k) => k.midi === firstMidi)!.l;
const cropRight = shapes.find((k) => k.midi === lastMidi)!.r;
const photoScale = 1.25;
const cropWidth = (cropRight - cropLeft) * photoScale;
const cropX = (1100 - cropWidth) / 2;
export const photoKeyX = (midi: number) =>
  cropX +
  ((anchors.find((a) => a.midi + 12 === midi)?.center ?? 0.5) * 1100 -
    cropLeft) *
    photoScale;
const source = new URL("../assets/visiano/keyboard-source.png", import.meta.url)
  .href;
// Restore the photo-material treatment. The numerical shader experiment remains
// in PhotoKeysShader.tsx, separate from this deliberately texture-preserving look.
export function PhotoKeys({
  notes,
  old,
  age,
  color,
  oldColor,
}: {
  notes: number[];
  old: number[];
  age: number;
  color: string;
  oldColor: string;
}) {
  const id = "material" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const keys = shapes
    .filter((k) => k.midi >= firstMidi && k.midi <= lastMidi)
    .map((k) => {
      const current = notes.includes(k.midi),
        was = old.includes(k.midi);
      return {
        ...k,
        isBlack: [1, 3, 6, 8, 10].includes(k.midi % 12),
        strength:
          current && was
            ? 1
            : current
              ? phase(age, 9)
              : was
                ? 1 - phase(age, 19)
                : 0,
        tint: current ? mixColor(oldColor, color, phase(age, 18)) : oldColor,
      };
    })
    .filter((k) => k.strength > 0.001);
  return (
    <div
      data-piano-style="photo"
      data-key-count="36"
      data-key-lighting="material"
      data-keylight-ready="true"
      style={{ position: "absolute", inset: 0 }}
    >
      <div
        style={{
          position: "absolute",
          left: cropX,
          top: 150 - 150 * photoScale,
          width: cropWidth,
          height: 150 * photoScale,
          overflow: "hidden",
          borderRadius: 3,
          boxShadow: "0 14px 30px #0008,0 1px 0 #ffffff18",
        }}
      >
        <div
          style={{
            position: "absolute",
            width: 1100,
            height: 150,
            left: -cropLeft * photoScale,
            top: 0,
            transform: `scale(${photoScale})`,
            transformOrigin: "0 0",
          }}
        >
          <Img
            src={source}
            style={{
              position: "absolute",
              maxWidth: "none",
              width: 1481,
              height: 1080,
              left: 0,
              top: 0,
              transformOrigin: "0 0",
              transform: `matrix3d(${transform.join(",")})`,
            }}
          />
          <svg
            viewBox="0 0 1100 150"
            preserveAspectRatio="none"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
            }}
          >
            <defs>
              <filter
                id={id + "glow"}
                x="-100%"
                y="-50%"
                width="300%"
                height="200%"
              >
                <feGaussianBlur stdDeviation="3.5" />
              </filter>
              <linearGradient id={id + "depth"} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#03050a" stopOpacity=".62" />
                <stop offset=".22" stopColor="#03050a" stopOpacity=".12" />
                <stop offset=".8" stopColor="#03050a" stopOpacity="0" />
                <stop offset="1" stopColor="#03050a" stopOpacity=".26" />
              </linearGradient>
              {keys.map((k) => (
                <React.Fragment key={k.midi}>
                  <clipPath id={id + "clip" + k.midi}>
                    <path d={k.path} />
                  </clipPath>
                  <linearGradient
                    id={id + "color" + k.midi}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop stopColor={k.tint} stopOpacity=".22" />
                    <stop offset=".55" stopColor={k.tint} stopOpacity=".48" />
                    <stop offset=".95" stopColor={k.tint} stopOpacity=".9" />
                    <stop offset="1" stopColor={k.tint} stopOpacity=".55" />
                  </linearGradient>
                </React.Fragment>
              ))}
            </defs>
            {keys.map((k) => (
              <g key={k.midi} data-midi={k.midi} opacity={k.strength}>
                <g clipPath={`url(#${id}clip${k.midi})`}>
                  <path
                    d={k.path}
                    fill={`url(#${id}color${k.midi})`}
                    style={{ mixBlendMode: k.isBlack ? "screen" : "multiply" }}
                    opacity={k.isBlack ? 0.7 : 0.95}
                  />
                  <path d={k.path} fill={`url(#${id}depth)`} opacity=".65" />
                  <path
                    d={k.path}
                    fill="none"
                    stroke="#05080e"
                    strokeWidth={k.isBlack ? 3.8 : 3}
                    transform="translate(0 1.2)"
                    opacity=".62"
                  />
                  <path
                    d={k.path}
                    fill="none"
                    stroke={mixColor(k.tint, "#eff5f8", 0.42)}
                    strokeWidth="1.1"
                    transform="translate(0 -.6)"
                    opacity=".7"
                  />
                  <path
                    d={`M${k.l + 2} ${k.bottom - 3}H${k.r - 2}`}
                    stroke={k.tint}
                    strokeWidth={k.isBlack ? 2.4 : 1.5}
                    opacity=".9"
                  />
                </g>
                <path
                  d={`M${k.l + 2} ${k.bottom - 4}H${k.r - 2}`}
                  stroke={k.tint}
                  strokeWidth="6"
                  filter={`url(#${id}glow)`}
                  opacity=".4"
                  style={{ mixBlendMode: "screen" }}
                />
              </g>
            ))}
          </svg>
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              background:
                "linear-gradient(180deg,#05060a33,transparent 12%,transparent 95%,#05060a26)",
            }}
          />
        </div>
      </div>
      {notes.length > 0 && (
        <span
          style={{
            position: "absolute",
            top: 156,
            left: photoKeyX(notes[0]),
            transform: "translateX(-50%)",
            fontSize: 14,
            color: "#EDEEF280",
          }}
        >
          Bass
        </span>
      )}
    </div>
  );
}

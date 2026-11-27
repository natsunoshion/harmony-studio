import React, { useId } from "react";
import { spectrumAt, type Energy } from "@harmony/core";
export function AudioSpectrum({
  energy,
  time,
}: {
  energy?: Energy | null;
  time: number;
}) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const levels = spectrumAt(energy, time);
  const path = levels
    .map((v, i) => `${i ? "L" : "M"} ${12 + i * 9.7} ${138 - v * 116}`)
    .join(" ");
  return (
    <svg
      className="standard-spectrum"
      viewBox="0 0 480 184"
      aria-label="48频段音频频谱"
    >
      <defs>
        <linearGradient id={id + "color"} x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#97e6e4" />
          <stop offset=".52" stopColor="#c7c5ff" />
          <stop offset="1" stopColor="#f4a9d0" />
        </linearGradient>
        <linearGradient id={id + "fill"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#bcd1f8" stopOpacity=".4" />
          <stop offset="1" stopColor="#bcd1f8" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[42, 90, 138].map((y) => (
        <line
          key={y}
          x1="10"
          y1={y}
          x2="472"
          y2={y}
          stroke="#ffffff"
          strokeOpacity=".07"
        />
      ))}
      <path d={path + " L 468 140 L 12 140 Z"} fill={`url(#${id}fill)`} />
      <path
        d={path}
        fill="none"
        stroke={`url(#${id}color)`}
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity=".16"
      />
      <path
        d={path}
        fill="none"
        stroke={`url(#${id}color)`}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity=".48"
      />
      {levels.map((v, i) => (
        <g key={i} fill={`url(#${id}color)`}>
          <rect
            x={10 + i * 9.7}
            y={138 - v * 116}
            width="4.5"
            height={Math.max(2, v * 116)}
            rx="2.2"
            opacity=".8"
          />
          <rect
            x={10 + i * 9.7}
            y="146"
            width="4.5"
            height={v * 35}
            rx="2.2"
            opacity=".16"
          />
          <rect
            x={9 + i * 9.7}
            y={132 - v * 116}
            width="6.5"
            height="2"
            rx="1"
            opacity={v > 0.04 ? 0.9 : 0}
          />
        </g>
      ))}
    </svg>
  );
}

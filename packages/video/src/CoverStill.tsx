import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, Img, continueRender, delayRender, useVideoConfig } from "remotion";
import type { Project } from "@harmony/core";
import { motifText } from "./cover-data";
import { NEUTRAL_SWATCHES, extractSwatches, hslStr, presetSwatches, type Swatch } from "./cover-palette";
import { BOLD, HEAVY, MEDIUM, fitText, loadCoverFonts, type Fitted } from "./cover-text";
import "./fonts";
import "./cover.css";

export type CoverProps = { project: Project };

export const COVER_W = 1920;
export function coverSize(size: Project["videoSettings"]["cover"]["size"]) {
  return size === "4K" ? { width: 3840, height: 2160 } : size === "bilibili" ? { width: 1146, height: 717 } : { width: 1920, height: 1080 };
}
/** Bottom share of the frame covered by Bilibili's play-count / duration overlay. */
export const COVER_SAFE_BOTTOM = 0.2;

function useCoverReady(project: Project) {
  const cover = project.videoSettings.cover;
  const image = project.videoSettings.coverImage;
  const preset = presetSwatches(cover.palette);
  const [swatches, setSwatches] = useState<Swatch[] | null>(preset ?? (image ? null : NEUTRAL_SWATCHES));
  const [fontEpoch, setFontEpoch] = useState(0);
  const [handle] = useState(() => delayRender("cover fonts and palette"));
  useEffect(() => {
    let alive = true;
    const jobs: Promise<unknown>[] = [loadCoverFonts().then(() => alive && setFontEpoch((n) => n + 1))];
    if (preset) setSwatches(preset);
    else if (image) jobs.push(extractSwatches(image).then((s) => alive && setSwatches(s)));
    else setSwatches(NEUTRAL_SWATCHES);
    Promise.all(jobs).finally(() => continueRender(handle));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, cover.palette]);
  return { swatches: swatches ?? NEUTRAL_SWATCHES, fontEpoch };
}

type Ink = { ink: string; soft: string; accent: string; accentInk: string; halo: string };
function inks(sw: Swatch[], light: boolean): Ink {
  const [a] = sw;
  const s = Math.max(0.55, Math.min(0.8, a.s));
  return light
    ? {
        ink: hslStr({ h: a.h, s: 0.32, l: 0.13 }),
        soft: hslStr({ h: a.h, s: 0.16, l: 0.34 }),
        accent: hslStr({ h: a.h, s, l: 0.46 }),
        accentInk: "#fff",
        halo: "rgba(255,255,255,0.92)",
      }
    : {
        ink: "#fff",
        soft: hslStr({ h: a.h, s: 0.25, l: 0.8 }),
        accent: hslStr({ h: a.h, s, l: 0.66 }),
        accentInk: hslStr({ h: a.h, s: 0.5, l: 0.12 }),
        halo: "rgba(0,0,0,0.5)",
      };
}

/** Soft colour field plus a few rolling translucent waves (no blur, so it stays crisp). */
function MeshBackground({ sw, light, H, side }: { sw: Swatch[]; light: boolean; H: number; side: "left" | "right" }) {
  const [a, b, c] = sw;
  const tint = (p: Swatch, l: number, s = 0.7) => hslStr({ h: p.h, s: Math.min(s, Math.max(0.35, p.s)), l });
  const base = light ? tint(a, 0.95, 0.5) : tint(a, 0.1, 0.4);
  const far = side === "left" ? "82%" : "18%";
  const near = side === "left" ? "14%" : "86%";
  const blobs = light
    ? [`radial-gradient(60% 70% at ${far} 18%, ${tint(a, 0.82)} 0%, transparent 70%)`,
       `radial-gradient(55% 60% at ${near} 92%, ${tint(b, 0.85)} 0%, transparent 72%)`,
       `radial-gradient(45% 55% at 52% 55%, ${tint(c, 0.9)} 0%, transparent 70%)`]
    : [`radial-gradient(60% 70% at ${far} 18%, ${tint(a, 0.32)} 0%, transparent 70%)`,
       `radial-gradient(55% 60% at ${near} 92%, ${tint(b, 0.26)} 0%, transparent 72%)`,
       `radial-gradient(45% 55% at 52% 55%, ${tint(c, 0.2)} 0%, transparent 70%)`];
  const wave = (y: number, amp: number, phase: number, len: number) => {
    let d = `M0 ${H}`;
    for (let x = 0; x <= COVER_W; x += 40) {
      const v = y + amp * Math.sin((x / len) * Math.PI * 2 + phase) + amp * 0.45 * Math.sin((x / (len * 0.47)) * Math.PI * 2 + phase * 1.7);
      d += ` L${x} ${v.toFixed(1)}`;
    }
    return d + ` L${COVER_W} ${H} Z`;
  };
  const white = light ? "rgba(255,255,255," : "rgba(255,255,255,";
  return (
    <AbsoluteFill style={{ background: [...blobs, base].join(",") }}>
      <svg className="cover-waves" width={COVER_W} height={H} viewBox={`0 0 ${COVER_W} ${H}`}>
        <path d={wave(H * 0.46, 46, 0.6, 1500)} fill={light ? tint(b, 0.9, 0.6) : tint(b, 0.18, 0.5)} opacity={0.55} />
        <path d={wave(H * 0.58, 40, 2.1, 1300)} fill={`${white}${light ? 0.55 : 0.05})`} />
        <path d={wave(H * 0.7, 34, 4.0, 1700)} fill={light ? tint(c, 0.93, 0.55) : tint(c, 0.14, 0.4)} opacity={0.7} />
        <path d={wave(H * 0.8, 28, 5.2, 1100)} fill={`${white}${light ? 0.7 : 0.06})`} />
      </svg>
    </AbsoluteFill>
  );
}

function Lines({ fit, className, style }: { fit: Fitted; className: string; style?: React.CSSProperties }) {
  return (
    <div className={className} style={{ fontSize: fit.px, ...style }}>
      {fit.lines.map((l, i) => (
        <span key={i}>{l}</span>
      ))}
    </div>
  );
}

type Texts = { title: string; artist: string; subtitle: string; tag: string; headline: string; motif: string };

function TextStack({
  t, ink, box, big, align = "left", headlineFirst,
}: {
  t: Texts; ink: Ink; box: { x: number; y: number; w: number; h: number }; big: number; align?: "left" | "right";
  headlineFirst: boolean;
}) {
  const title = fitText(t.title, { font: HEAVY, weight: 900, boxWidth: box.w, max: big, min: 64, tracking: 0.01, allowTwo: true });
  const headline = t.headline
    ? fitText(t.headline, { font: HEAVY, weight: 900, boxWidth: box.w, max: headlineFirst ? 150 : 80, min: 48, tracking: 0.02, allowTwo: headlineFirst })
    : null;
  const artistPx = Math.round(Math.max(36, Math.min(56, title.px * 0.36)));
  const head = headline && (
    <Lines
      fit={headline}
      className="cover-headline"
      style={{ color: ink.accent, ["--halo" as string]: ink.halo }}
    />
  );
  return (
    <div className={`cover-stack is-${align}`} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
      {headlineFirst && head}
      <div className="cover-tag" style={{ background: ink.accent, color: ink.accentInk }}>
        {t.tag}
      </div>
      {t.artist && (
        <div className="cover-artist" style={{ color: ink.soft, fontSize: artistPx, fontFamily: BOLD }}>
          {t.artist}
        </div>
      )}
      <Lines fit={title} className="cover-title" style={{ color: ink.ink, ["--halo" as string]: ink.halo }} />
      {t.subtitle && (
        <div className="cover-subtitle" style={{ color: ink.soft, fontSize: Math.round(artistPx * 0.7) }}>
          {t.subtitle}
        </div>
      )}
      {!headlineFirst && head}
    </div>
  );
}

function CoverArt({ src, x, y, size, tilt = 0 }: { src?: string; x: number; y: number; size: number; tilt?: number }) {
  return (
    <div className="cover-art" style={{ left: x, top: y, width: size, height: size, transform: `rotate(${tilt}deg)` }}>
      {src ? <Img src={src} /> : <div className="cover-art-empty" />}
    </div>
  );
}

function Motif({ text, ink, H }: { text: string; ink: Ink; H: number }) {
  if (!text) return null;
  return (
    <div className="cover-motif" style={{ top: H * 0.86, color: ink.ink }}>
      <svg width={COVER_W} height={H * 0.14} className="cover-staff">
        {[0, 1, 2, 3, 4].map((i) => (
          <line key={i} x1={0} x2={COVER_W} y1={18 + i * 16} y2={18 + i * 16} stroke="currentColor" strokeWidth={1.5} />
        ))}
      </svg>
      <span style={{ fontFamily: BOLD }}>{text}</span>
    </div>
  );
}

export function CoverStill({ project }: CoverProps) {
  const { width, height } = useVideoConfig();
  const settings = project.videoSettings;
  const cover = settings.cover;
  const { swatches, fontEpoch } = useCoverReady(project);
  const light = cover.tone === "light";
  const ink = inks(swatches, light);
  const scale = width / COVER_W;
  const H = Math.round(height / scale);
  const side = cover.textSide;
  const safe = H * (1 - COVER_SAFE_BOTTOM);
  const texts: Texts = useMemo(
    () => ({
      title: project.meta.title,
      artist: project.meta.artist ?? "",
      subtitle: (cover.subtitle ?? settings.sourceLabel).trim(),
      tag: cover.tag.trim() || "和声分析",
      headline: cover.headline.trim(),
      motif: motifText(project),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, fontEpoch],
  );

  let content: React.ReactNode;
  if (cover.template === "cutout") {
    const subjectH = H * 1.02 * cover.subjectScale;
    const cx = (side === "left" ? 0.72 : 0.28) * COVER_W + cover.subjectX * COVER_W;
    const textBox = { x: side === "left" ? 120 : COVER_W * 0.46, y: H * 0.07, w: COVER_W * 0.54 - 120, h: safe - H * 0.07 };
    const veil = light ? "rgba(255,255,255," : "rgba(8,10,16,";
    content = (
      <>
        {settings.coverImage ? (
          <AbsoluteFill className="cover-bleed">
            <Img src={settings.coverImage} />
          </AbsoluteFill>
        ) : (
          <MeshBackground sw={swatches} light={light} H={H} side={side} />
        )}
        <AbsoluteFill
          style={{
            background: `linear-gradient(${side === "left" ? 90 : 270}deg, ${veil}${light ? 0.9 : 0.86}) 0%, ${veil}${light ? 0.72 : 0.66}) 44%, ${veil}${light ? 0.28 : 0.3}) 100%)`,
          }}
        />
        <AbsoluteFill
          style={{ background: `radial-gradient(70% 80% at ${side === "left" ? "80%" : "20%"} 30%, ${hslStr(swatches[0], light ? 0.35 : 0.28)} 0%, transparent 70%)`, mixBlendMode: light ? "multiply" : "screen" }}
        />
        <Motif text={texts.motif} ink={ink} H={H} />
        {cover.subject ? (
          <Img
            className={`cover-subject is-${cover.tone}`}
            src={cover.subject}
            style={{ height: subjectH, maxWidth: COVER_W * 0.62 * cover.subjectScale, left: cx, bottom: -H * 0.03 - cover.subjectY * H }}
          />
        ) : (
          <CoverArt src={settings.coverImage} x={cx - H * 0.31} y={H * 0.15 + cover.subjectY * H} size={H * 0.62} tilt={side === "left" ? 3 : -3} />
        )}
        <TextStack t={texts} ink={ink} box={textBox} big={cover.headline ? 118 : 170} headlineFirst align={side === "left" ? "left" : "right"} />
      </>
    );
  } else {
    const blur = cover.template === "blur";
    const size = Math.round(H * (blur ? 0.64 : 0.62));
    const margin = 150;
    const cy = H * 0.46;
    const artX = side === "left" ? COVER_W - margin - size : margin;
    const textBox = {
      x: side === "left" ? margin : margin + size + 100,
      y: cy - size / 2,
      w: COVER_W - 2 * margin - size - 100,
      h: Math.min(size, safe - (cy - size / 2)),
    };
    content = (
      <>
        {blur ? (
          <>
            <AbsoluteFill className="cover-blur">{settings.coverImage && <Img src={settings.coverImage} />}</AbsoluteFill>
            <AbsoluteFill style={{ background: light ? "rgba(255,255,255,0.42)" : "rgba(6,8,12,0.5)" }} />
          </>
        ) : (
          <MeshBackground sw={swatches} light={light} H={H} side={side} />
        )}
        <CoverArt src={settings.coverImage} x={artX} y={cy - size / 2} size={size} />
        <TextStack t={texts} ink={ink} box={textBox} big={170} headlineFirst={false} />
      </>
    );
  }

  return (
    <AbsoluteFill className={`cover-root is-${cover.tone}`}>
      <div className="cover-canvas" style={{ width: COVER_W, height: H, transform: `scale(${scale})`, fontFamily: MEDIUM }}>
        {content}
      </div>
    </AbsoluteFill>
  );
}


import React, { useEffect, useId, useMemo, useState } from "react";
import { scoreViewport, type Project } from "@harmony/core";

// Cache decoded Blob URLs for score sheets (vector-native for SVG, pixel-knockout for raster)
const blobUrlCache = new Map<string, string>();

function buildLightInkSvgBlobUrl(src: string): string | null {
  if (!src.startsWith("data:image/svg+xml")) return null;
  const comma = src.indexOf(",");
  if (comma < 0) return null;
  const header = src.slice(0, comma);
  const payload = src.slice(comma + 1);
  let svgText: string;
  if (header.includes(";base64")) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    svgText = new TextDecoder("utf-8").decode(bytes);
  } else {
    svgText = decodeURIComponent(payload);
  }

  // 1) Knock out opaque white paper fills/strokes (such as rehearsal mark [A] boxes) in pure vector
  const whiteVal =
    "(?:rgb\\(\\s*100%\\s*,\\s*100%\\s*,\\s*100%\\s*\\)|rgb\\(\\s*255\\s*,\\s*255\\s*,\\s*255\\s*\\)|#(?:fff|ffffff)|white)";
  const blackVal =
    "(?:rgb\\(\\s*0%\\s*,\\s*0%\\s*,\\s*0%\\s*\\)|rgb\\(\\s*0\\s*,\\s*0\\s*,\\s*0\\s*\\)|#(?:000|000000)|black)";

  let out = svgText
    .replace(new RegExp(`(fill\\s*=\\s*["'])${whiteVal}(["'])`, "gi"), "$1none$2")
    .replace(
      new RegExp(`(stroke\\s*=\\s*["'])${whiteVal}(["'])`, "gi"),
      "$1none$2",
    )
    .replace(
      new RegExp(`(fill\\s*:\\s*)${whiteVal}(\\s*[;"])`, "gi"),
      "$1none$2",
    )
    .replace(
      new RegExp(`(stroke\\s*:\\s*)${whiteVal}(\\s*[;"])`, "gi"),
      "$1none$2",
    )
    // 2) Turn black vector ink into crisp luminous warm white — zero rasterization, infinite resolution
    .replace(
      new RegExp(`((?:fill|stroke)\\s*=\\s*["'])${blackVal}(["'])`, "gi"),
      "$1#f8f5ef$2",
    )
    .replace(
      new RegExp(`((?:fill|stroke)\\s*:\\s*)${blackVal}(\\s*[;"])`, "gi"),
      "$1#f8f5ef$2",
    );

  // If SVG has default-black paths with no explicit fill/stroke, set root fill to white
  if (!/<svg[^>]*\bfill=/i.test(out)) {
    out = out.replace(/<svg\b/i, '<svg fill="#f8f5ef"');
  }

  return URL.createObjectURL(new Blob([out], { type: "image/svg+xml" }));
}

async function buildLightInkBlobUrl(src: string): Promise<string> {
  // Vector SVG path: keep 100% lossless vector sharpness!
  const svgUrl = buildLightInkSvgBlobUrl(src);
  if (svgUrl) return svgUrl;

  // Raster fallback (PNG/JPEG/WebP): knock out white paper fills to alpha=0, keep crisp full-res white ink
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) continue;
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    if (lum > 0.92) {
      d[i + 3] = 0;
      continue;
    }
    const ink = Math.pow(Math.max(0, Math.min(1, (0.94 - lum) / 0.88)), 0.72);
    d[i] = 252;
    d[i + 1] = 250;
    d[i + 2] = 245;
    d[i + 3] = Math.round(a * ink);
  }
  ctx.putImageData(imgData, 0, 0);
  const outBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  return outBlob ? URL.createObjectURL(outBlob) : src;
}

async function rasterizeSvgHiRes(svgBlobUrl: string): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = svgBlobUrl;
  });
  const natW = image.naturalWidth || 595;
  const natH = image.naturalHeight || 842;
  // 2480px wide (~300 DPI, 2x supersampled over the 1220px 1080p score box) — zero visible loss, 20x faster per frame!
  const targetW = 2480;
  const targetH = Math.round((natH / natW) * targetW);
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, targetW, targetH);
  const outBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  return outBlob ? URL.createObjectURL(outBlob) : svgBlobUrl;
}

function useCachedImageUrl(src: string, lightInk: boolean): string {
  const isHeadlessExport =
    typeof navigator !== "undefined" && !!navigator.webdriver;
  const key = (isHeadlessExport ? "hi:" : "") + (lightInk ? "light:" : "raw:") + src;
  const [url, setUrl] = useState(() => {
    if (!src) return "";
    const hit = blobUrlCache.get(key);
    if (hit) return hit;
    if (lightInk && src.startsWith("data:image/svg+xml")) {
      try {
        const svgUrl = buildLightInkSvgBlobUrl(src);
        if (svgUrl) {
          if (!isHeadlessExport) blobUrlCache.set(key, svgUrl);
          return svgUrl;
        }
      } catch {
        // fallback below
      }
    }
    return src;
  });
  useEffect(() => {
    if (!src) return;
    const existing = blobUrlCache.get(key);
    if (existing) {
      setUrl(existing);
      return;
    }
    let alive = true;
    const job =
      isHeadlessExport && src.startsWith("data:image/svg+xml")
        ? Promise.resolve(
            lightInk ? (buildLightInkSvgBlobUrl(src) ?? src) : src,
          ).then((svgUrl) => rasterizeSvgHiRes(svgUrl))
        : lightInk
          ? buildLightInkBlobUrl(src)
          : src.startsWith("data:")
            ? fetch(src)
                .then((r) => r.blob())
                .then((b) => URL.createObjectURL(b))
            : Promise.resolve(src);
    job
      .then((objUrl) => {
        blobUrlCache.set(key, objUrl);
        if (alive) setUrl(objUrl);
      })
      .catch(() => {
        if (alive) setUrl(src);
      });
    return () => {
      alive = false;
    };
  }, [key, src, lightInk, isHeadlessExport]);
  return url;
}

export const ScoreRow = React.memo(function ScoreRow({
  settings,
  cue,
  compactVertical = false,
  lightInk = false,
  ...props
}: {
  settings: Project["videoSettings"];
  cue: Project["videoSettings"]["scoreCues"][number];
  compactVertical?: boolean;
  /** Converts dark ink to warm ivory-white & knocks out white/off-white paper fills (e.g. [A] box) to true transparency */
  lightInk?: boolean;
} & React.SVGProps<SVGSVGElement>) {
  const clipId = "score-" + useId().replace(/[^a-z0-9]/gi, "");
  const sheet = settings.scoreSheets.find((s) => s.id === cue.sheetId);
  const href = useCachedImageUrl(sheet?.image ?? "", lightInk);

  const box = useMemo(() => {
    if (!sheet) return null;
    if (!compactVertical) return scoreViewport(settings, cue);
    const rows = settings.scoreCues.flatMap((c) => {
      const sh = settings.scoreSheets.find((s) => s.id === c.sheetId);
      if (!sh) return [];
      return [
        {
          c,
          aspect: sh.aspect,
          x: c.anchorX ?? c.left,
          y: (c.anchorY ?? (c.top + c.bottom) / 2) / sh.aspect,
        },
      ];
    });
    const current = rows.find((r) => r.c.id === cue.id);
    if (!current) return scoreViewport(settings, cue);
    const left = Math.max(...rows.map((r) => r.x - r.c.left), 1);
    const right = Math.max(...rows.map((r) => r.c.right - r.x), 1);
    const maxAbove = Math.max(
      ...rows.map((r) => r.y - r.c.top / r.aspect),
      1,
    );
    const maxBelow = Math.max(
      ...rows.map((r) => r.c.bottom / r.aspect - r.y),
      1,
    );
    return {
      x: current.x - left,
      y: current.y - maxAbove,
      width: left + right,
      height: maxAbove + maxBelow,
    };
  }, [settings, cue, sheet, compactVertical]);

  if (!sheet || !box) return null;
  return (
    <svg
      {...props}
      viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <clipPath id={clipId}>
          <rect
            x={cue.left}
            y={cue.top / sheet.aspect}
            width={cue.right - cue.left}
            height={(cue.bottom - cue.top) / sheet.aspect}
          />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <image
          href={href}
          x="0"
          y="0"
          width="100"
          height={100 / sheet.aspect}
        />
      </g>
    </svg>
  );
});

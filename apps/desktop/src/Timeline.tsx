import { EditorScore } from "./EditorScore";
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as ContextMenu from "@radix-ui/react-context-menu";
import { Group, Panel, Separator } from "react-resizable-panels";
import { Maximize2, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button, Select } from "./components/ui";
import { cn } from "./lib/cn";
import {
  analyze,
  barBeatLabel,
  dragBeat,
  syncAutomaticScoreCues,
  type BeatDragMode,
  keyAt,
  functionColors,
  snapTime,
  rollBoundary,
  type Project,
  type Snap,
} from "@harmony/core";
import { useStore } from "./store";
import { transport } from "./audio";
import type { Peaks } from "./api";
import { useTheme, palettes } from "./theme";

type NoteKind = "custom" | "overview";
const NOTE_COLORS: Record<NoteKind, string> = { custom: "#4f86d6", overview: "#9a6fd8" };
const NOTE_KIND_LABEL: Record<NoteKind, string> = { custom: "和声解说", overview: "段落提示" };
// Preserve timeline scroll & zoom per project across Edit <-> Video mode switches!
const timelineViewCache = new Map<string, { start: number; pps: number }>();

/** Keep sections strictly non-overlapping when resizing or moving one section into neighbors. */
function resolveSections(
  sections: Project["sections"],
  updated: { id: string; start: number; end: number; label: string },
): Project["sections"] {
  const MIN_SEC = 0.1;
  const out: Project["sections"] = [];
  for (const s of sections) {
    if (s.id === updated.id) continue;
    if (s.end <= updated.start || s.start >= updated.end) {
      out.push({ ...s });
      continue;
    }
    if (s.start < updated.start && s.end > updated.end) {
      // Split or trim left side
      if (updated.start - s.start >= MIN_SEC)
        out.push({ ...s, end: updated.start });
    } else if (s.start < updated.start) {
      if (updated.start - s.start >= MIN_SEC)
        out.push({ ...s, end: updated.start });
    } else if (s.end > updated.end) {
      if (s.end - updated.end >= MIN_SEC)
        out.push({ ...s, start: updated.end });
    }
  }
  out.push(updated);
  return out.sort((a, b) => a.start - b.start);
}
export function Timeline({
  peaks,
  keyLabel,
  meterLabel,
  analysis,
  detecting,
  onAnalyzeBeats,
  onSeek,
  onInput,
  onContext,
}: {
  peaks: Peaks | null;
  keyLabel?: string;
  meterLabel?: string;
  analysis?: string;
  detecting?: boolean;
  onAnalyzeBeats?: () => void;
  onSeek: (t: number) => void;
  onInput: (s: string, t?: number) => void;
  onContext: (action: string, t: number) => void;
}) {
  const { project: p, selected, snap, select, edit } = useStore();
  const theme = useTheme((s) => s.theme);
  const palette = palettes[theme];
  const wrap = useRef<HTMLDivElement>(null),
    base = useRef<HTMLCanvasElement>(null),
    content = useRef<HTMLCanvasElement>(null),
    head = useRef<HTMLCanvasElement>(null),
    overview = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState(() => {
      const cached = p?.id ? timelineViewCache.get(p.id) : undefined;
      return {
        start: cached?.start ?? 0,
        pps: cached?.pps ?? 95,
        width: 900,
      };
    }),
    [center, setCenter] = useState(false);
  const snapGuideRef = useRef<{ t: number; label: string } | null>(null);
  useEffect(() => {
    if (p?.id) {
      timelineViewCache.set(p.id, { start: view.start, pps: view.pps });
    }
  }, [p?.id, view.start, view.pps]);
  const follow = useRef(true),
    wasPlaying = useRef(false),
    contextTime = useRef(0);
  const drag = useRef<{
    kind: string;
    t: number;
    id?: string;
    edge?: "start" | "end";
    snapshot?: Project["chords"];
    y: number;
    startX?: number;
    beatIndex?: number;
    grabOffset?: number;
    beatMode?: BeatDragMode;
    secStart?: number;
    secEnd?: number;
    secLabel?: string;
  } | null>(null);
  const [beatMode, setBeatMode] = useState<BeatDragMode | "loop">("stretch");
  const [gridPreview, setGridPreview] = useState<Project["grid"] | null>(null);
  const [preview, setPreview] = useState<Project["chords"] | null>(null);
  const [cuePreview, setCuePreview] = useState<{ id: string; start: number } | null>(null);
  const [sectionPreview, setSectionPreview] = useState<{
    id?: string;
    start: number;
    end: number;
    label: string;
  } | null>(null);
  const [editingSection, setEditingSection] = useState<{
    id: string;
    label: string;
    x: number;
  } | null>(null);
  const [notePreview, setNotePreview] = useState<{
    id?: string;
    start: number;
    end: number;
    text: string;
  } | null>(null);
  const [editingNote, setEditingNote] = useState<{
    id: string;
    text: string;
    x: number;
    kind: NoteKind;
  } | null>(null);
  const [keyPreview, setKeyPreview] = useState<{
    id: string;
    start: number;
  } | null>(null);
  const [editingKey, setEditingKey] = useState<{
    id?: string;
    start: number;
    text: string;
    x: number;
  } | null>(null);
  const parseKeyInput = (
    raw: string,
  ): { tonic: string; mode: "major" | "minor" } | null => {
    const clean = raw
      .trim()
      .replaceAll("♭", "b")
      .replaceAll("♯", "#")
      .replace(/\s+/g, " ");
    const m = /^([A-Ga-g])([b#]?)\s*(m|min|minor|maj|major|大调|小调)?$/i.exec(
      clean,
    );
    if (!m) return null;
    const tonic = m[1].toUpperCase() + m[2];
    const mode = /^(m|min|minor|小调)$/i.test(m[3] ?? "") ? "minor" : "major";
    return { tonic, mode };
  };
  const [picked, setPicked] = useState<{ kind: "section" | "note"; id: string } | null>(null);
  const [menu, setMenu] = useState<{
    lane: "section" | "note" | "chord" | "other";
    t: number;
    sectionId?: string;
    noteId?: string;
  }>({ lane: "other", t: 0 });
  const selectionBox = useRef<[number, number] | null>(null);
  function seekAndReveal(time: number) {
    onSeek(time);
    follow.current = true;
    setView((v) =>
      time < v.start || time > v.start + (v.width - 72) / v.pps
        ? { ...v, start: Math.max(0, time - ((v.width - 72) / v.pps) * 0.15) }
        : v,
    );
  }
  const NOTE_BASE_Y = 244;
  const NOTE_ROW_H = 26;
  const { packedNotes, noteRowCount } = useMemo(() => {
    const manual = (p?.annotations ?? []).filter(
      (a) => a.source === "manual" && (a.kind === "custom" || a.kind === "overview") && a.text.trim(),
    );
    const items = notePreview
      ? notePreview.id
        ? manual.map((a) =>
            a.id === notePreview.id
              ? { ...a, start: notePreview.start, end: notePreview.end }
              : a,
          )
        : [...manual, { id: "__note_preview__", kind: "custom" as const, ...notePreview }]
      : manual;
    const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
    const rowEnds: number[] = [];
    const packed: Array<{
      id: string;
      start: number;
      end: number;
      text: string;
      kind: NoteKind;
      row: number;
    }> = [];
    for (const item of sorted) {
      let row = rowEnds.findIndex((endT) => endT <= item.start + 0.01);
      if (row < 0) {
        row = rowEnds.length;
        rowEnds.push(item.end);
      } else {
        rowEnds[row] = item.end;
      }
      packed.push({
        id: item.id,
        start: item.start,
        end: item.end,
        text: item.text,
        kind: item.kind === "overview" ? "overview" : "custom",
        row,
      });
    }
    return { packedNotes: packed, noteRowCount: Math.max(1, rowEnds.length) };
  }, [p?.annotations, notePreview]);
  const h = NOTE_BASE_Y + noteRowCount * NOTE_ROW_H;
  const x = (t: number) => 72 + (t - view.start) * view.pps;
  const time = (client: number) =>
    Math.max(
      0,
      Math.min(
        p?.meta.durationSec ?? 0,
        view.start +
          (client - (wrap.current?.getBoundingClientRect().left ?? 0) - 72) /
            view.pps,
      ),
    );
  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() =>
      setView((v) => ({ ...v, width: el.clientWidth })),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const setup = (canvas: HTMLCanvasElement, height: number) => {
    const dpr = devicePixelRatio;
    const targetW = Math.round(view.width * dpr);
    const targetH = Math.round(height * dpr);
    // Avoid reallocating Retina GPU canvas backing stores on every horizontal scroll frame!
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = view.width + "px";
      canvas.style.height = height + "px";
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, view.width, height);
    return ctx;
  };

  // Pre-compute harmonic analysis once per chords/keyRegions change (0 Tonal.js calls during scroll!)
  const analyzedMap = useMemo(() => {
    const map = new Map<
      string,
      {
        roman: string;
        func: ReturnType<typeof analyze>["func"];
        color: string;
        keyTonic: string;
        keyMode: "major" | "minor";
      }
    >();
    if (!p) return map;
    for (const ch of p.chords) {
      const k = keyAt(p, ch.start);
      const a = analyze(ch, k);
      map.set(ch.id, {
        roman: a.roman,
        func: a.func,
        color: functionColors[a.func],
        keyTonic: k.tonic,
        keyMode: k.mode,
      });
    }
    return map;
  }, [p?.chords, p?.keyRegions]);
  useEffect(() => {
    if (!p) return;
    const isLight = theme === "light";
    const c = setup(base.current!, h);

    // Base canvas background
    c.fillStyle = palette["bg-1"];
    c.fillRect(0, 0, view.width, h);

    // Subtle warm recessed lane backgrounds (Oatmeal parchment in light / Warm charcoal in dark)
    c.fillStyle = isLight ? "#EFE8DC" : "rgba(0,0,0,0.18)";
    c.fillRect(72, 0, view.width - 72, 24); // Bar ruler
    c.fillStyle = isLight ? "#F3EDE2" : "rgba(0,0,0,0.24)";
    c.fillRect(72, 48, view.width - 72, 96); // Recessed audio waveform well
    c.fillStyle = isLight ? "#FAF6EF" : "rgba(255,245,235,0.015)";
    c.fillRect(72, 192, view.width - 72, 52); // Roman & notes lanes

    // 0dB center line in waveform well
    c.strokeStyle = isLight ? "rgba(130,110,90,0.18)" : "rgba(245,235,220,0.07)";
    c.beginPath();
    c.moveTo(72, 96);
    c.lineTo(view.width, 96);
    c.stroke();

    // Left Track Header Rail (warm parchment / warm charcoal)
    const railGrad = c.createLinearGradient(0, 0, 72, 0);
    railGrad.addColorStop(0, palette["bg-1"]);
    railGrad.addColorStop(1, palette["bg-2"]);
    c.fillStyle = railGrad;
    c.fillRect(0, 0, 72, h);

    const lanes: [number, number, string, string][] = [
      [0, 24, "小节", palette["text-3"]],
      [24, 24, "段落", "#9c6ade"],
      [48, 96, "音频", "#cc5a36"],
      [144, 48, "和弦", "#d9822b"],
      [192, 28, "级数", "#2d9d88"],
      [220, 24, "谱行", "#cc5a36"],
      [NOTE_BASE_Y, noteRowCount * NOTE_ROW_H, "解说", "#4f86d6"],
    ];
    for (const [y, height, name, dotColor] of lanes) {
      // Vertically centered left track accent bar
      const barH = Math.min(18, height - 8);
      c.fillStyle = dotColor;
      c.globalAlpha = 0.88;
      c.beginPath();
      c.roundRect(5, y + (height - barH) / 2, 3, barH, 2);
      c.fill();
      c.globalAlpha = 1;

      c.fillStyle = palette["text-2"];
      c.font = "500 12.5px Inter";
      c.fillText(name, 14, y + height / 2 + 4.5);

      // Subtle warm lane divider
      c.strokeStyle = isLight ? "rgba(97,85,74,0.13)" : "rgba(245,235,220,0.08)";
      c.beginPath();
      c.moveTo(0, y + height);
      c.lineTo(view.width, y + height);
      c.stroke();
    }

    // Track header right border shadow
    const dividerGrad = c.createLinearGradient(72, 0, 78, 0);
    dividerGrad.addColorStop(0, isLight ? "rgba(60,45,30,0.07)" : "rgba(0,0,0,0.28)");
    dividerGrad.addColorStop(1, "transparent");
    c.fillStyle = dividerGrad;
    c.fillRect(72, 0, 6, h);
    c.strokeStyle = palette["border"];
    c.beginPath();
    c.moveTo(72, 0);
    c.lineTo(72, h);
    c.stroke();

    c.save();
    c.beginPath();
    c.rect(72, 0, view.width - 72, h);
    c.clip();

    // Key region color bands in the bar ruler (y: 0..24)
    const keyPalette = [
      "#CC5A36",
      "#2D9D88",
      "#7C68D6",
      "#D48C28",
      "#C4549A",
      "#3B82F6",
    ];
    const sortedKeys = [...p.keyRegions]
      .map((kr) =>
        keyPreview && kr.id === keyPreview.id
          ? { ...kr, start: keyPreview.start }
          : kr,
      )
      .sort((a, b) => a.start - b.start);
    sortedKeys.forEach((kr, idx) => {
      const kEnd = sortedKeys[idx + 1]?.start ?? p.meta.durationSec;
      const kx1 = Math.max(72, x(kr.start));
      const kx2 = Math.min(view.width, x(kEnd));
      const kColor = keyPalette[idx % keyPalette.length];
      if (kx2 > kx1) {
        c.fillStyle = kColor + (isLight ? "1C" : "24");
        c.fillRect(kx1, 0, kx2 - kx1, 24);
        c.fillStyle = kColor;
        c.fillRect(kx1, 0, kx2 - kx1, 2.5);
      }
      const exactX = x(kr.start);
      if (idx > 0 && exactX >= 72 && exactX <= view.width) {
        c.save();
        c.strokeStyle = kColor;
        c.lineWidth = 1.5;
        c.setLineDash([3, 3]);
        c.beginPath();
        c.moveTo(exactX, 24);
        c.lineTo(exactX, h);
        c.stroke();
        c.restore();
      }
    });

    // Crisp Beat & Bar gridlines with smart LOD (no overlapping bar numbers / trypophobia when zoomed out!)
    const grid = gridPreview ?? p.grid;
    const downbeatIdx = new Map<number, number>();
    grid.downbeats.forEach((db, idx) => downbeatIdx.set(db, idx));
    const avgBarSec =
      grid.downbeats.length > 1
        ? (grid.downbeats[grid.downbeats.length - 1] - grid.downbeats[0]) /
          (grid.downbeats.length - 1)
        : (60 / p.grid.bpm) * 4;
    const barWidthPx = avgBarSec * view.pps;
    const barStep =
      barWidthPx >= 30
        ? 1
        : barWidthPx >= 15
          ? 2
          : barWidthPx >= 7.5
            ? 4
            : 8;
    const showBeats = barWidthPx >= 42;

    const barNumberBoxes: Array<{ x1: number; x2: number }> = [];
    grid.beats.forEach((b) => {
      const xx = x(b);
      if (b >= p.meta.durationSec) return;
      if (xx < 72 || xx > view.width) return;
      const barIdx = downbeatIdx.get(b);
      const isBar = barIdx !== undefined;
      if (!isBar && !showBeats) return;
      if (isBar && barIdx % barStep !== 0) {
        // Draw very faint hairline only if barWidthPx >= 10
        if (barWidthPx >= 10) {
          c.strokeStyle = isLight
            ? "rgba(85,70,55,0.10)"
            : "rgba(245,235,220,0.06)";
          c.beginPath();
          c.moveTo(xx, 16);
          c.lineTo(xx, h);
          c.stroke();
        }
        return;
      }

      c.strokeStyle = isBar
        ? isLight
          ? "rgba(85,70,55,0.34)"
          : "rgba(245,235,220,0.22)"
        : isLight
          ? "rgba(85,70,55,0.13)"
          : "rgba(245,235,220,0.08)";
      c.lineWidth = isBar ? 1.15 : 1;
      c.beginPath();
      c.moveTo(xx, isBar ? 0 : 14);
      c.lineTo(xx, 24);
      if (isBar) {
        c.moveTo(xx, 24);
        c.lineTo(xx, h);
      } else {
        c.moveTo(xx, 48);
        c.lineTo(xx, 192);
      }
      c.stroke();
      c.lineWidth = 1;

      if (isBar) {
        const barStr = String(barIdx + 1);
        c.fillStyle = palette["text-1"];
        c.font = '600 12px "JetBrains Mono"';
        const bw = c.measureText(barStr).width;
        c.fillText(barStr, xx + 5, 16);
        barNumberBoxes.push({ x1: xx + 2, x2: xx + bw + 10 });
      }
    });

    // Finis double-barline marker when videoSettings.endBar is set
    const endBar = p.videoSettings.endBar;
    if (endBar && endBar >= 1 && endBar <= grid.downbeats.length) {
      const finX = x(grid.downbeats[endBar - 1]);
      if (finX < view.width) {
        const dimStart = Math.max(72, finX);
        c.fillStyle = isLight ? "rgba(45,40,34,0.06)" : "rgba(0,0,0,0.22)";
        c.fillRect(dimStart, 24, view.width - dimStart, h - 24);
      }
      if (finX >= 72 && finX <= view.width) {
        c.save();
        c.strokeStyle = palette["accent"];
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(finX - 3, 24);
        c.lineTo(finX - 3, h);
        c.stroke();
        c.lineWidth = 3.5;
        c.beginPath();
        c.moveTo(finX + 1.5, 24);
        c.lineTo(finX + 1.5, h);
        c.stroke();
        c.fillStyle = palette["accent"];
        c.beginPath();
        c.roundRect(finX - 18, 4, 34, 16, 4);
        c.fill();
        c.fillStyle = "#FFFFFF";
        c.font = '700 10px "JetBrains Mono"';
        c.fillText("FIN", finX - 10, 15.5);
        c.restore();
      }
    }

    // Sticky current key pill pinned at the top-left of the bar ruler when the key start scrolled off-screen!
    const currentKey = keyAt(p, view.start + 0.01);
    const currentKeyIdx = sortedKeys.findIndex((k) => k.id === currentKey.id);
    const currentKeyAnchorX =
      currentKeyIdx === 0 && grid.downbeats.length > 0
        ? x(grid.downbeats[0])
        : x(currentKey.start);
    const stickyKeyVisible = currentKeyAnchorX < 74;
    let prevKeyBadgeEnd = 72;
    if (stickyKeyVisible) {
      const kColor = keyPalette[Math.max(0, currentKeyIdx) % keyPalette.length];
      const label = `${currentKey.tonic.replaceAll("b", "♭").replaceAll("#", "♯")} ${currentKey.mode === "minor" ? "m" : "M"}`;
      c.font = '600 11px "JetBrains Mono"';
      const tw = c.measureText(label).width;
      const bw = tw + 12;
      // Match the exact ruler background (bg-0 + active key tint) so scrolling bar numbers hide seamlessly with zero visible patch
      c.fillStyle = palette["bg-0"];
      c.fillRect(72, 2.5, bw + 8, 21);
      c.fillStyle = kColor + (isLight ? "1C" : "24");
      c.fillRect(72, 2.5, bw + 8, 21);
      c.fillStyle = kColor;
      c.beginPath();
      c.roundRect(76, 4, bw, 16, 4);
      c.fill();
      c.fillStyle = "#FFFFFF";
      c.fillText(label, 82, 15.5);
      prevKeyBadgeEnd = 76 + bw + 4;
    }

    // Draw Key Badges cleanly offset past any bar number AND previous key badge so they NEVER overlap!
    sortedKeys.forEach((kr, idx) => {
      const kColor = keyPalette[idx % keyPalette.length];
      const anchorX =
        idx === 0 && grid.downbeats.length > 0
          ? x(grid.downbeats[0])
          : x(kr.start);
      if (anchorX < 74 || anchorX > view.width) return;
      const label = `${kr.tonic.replaceAll("b", "♭").replaceAll("#", "♯")} ${kr.mode === "minor" ? "m" : "M"}`;
      c.font = '600 11px "JetBrains Mono"';
      const tw = c.measureText(label).width;
      let bx = Math.max(76, anchorX + 6);
      // Push badge cleanly to the right of any colliding bar number
      for (const box of barNumberBoxes) {
        if (bx < box.x2 && bx + tw + 10 > box.x1) {
          bx = box.x2 + 4;
        }
      }
      // Skip if zoomed out so far that this key badge would collide with the previous key badge
      if (bx < prevKeyBadgeEnd + 4) return;
      c.fillStyle = kColor;
      c.beginPath();
      c.roundRect(bx, 4, tw + 10, 16, 4);
      c.fill();
      c.fillStyle = "#FFFFFF";
      c.fillText(label, bx + 5, 15.5);
      prevKeyBadgeEnd = bx + tw + 10;
    });

    // Section pills with warm gradient (with non-overlapping live drag/create preview)
    const renderedSections = sectionPreview
      ? sectionPreview.id
        ? resolveSections(p.sections, {
            id: sectionPreview.id,
            start: sectionPreview.start,
            end: sectionPreview.end,
            label: sectionPreview.label,
          })
        : resolveSections(p.sections, {
            id: "__preview__",
            start: sectionPreview.start,
            end: sectionPreview.end,
            label: sectionPreview.label,
          })
      : p.sections;
    renderedSections.forEach((s) => {
      const sx = x(s.start);
      const sw = Math.max(4, (s.end - s.start) * view.pps - 2);
      const isActiveSec =
        sectionPreview?.id === s.id ||
        s.id === "__preview__" ||
        editingSection?.id === s.id ||
        (picked?.kind === "section" && picked.id === s.id);
      const sGrad = c.createLinearGradient(sx, 26, sx, 46);
      if (isLight) {
        sGrad.addColorStop(0, isActiveSec ? "rgba(204,90,54,0.28)" : "rgba(204,90,54,0.14)");
        sGrad.addColorStop(1, isActiveSec ? "rgba(204,90,54,0.12)" : "rgba(204,90,54,0.05)");
      } else {
        sGrad.addColorStop(0, isActiveSec ? "rgba(224,122,88,0.36)" : "rgba(224,122,88,0.22)");
        sGrad.addColorStop(1, isActiveSec ? "rgba(224,122,88,0.16)" : "rgba(224,122,88,0.08)");
      }
      c.fillStyle = sGrad;
      c.beginPath();
      c.roundRect(sx, 27, sw, 18, 4);
      c.fill();
      if (isActiveSec) {
        c.strokeStyle = palette["accent"];
        c.lineWidth = 1;
        c.stroke();
      }
      c.fillStyle = palette["accent"];
      c.fillRect(sx, 29, 2.5, 14);
      if (sw >= 26) {
        c.save();
        c.beginPath();
        c.rect(sx, 26, sw - 4, 20);
        c.clip();
        c.fillStyle = palette["text-1"];
        c.font = "500 11.5px Inter";
        c.fillText(s.label, sx + 8, 40);
        c.restore();
      }
    });

    // Fast fillRect waveform rendering (5-10x faster than 1000-segment stroked gradient paths in WKWebView!)
    if (peaks) {
      const desired = peaks.sampleRate / view.pps;
      const level =
        [...peaks.levels].reverse().find((l) => l.samplesPerPeak <= desired) ??
        peaks.levels[0];
      c.fillStyle = isLight ? "rgba(158, 123, 102, 0.62)" : "rgba(212, 132, 90, 0.52)";
      const scale = peaks.sampleRate / level.samplesPerPeak;
      const len = level.min.length;
      for (let pixel = 72; pixel < view.width; pixel++) {
        const t = view.start + (pixel - 72) / view.pps;
        const i = Math.floor(t * scale);
        if (i >= 0 && i < len) {
          const y1 = 96 + level.min[i] * 42;
          const y2 = 96 + level.max[i] * 42;
          c.fillRect(pixel, y1, 1, Math.max(1, y2 - y1));
        }
      }
    } else {
      c.fillStyle = palette["text-3"];
      c.font = "12.5px Inter";
      c.fillText("正在加载波形…", 88, 100);
    }
    c.restore();
  }, [p, peaks, view, theme, gridPreview, sectionPreview, editingSection, noteRowCount, picked]);

  useEffect(() => {
    if (!p) return;
    const isLight = theme === "light";
    const c = setup(content.current!, h);
    c.save();
    c.beginPath();
    c.rect(72, 0, view.width - 72, h);
    c.clip();

    for (const chord of preview ?? p.chords) {
      const xx = x(chord.start),
        w = Math.max(0.5, (chord.end - chord.start) * view.pps - 3);
      if (xx + w < 72 || xx > view.width) continue;
      const cached = analyzedMap.get(chord.id);
      const a = cached ?? analyze(chord, keyAt(p, chord.start));
      const color = cached ? cached.color : functionColors[a.func];
      const isSelected = selected.includes(chord.id);
      const radius = Math.min(7, w / 2);

      // Zoomed-out LOD: when clip is narrower than 20px, render a clean minimal color bar (zero visual noise!)
      if (w < 20) {
        c.fillStyle = isSelected ? palette["accent"] : color + (isLight ? "B8" : "CC");
        c.beginPath();
        c.roundRect(xx, 151, Math.max(2, w), 34, Math.min(3, w / 2));
        c.fill();
        continue;
      }

      // Pro DAW Clip card — solid elevated surface + crisp bevel + ZERO shadowBlur (50x faster in WKWebView!)
      const cardBg = isLight
        ? isSelected
          ? "#FFF6F2"
          : "#FFFFFF"
        : isSelected
          ? "#342923"
          : "#2A2521";
      c.fillStyle = cardBg;
      c.beginPath();
      c.roundRect(xx, 147, w, 42, radius);
      c.fill();

      // Subtle horizontal harmonic color wash from the left stripe
      const washW = Math.min(w, Math.max(44, w * 0.45));
      const washGrad = c.createLinearGradient(xx, 147, xx + washW, 147);
      washGrad.addColorStop(0, color + (isLight ? "26" : "30"));
      washGrad.addColorStop(1, color + "00");
      c.fillStyle = washGrad;
      c.beginPath();
      c.roundRect(xx, 147, w, 42, radius);
      c.fill();

      // Subtle bottom 3D bevel edge (zero blur cost)
      if (w > 8) {
        c.fillStyle = isLight ? "rgba(42,35,30,0.06)" : "rgba(0,0,0,0.28)";
        c.fillRect(xx + 3, 187.5, Math.max(0, w - 6), 1.5);
      }

      // Bold 4px saturated left harmonic function stripe
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(xx, 147, Math.min(4, w), 42, [radius, 0, 0, radius]);
      c.fill();

      // Crisp clip border (bold terracotta ring when selected)
      c.strokeStyle = isSelected
        ? palette["accent"]
        : isLight
          ? "#DDD2C2"
          : "#3E3731";
      c.lineWidth = isSelected ? 1.8 : 1;
      if (chord.source === "auto" && (chord.confidence ?? 1) < 0.5)
        c.setLineDash([3, 3]);
      else c.setLineDash([]);
      c.beginPath();
      c.roundRect(xx + 0.5, 147.5, Math.max(0.5, w - 1), 41, radius);
      c.stroke();
      c.lineWidth = 1;
      c.setLineDash([]);

      // Chord Symbol & Roman Numeral
      c.save();
      c.beginPath();
      c.rect(xx, 145, w, 76);
      c.clip();
      const fit = (text: string, width: number) => {
        if (c.measureText(text).width <= width) return text;
        if (width < c.measureText("…").width) return "";
        while (text && c.measureText(text + "…").width > width)
          text = text.slice(0, -1);
        return text + "…";
      };
      c.fillStyle = palette["text-1"];
      const symbol = chord.symbol.replaceAll("b", "♭").replaceAll("#", "♯");
      const parts =
        /^([A-G][b#]{0,2})(m(?!aj)|dim|aug|sus[24]?)?(.*?)(?:\/([A-G][b#]{0,2}))?$/.exec(
          chord.symbol,
        );
      const main = (parts ? parts[1] + (parts[2] ?? "") : chord.symbol)
        .replaceAll("b", "♭")
        .replaceAll("#", "♯");
      const suffix = (parts?.[3] ?? "")
        .replaceAll("b", "♭")
        .replaceAll("#", "♯");
      const bass = parts?.[4]
        ? "/" + parts[4].replaceAll("b", "♭").replaceAll("#", "♯")
        : "";
      c.font = "600 19px Inter";
      const mainWidth = c.measureText(main).width;
      c.font = "500 11.5px Inter";
      const suffixWidth = c.measureText(suffix).width;
      c.font = "500 14.5px Inter";
      const bassWidth = bass ? c.measureText(bass).width + 2 : 0;
      if (w >= mainWidth + suffixWidth + bassWidth + 20) {
        c.font = "600 19px Inter";
        c.fillText(main, xx + 10, 175);
        if (suffix) {
          c.font = "500 11.5px Inter";
          c.fillText(suffix, xx + 11 + mainWidth, 164);
        }
        if (bass) {
          c.fillStyle = palette["text-2"];
          c.font = "500 14.5px Inter";
          c.fillText(bass, xx + 12 + mainWidth + suffixWidth, 175);
        }
      } else if (w > 24) {
        c.font = "600 14.5px Inter";
        c.fillText(fit(symbol, w - 16), xx + 9, 174);
      }

      // Roman numeral with subtle color tint (hide when zoomed out too narrow to avoid clutter)
      c.fillStyle = isLight ? color : color;
      c.font = '600 14.5px "Source Serif 4"';
      if (w >= 26) c.fillText(fit(a.roman, w - 14), xx + 9, 211);
      c.restore();
    }

    // Zoomed-in Score Cue Lane (y: 220..244) — pixel-aligned with bar lines & zero text overlap when zoomed out!
    if (p.videoSettings.scoreCues.length > 0) {
      const cues = [...p.videoSettings.scoreCues]
        .map((q) =>
          cuePreview?.id === q.id ? { ...q, start: cuePreview.start } : q,
        )
        .sort((a, b) => a.start - b.start);
      for (let i = 0; i < cues.length; i++) {
        const q = cues[i];
        const nextStart = cues[i + 1]?.start ?? p.meta.durationSec;
        const qx = x(q.start);
        const qw = Math.max(2, (nextStart - q.start) * view.pps - 2);
        if (qx + qw < 72 || qx > view.width) continue;
        const isDraggingCue = cuePreview?.id === q.id;
        c.fillStyle = isDraggingCue
          ? palette["accent"] + "36"
          : isLight
            ? "rgba(204, 90, 54, 0.11)"
            : "rgba(224, 122, 88, 0.16)";
        c.beginPath();
        c.roundRect(qx, 222, qw, 20, 4);
        c.fill();
        c.fillStyle = palette["accent"];
        c.fillRect(qx, 224, 2.5, 16);
        c.font = '600 11px "JetBrains Mono"';
        const fullLabel = `第 ${i + 1} 行`;
        const shortLabel = String(i + 1);
        const fullW = c.measureText(fullLabel).width;
        const shortW = c.measureText(shortLabel).width;
        const labelToDraw =
          qw >= fullW + 12 ? fullLabel : qw >= shortW + 10 ? shortLabel : "";
        if (labelToDraw) {
          c.save();
          c.beginPath();
          c.rect(qx, 222, qw - 3, 20);
          c.clip();
          c.fillStyle = palette["text-1"];
          c.fillText(labelToDraw, qx + 7, 235.5);
          c.restore();
        }
      }
    }
    // Commentary / 解说 Lane (y: 244..h) — auto-stacking multi-row lane decoupled from chords!
    if (noteRowCount > 1) {
      c.strokeStyle = isLight ? "rgba(79,134,214,0.14)" : "rgba(96,154,238,0.12)";
      for (let r = 1; r < noteRowCount; r++) {
        const ry = NOTE_BASE_Y + r * NOTE_ROW_H;
        c.beginPath();
        c.moveTo(72, ry);
        c.lineTo(view.width, ry);
        c.stroke();
      }
    }
    for (const n of packedNotes) {
      const nx = x(n.start);
      const nw = Math.max(4, (n.end - n.start) * view.pps - 2);
      if (nx + nw < 72 || nx > view.width) continue;
      const ny = NOTE_BASE_Y + n.row * NOTE_ROW_H + 3;
      const isActiveNote =
        notePreview?.id === n.id ||
        n.id === "__note_preview__" ||
        editingNote?.id === n.id ||
        (picked?.kind === "note" && picked.id === n.id);
      const noteColor = NOTE_COLORS[n.kind];
      c.fillStyle = noteColor + (isActiveNote ? (isLight ? "48" : "57") : isLight ? "24" : "33");
      c.beginPath();
      c.roundRect(nx, ny, nw, 20, 4);
      c.fill();
      if (isActiveNote) {
        c.strokeStyle = noteColor;
        c.lineWidth = 1.5;
        c.stroke();
      }
      c.fillStyle = noteColor;
      c.fillRect(nx, ny + 2, 2.5, 16);
      if (nw >= 26) {
        c.save();
        c.beginPath();
        c.rect(nx, ny - 1, nw - 4, 22);
        c.clip();
        c.fillStyle = palette["text-1"];
        c.font = "500 11.5px Inter";
        c.fillText(n.text.replace(/\s+/g, " "), nx + 7, ny + 13.5);
        c.restore();
      }
    }
    c.restore();

    // Sleek Overview Mini-map
    const o = setup(overview.current!, 22);
    o.fillStyle = palette["bg-0"];
    o.fillRect(0, 0, view.width, 22);
    for (const ch of p.chords) {
      const ox = (ch.start / p.meta.durationSec) * view.width;
      const ow = Math.max(1, ((ch.end - ch.start) / p.meta.durationSec) * view.width - 0.5);
      o.fillStyle =
        (analyzedMap.get(ch.id)?.color ??
          functionColors[analyze(ch, keyAt(p, ch.start)).func]) + "BB";
      o.beginPath();
      o.roundRect(ox, 6, ow, 10, 2);
      o.fill();
    }
    const start = (view.start / p.meta.durationSec) * view.width,
      w = Math.min(
        view.width,
        ((view.width - 72) / view.pps / p.meta.durationSec) * view.width,
      );
    o.fillStyle = palette["accent"] + "22";
    o.strokeStyle = palette["accent"];
    o.lineWidth = 1.5;
    o.beginPath();
    o.roundRect(start, 2, w, 18, 4);
    o.fill();
    o.stroke();
  }, [p, selected, view, preview, cuePreview, keyPreview, packedNotes, noteRowCount, notePreview, editingNote, theme, picked]);

  useEffect(() => {
    if (!p) return;
    const isLight = theme === "light";
    const c = setup(head.current!, h);
    let frame = 0,
      lastChord = "",
      lastKey = "";
    const tick = () => {
      const t = transport.time;
      const sel = selectionBox.current;
      const lp = transport.loop;
      const sg = snapGuideRef.current;
      const drawKey = `${t.toFixed(4)}|${sel ? `${sel[0].toFixed(3)},${sel[1].toFixed(3)}` : ""}|${lp ? `${lp[0].toFixed(3)},${lp[1].toFixed(3)}` : ""}|${sg ? `${sg.t.toFixed(3)}:${sg.label}` : ""}`;
      if (drawKey !== lastKey) {
        lastKey = drawKey;
        c.clearRect(0, 0, view.width, h);
        if (peaks) {
          const level =
            peaks.levels.find(
              (l) => l.samplesPerPeak >= peaks.sampleRate / view.pps,
            ) ?? peaks.levels.at(-1)!;
          c.fillStyle = isLight ? "#CC5A36" : "#E07A58";
          const scale = peaks.sampleRate / level.samplesPerPeak;
          const len = level.min.length;
          const endPx = Math.min(view.width, Math.ceil(x(t)));
          for (let pixel = 72; pixel < endPx; pixel++) {
            const n = Math.floor((view.start + (pixel - 72) / view.pps) * scale);
            if (n >= 0 && n < len) {
              const y1 = 96 + level.min[n] * 42;
              const y2 = 96 + level.max[n] * 42;
              c.fillRect(pixel, y1, 1, Math.max(1, y2 - y1));
            }
          }
        }
        if (sel) {
          c.fillStyle = palette.accent + "22";
          c.strokeStyle = palette["accent"];
          const [a, b] = sel;
          c.beginPath();
          c.roundRect(x(Math.min(a, b)), 145, Math.abs(a - b) * view.pps, 46, 5);
          c.fill();
          c.stroke();
        }
        if (lp) {
          c.fillStyle = palette.accent + "28";
          c.fillRect(
            x(lp[0]),
            0,
            (lp[1] - lp[0]) * view.pps,
            24,
          );
          c.fillStyle = palette.accent;
          c.fillRect(
            x(lp[0]),
            0,
            (lp[1] - lp[0]) * view.pps,
            2.5,
          );
        }
        const guide = snapGuideRef.current;
        if (guide) {
          const gx = x(guide.t);
          if (gx >= 72 && gx <= view.width) {
            // Pro DAW magnetic snap guide: crisp luminous vertical beam + top bar:beat pill
            c.fillStyle = isLight ? "rgba(45,157,136,0.18)" : "rgba(74,210,185,0.22)";
            c.fillRect(gx - 3, 24, 6, h - 24);
            c.fillStyle = isLight ? "#228976" : "#4AD2B9";
            c.fillRect(gx - 0.75, 22, 1.5, h - 22);
            c.font = '600 10.5px "JetBrains Mono"';
            const gw = c.measureText(guide.label).width + 10;
            const pillX = Math.max(74, Math.min(view.width - gw - 2, gx - gw / 2));
            c.fillStyle = isLight ? "#228976" : "#3BC4AC";
            c.beginPath();
            c.roundRect(pillX, 3, gw, 17, 4);
            c.fill();
            c.fillStyle = "#FFFFFF";
            c.fillText(guide.label, pillX + 5, 14.5);
          }
        }
        const xx = x(t);
        if (xx >= 72 && xx <= view.width) {
          // Zero shadowBlur for locked 120fps CoreGraphics performance
          c.fillStyle = palette["accent"] + "28";
          c.fillRect(xx - 2.5, 8, 5, h - 8);
          c.fillStyle = isLight ? palette["accent"] : "#F39C7B";
          c.fillRect(xx - 0.75, 8, 1.5, h - 8);
          c.beginPath();
          c.moveTo(xx - 5, 0);
          c.lineTo(xx + 5, 0);
          c.lineTo(xx + 5, 6);
          c.lineTo(xx, 11);
          c.lineTo(xx - 5, 6);
          c.closePath();
          c.fill();
        }
      }
      const xx = x(t);
      if (transport.playing) {
        if (!wasPlaying.current) follow.current = true;
        if (transport.loop && t >= transport.loop[1])
          transport.seek(transport.loop[0]);
        if (t >= p.meta.durationSec) transport.pause();
        if (follow.current && (center || xx > view.width * 0.85))
          setView((v) => ({
            ...v,
            start: Math.max(
              0,
              t - ((v.width - 72) / v.pps) * (center ? 0.5 : 0.15),
            ),
          }));
        const chord = p.chords.find((ch) => ch.start <= t && ch.end > t);
        if (transport.overlay && chord && chord.id !== lastChord) {
          transport.audition(chord.symbol).catch(console.error);
          lastChord = chord.id;
        }
      }
      wasPlaying.current = transport.playing;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [p, view, center, peaks, theme, h]);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    const el = wrap.current!;
    let rafId = 0;
    let pendingDx = 0;
    let pendingZoom = 0;
    let lastClientX = 0;

    const flush = () => {
      rafId = 0;
      const dx = pendingDx;
      const dz = pendingZoom;
      pendingDx = 0;
      pendingZoom = 0;
      if (!p) return;
      if (dz !== 0) {
        const rectLeft = el.getBoundingClientRect().left;
        setView((v) => {
          const anchor = Math.max(
            0,
            Math.min(
              p.meta.durationSec,
              v.start + (lastClientX - rectLeft - 72) / v.pps,
            ),
          );
          const pps = Math.max(
            4,
            Math.min(1200, v.pps * Math.exp(-dz * 0.008)),
          );
          return {
            ...v,
            pps,
            start: Math.max(
              0,
              anchor - (lastClientX - rectLeft - 72) / pps,
            ),
          };
        });
      } else if (dx !== 0) {
        setView((v) => ({
          ...v,
          start: Math.max(
            0,
            Math.min(
              Math.max(0, p.meta.durationSec - (v.width - 72) / v.pps),
              v.start + dx / v.pps,
            ),
          ),
        }));
      }
    };

    const wheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [data-timeline-popover]")) {
        return;
      }
      e.preventDefault();
      follow.current = false;
      if (e.metaKey || e.ctrlKey) {
        pendingZoom += e.deltaY;
        lastClientX = e.clientX;
      } else {
        pendingDx += e.deltaX || e.deltaY;
      }
      if (!rafId) rafId = requestAnimationFrame(flush);
    };

    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      el.removeEventListener("wheel", wheel);
    };
  }, [p]);
  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.matches("input,textarea,select") || target.isContentEditable) return;
      if (e.key === "Escape") setPicked(null);
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      e.preventDefault();
      const { kind, id } = picked;
      edit((q) => {
        if (kind === "section") q.sections = q.sections.filter((s) => s.id !== id);
        else q.annotations = q.annotations.filter((a) => a.id !== id);
      });
      setPicked(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, edit]);
  if (!p) return null;
  const openSectionEditor = (id: string) => {
    const s = p.sections.find((s) => s.id === id);
    if (!s) return;
    setPicked({ kind: "section", id });
    setEditingSection({ id, label: s.label, x: Math.max(76, Math.min(view.width - 250, x(s.start))) });
  };
  const openNoteEditor = (id: string) => {
    const a = p.annotations.find((a) => a.id === id);
    if (!a) return;
    setPicked({ kind: "note", id });
    setEditingNote({
      id,
      text: a.text.trim(),
      kind: a.kind === "overview" ? "overview" : "custom",
      x: Math.max(76, Math.min(view.width - 290, x(a.start))),
    });
  };
  const createSectionAt = (raw: number) => {
    const start = snapTime(p, raw, snap);
    const nextSec = [...p.sections].sort((a, b) => a.start - b.start).find((sec) => sec.start > start + 0.05);
    const barDur = (60 / p.grid.bpm) * p.grid.beatsPerBar;
    const barsAfter = p.grid.downbeats.filter((db) => db > start + 0.05);
    const defaultEnd = barsAfter[3] ?? barsAfter[0] ?? start + barDur * 4;
    const end = Math.min(p.meta.durationSec, nextSec ? Math.min(nextSec.start, defaultEnd) : defaultEnd);
    if (end <= start + 0.1) return;
    const id = crypto.randomUUID();
    edit((q) => {
      q.sections.push({ id, start, end, label: "Verse" });
      q.sections.sort((a, b) => a.start - b.start);
    });
    setPicked({ kind: "section", id });
    setEditingSection({ id, label: "Verse", x: Math.max(76, Math.min(view.width - 250, x(start))) });
  };
  const createNoteAt = (raw: number, kind: NoteKind) => {
    const start = snapTime(p, raw, snap);
    const bars = p.grid.downbeats.filter((db) => db > start + 0.05);
    const fallback = start + Math.max(1.5, (60 / p.grid.bpm) * p.grid.beatsPerBar);
    // Overviews describe a whole passage, so they default to four bars instead of one.
    const end = Math.min(p.meta.durationSec, (kind === "overview" ? bars[3] : bars[0]) ?? bars[0] ?? fallback);
    if (end <= start + 0.1) return;
    const id = crypto.randomUUID();
    edit((q) => {
      q.annotations.push({ id, kind, start, end, text: " ", source: "manual" });
    });
    setPicked({ kind: "note", id });
    setEditingNote({ id, text: "", kind, x: Math.max(76, Math.min(view.width - 290, x(start))) });
  };
  const noteAt = (y: number, t: number) => {
    const row = Math.floor((y - NOTE_BASE_Y) / NOTE_ROW_H);
    return packedNotes.find((a) => a.row === row && t >= a.start && t <= a.end);
  };
  const setNoteKind = (id: string, kind: NoteKind) =>
    edit((q) => {
      const target = q.annotations.find((a) => a.id === id);
      if (target) target.kind = kind;
    });
  type MenuItem = "-" | { label: string; run: () => void; danger?: boolean; dot?: string };
  const later = (fn: () => void) => () => setTimeout(fn, 0);
  const contextItems = (): MenuItem[] => {
    const { lane, t, sectionId, noteId } = menu;
    const addNotes: MenuItem[] = [
      { label: "在此添加和声解说", dot: NOTE_COLORS.custom, run: later(() => createNoteAt(t, "custom")) },
      { label: "在此添加段落提示", dot: NOTE_COLORS.overview, run: later(() => createNoteAt(t, "overview")) },
    ];
    if (lane === "section") {
      const add: MenuItem = { label: "在此新建段落", run: later(() => createSectionAt(t)) };
      if (!sectionId) return [add];
      return [
        { label: "重命名段落", run: later(() => openSectionEditor(sectionId)) },
        add,
        "-",
        {
          label: "删除段落",
          danger: true,
          run: () => {
            edit((q) => {
              q.sections = q.sections.filter((s) => s.id !== sectionId);
            });
            setPicked(null);
          },
        },
      ];
    }
    if (lane === "note") {
      if (!noteId) return addNotes;
      const curPacked = packedNotes.find((n) => n.id === noteId);
      const kind = curPacked?.kind ?? "custom";
      const other: NoteKind = kind === "overview" ? "custom" : "overview";
      const overlapping = curPacked
        ? packedNotes.filter(
            (n) =>
              n.id !== noteId &&
              n.start < curPacked.end - 0.01 &&
              n.end > curPacked.start + 0.01,
          )
        : [];
      const above = curPacked
        ? overlapping
            .filter((n) => n.row < curPacked.row)
            .sort((a, b) => b.row - a.row)[0]
        : undefined;
      const below = curPacked
        ? overlapping
            .filter((n) => n.row > curPacked.row)
            .sort((a, b) => a.row - b.row)[0]
        : undefined;
      const reorderItems: MenuItem[] = [];
      if (above) {
        reorderItems.push({
          label: "上移一层",
          run: () =>
            edit((q) => {
              const iCur = q.annotations.findIndex((a) => a.id === noteId);
              const iAbove = q.annotations.findIndex((a) => a.id === above.id);
              if (iCur >= 0 && iAbove >= 0 && iCur > iAbove) {
                const [item] = q.annotations.splice(iCur, 1);
                q.annotations.splice(iAbove, 0, item);
              }
            }),
        });
      }
      if (below) {
        reorderItems.push({
          label: "下移一层",
          run: () =>
            edit((q) => {
              const iCur = q.annotations.findIndex((a) => a.id === noteId);
              const iBelow = q.annotations.findIndex((a) => a.id === below.id);
              if (iCur >= 0 && iBelow >= 0 && iCur < iBelow) {
                const [item] = q.annotations.splice(iCur, 1);
                q.annotations.splice(iBelow, 0, item);
              }
            }),
        });
      }
      return [
        { label: `编辑${NOTE_KIND_LABEL[kind]}`, run: later(() => openNoteEditor(noteId)) },
        { label: `改为${NOTE_KIND_LABEL[other]}`, dot: NOTE_COLORS[other], run: () => setNoteKind(noteId, other) },
        ...reorderItems,
        "-",
        ...addNotes,
        "-",
        {
          label: "删除",
          danger: true,
          run: () => {
            edit((q) => {
              q.annotations = q.annotations.filter((a) => a.id !== noteId);
            });
            setPicked(null);
          },
        },
      ];
    }
    if (lane === "chord") {
      const chordItems: [string, string][] = [
        ["edit", "编辑和弦"],
        ["split", "在此处拆分"],
        ["merge", "合并到下一个"],
        ["confirm", "标记为已确认"],
        ["key", "在此处设置转调"],
      ];
      return [
        ...chordItems.map(([action, label]) => ({ label, run: () => onContext(action, t) })),
        "-",
        { label: "删除和弦", danger: true, run: () => onContext("delete", t) },
      ];
    }
    return [
      { label: "从这里播放", run: () => onSeek(t) },
      { label: "在此处设置转调", run: () => onContext("key", t) },
      "-",
      ...addNotes,
    ];
  };
  const pointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });
    const raw = time(e.clientX);
    const t = snapTime(p, raw, snap),
      y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const chord = p.chords.find(
      (c) => raw >= c.start && raw < c.end,
    );
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    // Hold Command (⌘) anywhere on the timeline to grab & drag the nearest bar/beat line
    // without ever conflicting with Option (⌥) free-drag or accidentally touching the playhead!
    if ((e.metaKey || e.ctrlKey) && beatMode !== "loop" && p.grid.beats.length > 0) {
      const index = p.grid.beats.reduce(
        (best, b, i) =>
          Math.abs(b - raw) < Math.abs(p.grid.beats[best] - raw) ? i : best,
        0,
      );
      transport.pause();
      follow.current = false;
      drag.current = {
        kind: "beat",
        t: p.grid.beats[index],
        y,
        beatIndex: index,
        grabOffset: raw - p.grid.beats[index],
        beatMode: e.shiftKey ? "ripple" : beatMode,
      };
      return;
    }

    const prevPicked = picked;
    setPicked(null);
    setEditingKey(null);
    // Key changes can ONLY be grabbed inside the top bar/key ruler lane (y < 24)
    // so they never hijack drags on sections, chords, score cues, or notes below!
    if (y < 24) {
      const sortedKeyRegions = [...p.keyRegions].sort((a, b) => a.start - b.start);
      const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
      const hitKey = sortedKeyRegions.find((kr, idx) => {
        if (idx === 0) return false;
        const kx = x(kr.start);
        return px >= kx - 8 && px <= kx + 48;
      });
      if (hitKey && beatMode !== "loop") {
        drag.current = {
          kind: "key-move",
          id: hitKey.id,
          t: hitKey.start,
          y,
          startX: e.clientX,
        };
        setKeyPreview({ id: hitKey.id, start: hitKey.start });
        return;
      }
      if (beatMode === "loop") drag.current = { kind: "loop", t, y };
      else onSeek(raw);
    } else if (y < 48) {
      setEditingSection(null);
      // Prioritize currently selected section at shared boundaries
      const orderedSecs =
        prevPicked?.kind === "section"
          ? [
              ...p.sections.filter((s) => s.id === prevPicked.id),
              ...p.sections.filter((s) => s.id !== prevPicked.id),
            ]
          : p.sections;
      let hitEdge: { sec: Project["sections"][number]; edge: "start" | "end" } | null = null;
      for (const sec of orderedSecs) {
        const edgeZone = Math.min(9, Math.max(5, ((sec.end - sec.start) * view.pps) / 4));
        const ds = Math.abs(raw - sec.start) * view.pps;
        const de = Math.abs(raw - sec.end) * view.pps;
        if (ds <= edgeZone && ds <= de) {
          hitEdge = { sec, edge: "start" };
          break;
        }
        if (de <= edgeZone) {
          hitEdge = { sec, edge: "end" };
          break;
        }
      }
      if (hitEdge) {
        select([]);
        setPicked({ kind: "section", id: hitEdge.sec.id });
        drag.current = {
          kind: "section-edge",
          id: hitEdge.sec.id,
          edge: hitEdge.edge,
          t,
          y,
          startX: e.clientX,
          secStart: hitEdge.sec.start,
          secEnd: hitEdge.sec.end,
          secLabel: hitEdge.sec.label,
        };
      } else {
        const hitSec = p.sections.find((s) => raw >= s.start && raw <= s.end);
        if (hitSec) {
          select([]);
          setPicked({ kind: "section", id: hitSec.id });
          drag.current = {
            kind: "section-move",
            id: hitSec.id,
            t: raw,
            y,
            startX: e.clientX,
            secStart: hitSec.start,
            secEnd: hitSec.end,
            secLabel: hitSec.label,
          };
        } else {
          drag.current = {
            kind: "section-create",
            t,
            y,
            startX: e.clientX,
          };
        }
      }
    } else if (y >= NOTE_BASE_Y) {
      setEditingNote(null);
      const rowIdx = Math.floor((y - NOTE_BASE_Y) / NOTE_ROW_H);
      const rowNotes = packedNotes.filter((n) => n.row === rowIdx);
      const orderedNotes =
        prevPicked?.kind === "note"
          ? [
              ...rowNotes.filter((n) => n.id === prevPicked.id),
              ...rowNotes.filter((n) => n.id !== prevPicked.id),
            ]
          : rowNotes;
      let hitEdge: {
        ann: (typeof rowNotes)[number];
        edge: "start" | "end";
      } | null = null;
      for (const ann of orderedNotes) {
        const edgeZone = Math.min(9, Math.max(5, ((ann.end - ann.start) * view.pps) / 4));
        const ds = Math.abs(raw - ann.start) * view.pps;
        const de = Math.abs(raw - ann.end) * view.pps;
        if (ds <= edgeZone && ds <= de) {
          hitEdge = { ann, edge: "start" };
          break;
        }
        if (de <= edgeZone) {
          hitEdge = { ann, edge: "end" };
          break;
        }
      }
      if (hitEdge) {
        select([]);
        setPicked({ kind: "note", id: hitEdge.ann.id });
        drag.current = {
          kind: "note-edge",
          id: hitEdge.ann.id,
          edge: hitEdge.edge,
          t,
          y,
          startX: e.clientX,
          secStart: hitEdge.ann.start,
          secEnd: hitEdge.ann.end,
          secLabel: hitEdge.ann.text,
        };
      } else {
        const hitAnn = rowNotes.find((a) => raw >= a.start && raw <= a.end);
        if (hitAnn) {
          select([]);
          setPicked({ kind: "note", id: hitAnn.id });
          drag.current = {
            kind: "note-move",
            id: hitAnn.id,
            t: raw,
            y,
            startX: e.clientX,
            secStart: hitAnn.start,
            secEnd: hitAnn.end,
            secLabel: hitAnn.text,
          };
        } else {
          drag.current = {
            kind: "note-create",
            t,
            y,
            startX: e.clientX,
          };
        }
      }
    } else if (y >= 220 && y < NOTE_BASE_Y && p.videoSettings.scoreCues.length > 0) {
      // Score Cue lane: grab left boundary of cues 2..N to drag directly on zoomed-in bar lines!
      const cues = [...p.videoSettings.scoreCues].sort((a, b) => a.start - b.start);
      const hitEdge = cues.find(
        (c, idx) => idx > 0 && Math.abs(c.start - raw) * view.pps <= 10,
      );
      if (hitEdge) {
        drag.current = { kind: "cue", id: hitEdge.id, t: hitEdge.start, y };
        setCuePreview({ id: hitEdge.id, start: hitEdge.start });
      } else {
        const hitCue =
          [...cues].reverse().find((c) => c.start <= raw) ?? cues[0];
        if (hitCue) onSeek(hitCue.start + 1 / p.videoSettings.fps);
      }
    } else if (y >= 144 && y < 192) {
      const at = time(e.clientX);
      // Prioritize the currently selected chord when grabbing near a shared boundary
      const selChord =
        selected.length === 1
          ? p.chords.find((c) => c.id === selected[0])
          : undefined;
      let targetChord = chord;
      let edge: "start" | "end" | null = null;
      if (selChord) {
        const ds = Math.abs(at - selChord.start) * view.pps;
        const de = Math.abs(at - selChord.end) * view.pps;
        if (Math.min(ds, de) < 10) {
          targetChord = selChord;
          edge = ds <= de ? "start" : "end";
        }
      }
      if (!edge && targetChord) {
        const ds = Math.abs(at - targetChord.start) * view.pps;
        const de = Math.abs(at - targetChord.end) * view.pps;
        edge = Math.min(ds, de) < 9 ? (ds <= de ? "start" : "end") : null;
      }
      if (targetChord) {
        select(
          e.shiftKey
            ? [...new Set([...selected, targetChord.id])]
            : [targetChord.id],
        );
        if (edge) {
          drag.current = {
            kind: "edge",
            id: targetChord.id,
            edge,
            t,
            y,
            snapshot: p.chords,
            startX: e.clientX,
          };
        } else {
          onSeek(targetChord.start);
        }
      } else {
        if (!e.shiftKey) select([]);
        onSeek(t);
        drag.current = { kind: "select", t, y };
      }
    } else {
      if (!e.shiftKey) select([]);
      onSeek(t);
      drag.current = { kind: "select", t, y };
    }
  };
  const pointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setPreview(null);
    setGridPreview(null);
    const pendingCue = cuePreview;
    setCuePreview(null);
    const pendingSec = sectionPreview;
    setSectionPreview(null);
    const pendingNote = notePreview;
    setNotePreview(null);
    const pendingKey = keyPreview;
    setKeyPreview(null);
    snapGuideRef.current = null;
    selectionBox.current = null;
    if (!d) return;
    if (d.kind === "key-move") {
      if (pendingKey && Math.abs(e.clientX - (d.startX ?? 0)) >= 3) {
        edit((q) => {
          const target = q.keyRegions.find((k) => k.id === pendingKey.id);
          if (target) {
            target.start = pendingKey.start;
          }
          q.keyRegions.sort((a, b) => a.start - b.start);
        });
      }
      return;
    }
    if (d.kind === "note-edge" || d.kind === "note-move") {
      if (
        pendingNote &&
        pendingNote.id &&
        Math.abs(e.clientX - (d.startX ?? 0)) >= 3
      ) {
        edit((q) => {
          const target = q.annotations.find((a) => a.id === pendingNote.id);
          if (target) {
            target.start = pendingNote.start;
            target.end = pendingNote.end;
            delete target.targetChordId;
          }
        });
      }
      return;
    }
    if (d.kind === "note-create") {
      if (pendingNote && pendingNote.end - pendingNote.start >= 0.2) {
        const id = crypto.randomUUID();
        edit((q) => {
          q.annotations.push({
            id,
            kind: "custom",
            start: pendingNote.start,
            end: pendingNote.end,
            text: " ",
            source: "manual",
          });
        });
        const popX = Math.max(
          76,
          Math.min(view.width - 290, x(pendingNote.start)),
        );
        setPicked({ kind: "note", id });
        setEditingNote({ id, text: "", kind: "custom", x: popX });
      }
      return;
    }
    if (d.kind === "section-edge" || d.kind === "section-move") {
      if (pendingSec && pendingSec.id && Math.abs(e.clientX - (d.startX ?? 0)) >= 3) {
        edit((q) => {
          q.sections = resolveSections(q.sections, {
            id: pendingSec.id!,
            start: pendingSec.start,
            end: pendingSec.end,
            label: pendingSec.label,
          });
        });
      }
      return;
    }
    if (d.kind === "section-create") {
      if (pendingSec && pendingSec.end - pendingSec.start >= 0.2) {
        const id = crypto.randomUUID();
        edit((q) => {
          q.sections = resolveSections(q.sections, {
            id,
            start: pendingSec.start,
            end: pendingSec.end,
            label: pendingSec.label,
          });
        });
        const popX = Math.max(
          76,
          Math.min(view.width - 250, x(pendingSec.start)),
        );
        setPicked({ kind: "section", id });
        setEditingSection({ id, label: pendingSec.label, x: popX });
      }
      return;
    }
    if (d.kind === "cue" && pendingCue) {
      edit((q) => {
        const target = q.videoSettings.scoreCues.find(
          (c) => c.id === pendingCue.id,
        );
        if (target) {
          target.start = pendingCue.start;
          target.timingSource = "manual";
        }
      });
      return;
    }
    const t = snapTime(p, time(e.clientX), snap),
      start = Math.min(t, d.t),
      end = Math.max(t, d.t);
    if (d.kind === "beat") {
      const grid = dragBeat(
        p.grid,
        p.meta.durationSec,
        d.beatIndex!,
        time(e.clientX) - (d.grabOffset ?? 0),
        d.beatMode!,
      );
      if (JSON.stringify(grid) !== JSON.stringify(p.grid))
        edit((q) => {
          q.grid = grid;
          syncAutomaticScoreCues(q);
        });
      return;
    }
    if (d.kind === "edge" && Math.abs(e.clientX - d.startX!) >= 3) {
      const chordSnap: Snap = snap === "Off" ? "Beat" : snap;
      const edgeT = e.altKey
        ? time(e.clientX)
        : snapTime(p, time(e.clientX), chordSnap);
      edit((q) => {
        q.chords = rollBoundary(q.chords, d.id!, d.edge!, edgeT);
      });
    }
    if (d.kind === "loop" && end > start) transport.loop = [start, end];
    if (d.kind === "select" && end > start)
      select(
        p.chords.filter((c) => c.start < end && c.end > start).map((c) => c.id),
      );
  };
  const hasScore =
    p.videoSettings.scoreCues.length > 0 &&
    p.videoSettings.scoreSheets.length > 0;

  const chordListSection = useMemo(
    () => (
      <section className="chord-list-panel flex h-full min-h-0 flex-col bg-bg-1">
        <div className="chord-list-heading flex h-9 shrink-0 items-center justify-between border-b border-border px-3.5">
          <div className="flex items-center gap-2.5">
            <strong className="flex items-center gap-2 font-serif text-[13.5px] font-semibold text-text-1">
              和弦列表
              <span className="rounded-md bg-bg-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-text-2">
                {p.chords.length}
              </span>
            </strong>
            <span className="text-[11.5px] text-text-3">选择查看 · 双击编辑</span>
          </div>
          <Button
            variant="subtle"
            size="xs"
            onClick={() => onInput("", transport.element.currentTime)}
          >
            <Plus className="h-3.5 w-3.5" />
            新增和弦
          </Button>
        </div>

        <div className="chord-list-scroll flex-1 overflow-y-auto">
          <table className="chord-list w-full border-collapse text-[14px]">
            <thead className="sticky top-0 z-10 bg-bg-1 text-[12.5px] font-medium text-text-3 shadow-[0_1px_0_var(--border)]">
              <tr className="border-b border-border">
                <th className="px-3.5 py-2 text-left font-medium">起点</th>
                <th className="px-2.5 py-2 text-left font-medium">终点</th>
                <th className="px-2.5 py-2 text-left font-medium">和弦</th>
                <th className="px-2.5 py-2 text-left font-medium">级数</th>
                <th className="px-2.5 py-2 text-left font-medium">调性</th>
                <th className="px-2.5 py-2 text-left font-medium">来源</th>
                <th className="px-3.5 py-2 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {p.chords.map((chord) => {
                const info = analyzedMap.get(chord.id);
                const roman = info?.roman ?? "—";
                const fnColor = info?.color ?? "#8a7f74";
                const keyTonic = info?.keyTonic ?? p.keyRegions[0].tonic;
                const keyMode = info?.keyMode ?? p.keyRegions[0].mode;
                const isSelected = selected.includes(chord.id);
                return (
                  <tr
                    key={chord.id}
                    tabIndex={0}
                    aria-selected={isSelected}
                    onClick={() => {
                      select([chord.id]);
                      seekAndReveal(chord.start);
                    }}
                    onDoubleClick={() => onInput(chord.symbol)}
                    onKeyDown={(e) => {
                      if (e.key === "Delete" || e.key === "Backspace") {
                        e.preventDefault();
                        e.stopPropagation();
                        edit((q) => {
                          q.chords = q.chords.filter((c) => c.id !== chord.id);
                        });
                        return;
                      }
                      if (e.key === "Enter") {
                        select([chord.id]);
                        seekAndReveal(chord.start);
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                    className={cn(
                      "cursor-pointer transition-colors focus:outline-none",
                      isSelected ? "bg-accent-soft/85" : "hover:bg-bg-2/65",
                    )}
                  >
                    <td className="px-3 py-1 font-mono text-[12px] tabular-nums text-text-2">
                      {barBeatLabel(p, chord.start)}
                    </td>
                    <td className="px-2.5 py-1 font-mono text-[12px] tabular-nums text-text-2">
                      {barBeatLabel(p, chord.end)}
                    </td>
                    <td className="px-2.5 py-1">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: fnColor }}
                        />
                        <b className="font-semibold text-text-1">
                          {chord.symbol}
                        </b>
                      </span>
                    </td>
                    <td
                      className="px-2.5 py-1 font-serif text-[14px] font-medium"
                      style={{ color: fnColor }}
                    >
                      {roman}
                    </td>
                    <td className="px-2.5 py-1 text-[12.5px] text-text-2">
                      {keyTonic} {keyMode === "major" ? "大调" : "小调"}
                    </td>
                    <td className="px-2.5 py-1">
                      <span
                        className={cn(
                          "inline-block rounded px-1.5 py-0.5 text-[11px]",
                          chord.source === "manual"
                            ? "bg-accent-soft text-accent"
                            : "bg-bg-2 text-text-3",
                        )}
                      >
                        {chord.source === "manual" ? "手动" : "自动"}
                      </span>
                    </td>
                    <td className="px-3 py-1 text-right">
                      <button
                        type="button"
                        aria-label={`删除和弦 ${chord.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          edit((q) => {
                            q.chords = q.chords.filter((c) => c.id !== chord.id);
                          });
                        }}
                        className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11.5px] text-text-3 transition hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                        删除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    ),
    // Never re-render the 98-row HTML table when only `view` (horizontal scroll/zoom) changes!
    [p.chords, analyzedMap, selected],
  );

  return (
    <div
      className="timeline flex min-h-0 flex-1 flex-col overflow-hidden bg-bg-0"
      ref={wrap}
    >
      {/* Unified Compact Track Toolbar (replaces 3 stacked bars, saves 70px+) */}
      <div className="beat-tools timeline-tools flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-bg-1 px-3 text-[11px] text-text-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {keyLabel && (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-bg-0/80 px-2 py-0.5 text-[11.5px] font-semibold text-text-1 shadow-inner">
              {keyLabel}
              {meterLabel && (
                <>
                  <span className="text-text-3">·</span>
                  <span className="font-mono text-accent">{meterLabel}</span>
                </>
              )}
            </span>
          )}

          <div className="h-3.5 w-px bg-border" />

          <label
            className="inline-flex shrink-0 items-center gap-1.5 text-text-3"
            title="按住 Command (⌘) 在轨道任意位置直接拖动最近的小节/拍线"
          >
            <span>节拍</span>
            <Select
              compact
              aria-label="节拍拖动方式"
              value={beatMode}
              onChange={(e) =>
                setBeatMode(e.target.value as BeatDragMode | "loop")
              }
            >
              <option value="single">单拍调整</option>
              <option value="ripple">后续联动</option>
              <option value="stretch">局部伸缩</option>
              <option value="tail-stretch">后续伸缩</option>
              <option value="loop">框选循环</option>
            </Select>
          </label>
          <span className="hidden text-[11px] text-text-3 xl:inline">
            按住 ⌘ 拖小节线
          </span>

          <label className="inline-flex shrink-0 items-center gap-1.5 text-text-3">
            <span>吸附</span>
            <Select
              compact
              aria-label="和弦吸附"
              value={snap}
              onChange={(e) =>
                useStore.setState({ snap: e.target.value as Snap })
              }
            >
              {(
                [
                  ["Beat", "每拍"],
                  ["½ Beat", "半拍"],
                  ["Bar", "小节"],
                  ["Off", "自由"],
                ] as const
              ).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <Button
            variant="ghost"
            size="xs"
            title="将所有和弦起止时间对齐到最近拍点（消除识别偏移）"
            onClick={() => {
              const targetSnap: Snap = snap === "Off" ? "Beat" : snap;
              edit((q) => {
                const snapped = q.chords
                  .map((c) => ({
                    ...c,
                    start: snapTime(q, c.start, targetSnap),
                    end: snapTime(q, c.end, targetSnap),
                  }))
                  .filter((c) => c.end > c.start + 0.02)
                  .sort((a, b) => a.start - b.start);
                // Ensure strict non-overlapping continuity
                for (let i = 1; i < snapped.length; i++) {
                  if (snapped[i].start < snapped[i - 1].end) {
                    snapped[i].start = snapped[i - 1].end;
                  }
                }
                q.chords = snapped.filter((c) => c.end > c.start + 0.02);
                // Also snap key-change modulation boundaries to the beat grid
                const sortedKeys = [...q.keyRegions].sort((a, b) => a.start - b.start);
                for (let i = 1; i < sortedKeys.length; i++) {
                  sortedKeys[i].start = snapTime(q, sortedKeys[i].start, targetSnap);
                }
                q.keyRegions = sortedKeys.sort((a, b) => a.start - b.start);
              });
            }}
          >
            对齐节拍
          </Button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            active={center}
            onClick={() => setCenter(!center)}
          >
            {center ? "居中跟随" : "翻页跟随"}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() =>
              setView((v) => ({
                ...v,
                start: 0,
                pps: (v.width - 72) / p.meta.durationSec,
              }))
            }
          >
            <Maximize2 className="h-3 w-3" />
            适合整曲
          </Button>
          {onAnalyzeBeats && (
            <>
              <div className="mx-0.5 h-3.5 w-px bg-border" />
              <Button
                variant="subtle"
                size="xs"
                disabled={detecting}
                aria-label="重新检测节拍"
                onClick={onAnalyzeBeats}
              >
                <Sparkles className="h-3 w-3 text-accent" />
                {analysis ?? "手动编辑"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Song Overview Mini-map */}
      <canvas
        ref={overview}
        className="overview block h-[22px] w-full shrink-0 cursor-pointer border-b border-border bg-bg-0"
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          follow.current = false;
          setView((v) => ({
            ...v,
            start: Math.max(
              0,
              (e.nativeEvent.offsetX / view.width) * p.meta.durationSec -
                (v.width - 72) / v.pps / 2,
            ),
          }));
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) {
            follow.current = false;
            setView((v) => ({
              ...v,
              start: Math.max(
                0,
                (e.nativeEvent.offsetX / view.width) * p.meta.durationSec -
                  (v.width - 72) / v.pps / 2,
              ),
            }));
          }
        }}
      />

      {/* Main Canvas Timeline Stage */}
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <div
            className="canvas-stack timeline-stage relative w-full shrink-0 select-none overflow-hidden border-b border-border bg-bg-0 focus:outline-none"
            tabIndex={0}
            aria-label="和弦时间轴"
            style={{ height: h }}
            onContextMenu={(e) => {
              const t = time(e.clientX);
              const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
              contextTime.current = t;
              setEditingNote(null);
              setEditingSection(null);
              if (y >= 24 && y < 48) {
                const s = p.sections.find((s) => t >= s.start && t <= s.end);
                if (s) setPicked({ kind: "section", id: s.id });
                setMenu({ lane: "section", t, sectionId: s?.id });
              } else if (y >= NOTE_BASE_Y) {
                const ann = noteAt(y, t);
                if (ann) setPicked({ kind: "note", id: ann.id });
                setMenu({ lane: "note", t, noteId: ann?.id });
              } else if (y >= 144 && y < 220) {
                const c = p.chords.find((c) => c.start <= t && c.end > t);
                if (c && !selected.includes(c.id)) select([c.id]);
                setMenu({ lane: "chord", t });
              } else setMenu({ lane: "other", t });
            }}
            onPointerDown={pointerDown}
            onPointerMove={(e) => {
              const rawTime = time(e.clientX);
              const oy = e.clientY - e.currentTarget.getBoundingClientRect().top;
              if (oy >= NOTE_BASE_Y) {
                const rowIdx = Math.floor((oy - NOTE_BASE_Y) / NOTE_ROW_H);
                const hitNote = packedNotes.find(
                  (a) =>
                    a.row === rowIdx && rawTime >= a.start && rawTime <= a.end,
                );
                e.currentTarget.title = hitNote
                  ? `${NOTE_KIND_LABEL[hitNote.kind]}：${hitNote.text} · 单击选中拖动，双击编辑，右键更多`
                  : "双击或拖动新建和声解说 · 右键可添加段落提示";
              } else {
                const hovered = p.chords.find(
                  (c) => rawTime >= c.start && rawTime < c.end,
                );
                e.currentTarget.title = hovered
                  ? `${hovered.symbol} · ${analyze(hovered, keyAt(p, hovered.start)).roman} · ${barBeatLabel(p, hovered.start)}–${barBeatLabel(p, hovered.end)}`
                  : "";
              }
              const d = drag.current;
              if (!d) {
                if (oy < 24) {
                  const sortedKeyRegions = [...p.keyRegions].sort((a, b) => a.start - b.start);
                  const stageLeft = e.currentTarget.getBoundingClientRect().left;
                  const px = e.clientX - stageLeft;
                  const hoverKey = sortedKeyRegions.find((kr, idx) => {
                    if (idx === 0) return false;
                    const kx = x(kr.start);
                    return px >= kx - 8 && px <= kx + 48;
                  });
                  if (hoverKey) {
                    e.currentTarget.style.cursor = "ew-resize";
                    return;
                  }
                }
                if (oy >= 24 && oy < 48) {
                  let cur = "crosshair";
                  for (const sec of p.sections) {
                    if (
                      Math.abs(rawTime - sec.start) * view.pps <= 8 ||
                      Math.abs(rawTime - sec.end) * view.pps <= 8
                    ) {
                      cur = "ew-resize";
                      break;
                    }
                    if (rawTime >= sec.start && rawTime <= sec.end) {
                      cur = "grab";
                      break;
                    }
                  }
                  e.currentTarget.style.cursor = cur;
                } else if (oy >= NOTE_BASE_Y) {
                  const rowIdx = Math.floor((oy - NOTE_BASE_Y) / NOTE_ROW_H);
                  let cur = "crosshair";
                  for (const ann of packedNotes) {
                    if (ann.row !== rowIdx) continue;
                    const edgeZone = Math.min(8, Math.max(4, ((ann.end - ann.start) * view.pps) / 4));
                    if (
                      Math.abs(rawTime - ann.start) * view.pps <= edgeZone ||
                      Math.abs(rawTime - ann.end) * view.pps <= edgeZone
                    ) {
                      cur = "ew-resize";
                      break;
                    }
                    if (rawTime >= ann.start && rawTime <= ann.end) {
                      cur = "grab";
                      break;
                    }
                  }
                  e.currentTarget.style.cursor = cur;
                } else {
                  e.currentTarget.style.cursor = "";
                }
                return;
              }
              const t = e.altKey ? rawTime : snapTime(p, rawTime, snap);
              if (d.kind === "key-move") {
                const snapped = Math.max(
                  0.05,
                  Math.min(
                    p.meta.durationSec - 0.1,
                    snapTime(p, rawTime, "Beat"),
                  ),
                );
                setKeyPreview({ id: d.id!, start: snapped });
                snapGuideRef.current = {
                  t: snapped,
                  label: barBeatLabel(p, snapped),
                };
              } else if (d.kind === "note-edge") {
                const start =
                  d.edge === "start"
                    ? Math.max(0, Math.min((d.secEnd ?? 0) - 0.2, t))
                    : (d.secStart ?? 0);
                const end =
                  d.edge === "end"
                    ? Math.min(
                        p.meta.durationSec,
                        Math.max((d.secStart ?? 0) + 0.2, t),
                      )
                    : (d.secEnd ?? 0);
                const snappedT = d.edge === "start" ? start : end;
                snapGuideRef.current = { t: snappedT, label: barBeatLabel(p, snappedT) };
                setNotePreview({
                  id: d.id,
                  start,
                  end,
                  text: d.secLabel ?? "",
                });
              } else if (d.kind === "note-move") {
                const dur = (d.secEnd ?? 0) - (d.secStart ?? 0);
                const delta = rawTime - d.t;
                const rawStart = Math.max(
                  0,
                  Math.min(p.meta.durationSec - dur, (d.secStart ?? 0) + delta),
                );
                const start = e.altKey ? rawStart : snapTime(p, rawStart, snap);
                const clampedStart = Math.max(
                  0,
                  Math.min(p.meta.durationSec - dur, start),
                );
                snapGuideRef.current = { t: clampedStart, label: barBeatLabel(p, clampedStart) };
                setNotePreview({
                  id: d.id,
                  start: clampedStart,
                  end: clampedStart + dur,
                  text: d.secLabel ?? "",
                });
              } else if (d.kind === "note-create") {
                const start = Math.min(d.t, t);
                const end = Math.max(d.t, t);
                snapGuideRef.current = { t, label: barBeatLabel(p, t) };
                if (end - start >= 0.1) {
                  setNotePreview({ start, end, text: "新解说…" });
                }
              } else if (d.kind === "section-edge") {
                const start =
                  d.edge === "start"
                    ? Math.max(0, Math.min((d.secEnd ?? 0) - 0.2, t))
                    : (d.secStart ?? 0);
                const end =
                  d.edge === "end"
                    ? Math.min(
                        p.meta.durationSec,
                        Math.max((d.secStart ?? 0) + 0.2, t),
                      )
                    : (d.secEnd ?? 0);
                const snappedT = d.edge === "start" ? start : end;
                snapGuideRef.current = { t: snappedT, label: barBeatLabel(p, snappedT) };
                setSectionPreview({
                  id: d.id,
                  start,
                  end,
                  label: d.secLabel ?? "Verse",
                });
              } else if (d.kind === "section-move") {
                const dur = (d.secEnd ?? 0) - (d.secStart ?? 0);
                const delta = rawTime - d.t;
                const rawStart = Math.max(
                  0,
                  Math.min(p.meta.durationSec - dur, (d.secStart ?? 0) + delta),
                );
                const start = e.altKey ? rawStart : snapTime(p, rawStart, snap);
                const clampedStart = Math.max(
                  0,
                  Math.min(p.meta.durationSec - dur, start),
                );
                snapGuideRef.current = { t: clampedStart, label: barBeatLabel(p, clampedStart) };
                setSectionPreview({
                  id: d.id,
                  start: clampedStart,
                  end: clampedStart + dur,
                  label: d.secLabel ?? "Verse",
                });
              } else if (d.kind === "section-create") {
                const start = Math.min(d.t, t);
                const end = Math.max(d.t, t);
                snapGuideRef.current = { t, label: barBeatLabel(p, t) };
                if (end - start >= 0.1) {
                  setSectionPreview({ start, end, label: "Verse" });
                }
              } else if (d.kind === "cue") {
                const rawTime = time(e.clientX);
                let nextStart = Math.round(rawTime * 100) / 100;
                if (!e.altKey && p.grid.downbeats.length > 0) {
                  let best = p.grid.downbeats[0];
                  for (const db of p.grid.downbeats) {
                    if (Math.abs(db - rawTime) < Math.abs(best - rawTime))
                      best = db;
                  }
                  nextStart = Math.round(best * 1000) / 1000;
                }
                setCuePreview({ id: d.id!, start: nextStart });
                snapGuideRef.current = { t: nextStart, label: barBeatLabel(p, nextStart) };
              } else if (d.kind === "beat")
                setGridPreview(
                  dragBeat(
                    p.grid,
                    p.meta.durationSec,
                    d.beatIndex!,
                    time(e.clientX) - (d.grabOffset ?? 0),
                    d.beatMode!,
                  ),
                );
              else if (
                d.kind === "edge" &&
                Math.abs(e.clientX - d.startX!) >= 3
              ) {
                const chordSnap: Snap = snap === "Off" ? "Beat" : snap;
                const edgeT = e.altKey ? rawTime : snapTime(p, rawTime, chordSnap);
                setPreview(rollBoundary(d.snapshot!, d.id!, d.edge!, edgeT));
                snapGuideRef.current = { t: edgeT, label: barBeatLabel(p, edgeT) };
              }
              else if (d.kind === "select") selectionBox.current = [d.t, t];
              else if (d.kind === "loop" && t !== d.t)
                transport.loop = [Math.min(d.t, t), Math.max(d.t, t)];
            }}
            onPointerUp={pointerUp}
            onPointerCancel={() => {
              drag.current = null;
              setGridPreview(null);
              setPreview(null);
              setCuePreview(null);
              setKeyPreview(null);
              setSectionPreview(null);
              setNotePreview(null);
              snapGuideRef.current = null;
              selectionBox.current = null;
            }}
            onDoubleClick={(e) => {
              const raw = time(e.clientX);
              const t = snapTime(p, raw, snap),
                y = e.clientY - e.currentTarget.getBoundingClientRect().top;
              if (y < 24) {
                const sortedKeys = [...p.keyRegions].sort((a, b) => a.start - b.start);
                const nearKey = sortedKeys.find(
                  (kr) => Math.abs(x(kr.start) - x(raw)) <= 36,
                );
                const barSnap = snapTime(p, raw, "Bar");
                const targetStart = nearKey ? nearKey.start : barSnap;
                const popX = Math.max(
                  76,
                  Math.min(view.width - 240, x(targetStart)),
                );
                setEditingSection(null);
                setEditingNote(null);
                setEditingKey({
                  id: nearKey?.id,
                  start: targetStart,
                  text: nearKey
                    ? `${nearKey.tonic}${nearKey.mode === "minor" ? "m" : ""}`
                    : "",
                  x: popX,
                });
              } else if (y < 48) {
                const s = p.sections.find((s) => s.start <= raw && s.end >= raw);
                if (s) openSectionEditor(s.id);
                else createSectionAt(raw);
              } else if (y >= NOTE_BASE_Y) {
                const ann = noteAt(y, raw);
                if (ann) openNoteEditor(ann.id);
                else createNoteAt(raw, "custom");
              } else onInput("", t);
            }}
          >
            <canvas ref={base} />
            <canvas ref={content} />
            <canvas ref={head} />
            {editingKey && (
              <div
                data-timeline-popover
                className="absolute top-[26px] z-30 w-[232px] rounded-lg border border-border-strong bg-bg-1 p-2 shadow-popover"
                style={{ left: editingKey.x }}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-text-2">
                  <span>
                    {editingKey.id ? "编辑转调" : "新增转调"} ·{" "}
                    <span className="font-mono text-accent">
                      {barBeatLabel(p, editingKey.start)}
                    </span>
                  </span>
                </div>
                <input
                  autoFocus
                  aria-label="转调调性"
                  placeholder="如 Eb、Ab、Cm、F#m"
                  className="mb-2 h-7 w-full rounded-md border border-border-strong bg-bg-0 px-2 font-mono text-[12px] text-text-1 outline-none focus:border-accent"
                  value={editingKey.text}
                  onChange={(e) =>
                    setEditingKey((cur) =>
                      cur ? { ...cur, text: e.target.value } : null,
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const rawText = editingKey.text.trim();
                      if (!rawText && editingKey.id) {
                        edit((q) => {
                          if (q.keyRegions.length > 1) {
                            q.keyRegions = q.keyRegions.filter(
                              (k) => k.id !== editingKey.id,
                            );
                          }
                        });
                        setEditingKey(null);
                        return;
                      }
                      const parsed = parseKeyInput(rawText);
                      if (!parsed) return;
                      edit((q) => {
                        if (editingKey.id) {
                          const target = q.keyRegions.find(
                            (k) => k.id === editingKey.id,
                          );
                          if (target) {
                            target.tonic = parsed.tonic;
                            target.mode = parsed.mode;
                          }
                        } else {
                          const existing = q.keyRegions.find(
                            (k) => Math.abs(k.start - editingKey.start) < 0.05,
                          );
                          if (existing) {
                            existing.tonic = parsed.tonic;
                            existing.mode = parsed.mode;
                          } else {
                            q.keyRegions.push({
                              id: crypto.randomUUID(),
                              start: editingKey.start,
                              tonic: parsed.tonic,
                              mode: parsed.mode,
                            });
                            q.keyRegions.sort((a, b) => a.start - b.start);
                          }
                        }
                      });
                      setEditingKey(null);
                    } else if (e.key === "Escape") {
                      setEditingKey(null);
                    }
                  }}
                />
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] text-text-3">
                    拖动调性可按拍微调
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-[11px] text-text-2 hover:bg-bg-2"
                      onClick={() => setEditingKey(null)}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={
                        editingKey.text.trim() !== "" &&
                        !parseKeyInput(editingKey.text)
                      }
                      className="rounded-md bg-accent px-2.5 py-1 text-[11px] font-medium text-white hover:brightness-110 disabled:opacity-40"
                      onClick={() => {
                        const rawText = editingKey.text.trim();
                        if (!rawText && editingKey.id) {
                          edit((q) => {
                            if (q.keyRegions.length > 1) {
                              q.keyRegions = q.keyRegions.filter(
                                (k) => k.id !== editingKey.id,
                              );
                            }
                          });
                          setEditingKey(null);
                          return;
                        }
                        const parsed = parseKeyInput(rawText);
                        if (!parsed) return;
                        edit((q) => {
                          if (editingKey.id) {
                            const target = q.keyRegions.find(
                              (k) => k.id === editingKey.id,
                            );
                            if (target) {
                              target.tonic = parsed.tonic;
                              target.mode = parsed.mode;
                            }
                          } else {
                            q.keyRegions.push({
                              id: crypto.randomUUID(),
                              start: editingKey.start,
                              tonic: parsed.tonic,
                              mode: parsed.mode,
                            });
                            q.keyRegions.sort((a, b) => a.start - b.start);
                          }
                        });
                        setEditingKey(null);
                      }}
                    >
                      确定
                    </button>
                  </div>
                </div>
              </div>
            )}
            {editingSection && (
              <div
                data-timeline-popover
                className="absolute top-[48px] z-30 w-[238px] rounded-lg border border-border-strong bg-bg-1 p-2 shadow-popover"
                style={{ left: editingSection.x }}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-text-2">
                  <span>编辑段落名称</span>
                </div>
                <input
                  autoFocus
                  value={editingSection.label}
                  onChange={(e) =>
                    setEditingSection({
                      ...editingSection,
                      label: e.target.value,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      const label = editingSection.label.trim();
                      if (label) {
                        const id = editingSection.id;
                        edit((q) => {
                          const target = q.sections.find((s) => s.id === id);
                          if (target) target.label = label;
                        });
                      }
                      setEditingSection(null);
                    } else if (e.key === "Escape") {
                      setEditingSection(null);
                    }
                  }}
                  className="mb-1.5 h-7 w-full rounded-md border border-border bg-bg-0 px-2 text-[12px] text-text-1 focus:border-accent focus:outline-none"
                />
                <div className="mb-1.5 flex flex-wrap gap-1">
                  {["Intro", "Verse", "Pre-Chorus", "Chorus", "Bridge", "Outro"].map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          const id = editingSection.id;
                          edit((q) => {
                            const target = q.sections.find((s) => s.id === id);
                            if (target) target.label = preset;
                          });
                          setEditingSection(null);
                        }}
                        className="rounded border border-border bg-bg-2/70 px-1.5 py-0.5 text-[10.5px] text-text-2 transition hover:border-accent hover:text-text-1"
                      >
                        {preset}
                      </button>
                    ),
                  )}
                </div>
                <div className="flex justify-end gap-1">
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => setEditingSection(null)}
                  >
                    取消
                  </Button>
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      const label = editingSection.label.trim();
                      if (label) {
                        const id = editingSection.id;
                        edit((q) => {
                          const target = q.sections.find((s) => s.id === id);
                          if (target) target.label = label;
                        });
                      }
                      setEditingSection(null);
                    }}
                  >
                    确定
                  </Button>
                </div>
              </div>
            )}
            {editingNote && (
              <div
                data-timeline-popover
                className="absolute bottom-[28px] z-30 w-[280px] rounded-lg border border-border-strong bg-bg-1 p-2.5 shadow-popover"
                style={{ left: editingNote.x }}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-text-2">
                  <div className="flex rounded-md border border-border bg-bg-0 p-0.5">
                    {(["custom", "overview"] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          setNoteKind(editingNote.id, k);
                          setEditingNote({ ...editingNote, kind: k });
                        }}
                        className={cn(
                          "flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition",
                          editingNote.kind === k ? "bg-bg-2 text-text-1" : "text-text-3 hover:text-text-2",
                        )}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: NOTE_COLORS[k] }} />
                        {NOTE_KIND_LABEL[k]}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  autoFocus
                  rows={3}
                  maxLength={220}
                  placeholder={editingNote.kind === "overview" ? "整页提示，例如调性色彩、段落结构（Enter 确认）…" : "输入和声解说（Enter 确认 · Shift+Enter 换行）…"}
                  value={editingNote.text}
                  onChange={(e) =>
                    setEditingNote({ ...editingNote, text: e.target.value })
                  }
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      const text = editingNote.text.trim();
                      const id = editingNote.id;
                      edit((q) => {
                        if (!text) {
                          q.annotations = q.annotations.filter((a) => a.id !== id);
                        } else {
                          const target = q.annotations.find((a) => a.id === id);
                          if (target) {
                            target.text = text;
                            delete target.targetChordId;
                          }
                        }
                      });
                      setEditingNote(null);
                    } else if (e.key === "Escape") {
                      const id = editingNote.id;
                      edit((q) => {
                        const target = q.annotations.find((a) => a.id === id);
                        if (target && !target.text.trim()) {
                          q.annotations = q.annotations.filter((a) => a.id !== id);
                        }
                      });
                      setEditingNote(null);
                    }
                  }}
                  className="mb-1.5 w-full resize-none rounded-md border border-border bg-bg-0 p-2 text-[12px] leading-relaxed text-text-1 focus:border-accent focus:outline-none"
                />
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-text-3">
                    {editingNote.text.length}/220
                  </span>
                  <div className="flex gap-1">
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        const id = editingNote.id;
                        edit((q) => {
                          const target = q.annotations.find((a) => a.id === id);
                          if (target && !target.text.trim()) {
                            q.annotations = q.annotations.filter(
                              (a) => a.id !== id,
                            );
                          }
                        });
                        setEditingNote(null);
                      }}
                    >
                      取消
                    </Button>
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() => {
                        const text = editingNote.text.trim();
                        const id = editingNote.id;
                        edit((q) => {
                          if (!text) {
                            q.annotations = q.annotations.filter(
                              (a) => a.id !== id,
                            );
                          } else {
                            const target = q.annotations.find(
                              (a) => a.id === id,
                            );
                            if (target) {
                              target.text = text;
                              delete target.targetChordId;
                            }
                          }
                        });
                        setEditingNote(null);
                      }}
                    >
                      确定
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            onCloseAutoFocus={(e) => e.preventDefault()}
            className="menu z-50 min-w-[164px] rounded-lg border border-border-strong bg-bg-1 p-1 shadow-popover">
            {contextItems().map((item, i) =>
              item === "-" ? (
                <ContextMenu.Separator key={i} className="mx-1 my-1 h-px bg-border" />
              ) : (
                <ContextMenu.Item
                  key={item.label}
                  onSelect={item.run}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-[12px] outline-none transition",
                    item.danger
                      ? "text-red-400 data-[highlighted]:bg-red-500/15"
                      : "text-text-1 data-[highlighted]:bg-bg-2",
                  )}
                >
                  {item.dot && (
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: item.dot }} />
                  )}
                  {item.label}
                </ContextMenu.Item>
              ),
            )}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>

      {/* Resizable Bottom Area: Large Crystal-Clear Score + Compact Chord List */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {hasScore ? (
          <Group orientation="vertical" className="h-full w-full">
            <Panel defaultSize="54%" minSize="26%">
              <EditorScore project={p} onSeek={seekAndReveal} />
            </Panel>
            <Separator className="h-[3px] bg-border" />
            <Panel defaultSize="46%" minSize="22%">
              {chordListSection}
            </Panel>
          </Group>
        ) : (
          chordListSection
        )}
      </div>
    </div>
  );
}

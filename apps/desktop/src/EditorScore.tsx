import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Music, SlidersHorizontal } from "lucide-react";
import { ScoreRow } from "@harmony/ui";
import { barAtTime, type Project } from "@harmony/core";
import { useStore } from "./store";
import { transport } from "./audio";
import { Button, Input, Select } from "./components/ui";
import { cn } from "./lib/cn";

export const EditorScore = React.memo(function EditorScore({
  project,
  onSeek,
}: {
  project: Project;
  onSeek: (time: number) => void;
}) {
  const edit = useStore((s) => s.edit);
  const [syncOpen, setSyncOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const cues = [...project.videoSettings.scoreCues].sort(
    (a, b) => a.start - b.start,
  );
  const [cueId, setCueId] = useState("");
  const [dragging, setDragging] = useState<{
    id: string;
    start: number;
    label: string;
  } | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const lastCueRef = useRef("");
  const lastTimeRef = useRef(-1);

  const duration = Math.max(0.1, project.meta.durationSec);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const t = transport.time;
      if (t !== lastTimeRef.current) {
        lastTimeRef.current = t;
        if (playheadRef.current) {
          playheadRef.current.style.left = `${Math.min(100, (t / duration) * 100)}%`;
        }
        const nextId =
          [...cues].reverse().find((c) => c.start <= t + 0.025)?.id ??
          cues[0]?.id ??
          "";
        if (nextId !== lastCueRef.current) {
          lastCueRef.current = nextId;
          setCueId(nextId);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [project.id, project.videoSettings.scoreCues, duration]);

  const index = Math.max(
    0,
    cues.findIndex((c) => c.id === cueId),
  );
  const cue = cues[index],
    sheet = project.videoSettings.scoreSheets.find(
      (s) => s.id === cue?.sheetId,
    );
  if (!cue || !sheet) return null;

  const downbeats = project.grid.downbeats;

  function nearestDownbeat(rawTime: number): { time: number; bar: number } {
    if (!downbeats.length) return { time: rawTime, bar: 1 };
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < downbeats.length; i++) {
      const d = Math.abs(downbeats[i] - rawTime);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return { time: downbeats[bestIdx], bar: bestIdx + 1 };
  }

  function previewCueStartFromPointer(
    targetId: string,
    clientX: number,
    freeDrag: boolean,
  ) {
    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.995, (clientX - rect.left) / rect.width));
    const rawTime = ratio * duration;

    let nextStart: number;
    let label: string;
    if (freeDrag) {
      nextStart = Math.round(rawTime * 100) / 100;
      label = `自由微调 · ${nextStart.toFixed(2)}s`;
    } else {
      const snapped = nearestDownbeat(rawTime);
      nextStart = Math.round(snapped.time * 1000) / 1000;
      label = `第 ${snapped.bar} 小节 · ${nextStart.toFixed(2)}s`;
    }

    // Update lightweight local state only during drag (zero Zod validation per frame!)
    setDragging({ id: targetId, start: nextStart, label });
  }

  function commitDrag() {
    if (!dragging) return;
    const { id, start } = dragging;
    setDragging(null);
    edit((p) => {
      const target = p.videoSettings.scoreCues.find((c) => c.id === id);
      if (target) {
        target.start = start;
        target.timingSource = "manual";
      }
    });
  }

  return (
    <section
      className="editor-score flex h-full min-h-0 flex-col bg-bg-1"
      aria-label="当前乐谱"
    >
      {/* Compact Editorial Score Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border bg-bg-1 px-3.5 text-[13.5px]">
        <div className="flex items-center gap-2.5">
          <Music className="h-4 w-4 text-accent" />
          <strong className="font-serif text-[15px] font-semibold text-text-1">
            当前谱行
          </strong>
          <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[12.5px] font-semibold text-accent">
            {index + 1} / {cues.length}
          </span>
          {dragging ? (
            <span className="rounded-md bg-accent px-2 py-0.5 font-mono text-[12px] font-medium text-white shadow-sm">
              {dragging.label}
            </span>
          ) : (
            <span className="hidden text-[12px] text-text-3 md:inline">
              点击跳转 · 拖动边缘按小节对齐（按住 ⌥ 自由微调）
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            active={syncOpen}
            onClick={() => {
              setSyncOpen(!syncOpen);
              setEditingId(cue.id);
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            调整同步
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="上一谱行"
            disabled={index === 0}
            onClick={() =>
              onSeek(cues[index - 1].start + 1 / project.videoSettings.fps)
            }
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            上一行
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="下一谱行"
            disabled={index === cues.length - 1}
            onClick={() =>
              onSeek(cues[index + 1].start + 1 / project.videoSettings.fps)
            }
          >
            下一行
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Interactive Bar-Snapped Score Page-Turn Timeline (乐谱翻页时间轴) */}
      <div
        ref={railRef}
        aria-label="乐谱翻页时间轴"
        className="relative h-8 w-full shrink-0 select-none border-b border-border bg-bg-2/75"
      >
        {/* Subtle bar-line tick marks across the rail */}
        {downbeats.map((db, idx) => (
          <div
            key={idx}
            style={{ left: `${(db / duration) * 100}%` }}
            className="pointer-events-none absolute inset-y-0 w-px bg-border-strong/45"
          />
        ))}

        {cues.map((c, i) => {
          const effStart = dragging?.id === c.id ? dragging.start : c.start;
          const nextCue = cues[i + 1];
          const nextStart = nextCue
            ? dragging?.id === nextCue.id
              ? dragging.start
              : nextCue.start
            : duration;
          const leftPct = (effStart / duration) * 100;
          const widthPct = Math.max(0.6, ((nextStart - effStart) / duration) * 100);
          const isCurrent = c.id === cue.id;
          const startBar = barAtTime(project, effStart);
          return (
            <div
              key={c.id}
              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
              className={cn(
                "absolute inset-y-0.5 flex items-center overflow-hidden rounded-[5px] border font-mono text-[12px] transition-colors",
                isCurrent
                  ? "z-10 border-accent bg-accent-soft font-semibold text-accent shadow-sm"
                  : "border-border bg-bg-1/85 text-text-2 hover:bg-bg-1 hover:text-text-1",
              )}
              title={`第 ${i + 1} 行 · 第 ${startBar} 小节 (${effStart.toFixed(2)}s — ${nextStart.toFixed(2)}s)`}
            >
              {/* Draggable left boundary handle (snaps to bar downbeats by default; hold Option/Alt for free drag) */}
              {i > 0 && (
                <div
                  role="slider"
                  aria-label={`拖动调整第 ${i + 1} 行切入时间`}
                  aria-valuenow={effStart}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    previewCueStartFromPointer(c.id, e.clientX, e.altKey);
                  }}
                  onPointerMove={(e) => {
                    if (dragging?.id === c.id) {
                      previewCueStartFromPointer(c.id, e.clientX, e.altKey);
                    }
                  }}
                  onPointerUp={commitDrag}
                  onPointerCancel={() => setDragging(null)}
                  className="absolute inset-y-0 left-0 z-20 w-2.5 cursor-ew-resize hover:bg-accent/55"
                />
              )}
              <button
                type="button"
                onClick={() => onSeek(effStart + 1 / project.videoSettings.fps)}
                className="flex h-full w-full items-center justify-center truncate px-1 text-center"
              >
                {i + 1}
              </button>
            </div>
          );
        })}

        {/* Live Terracotta Playhead (DOM-ref driven, zero React re-renders) */}
        <div
          ref={playheadRef}
          className="pointer-events-none absolute inset-y-0 z-30 w-[2px] bg-accent shadow-[0_0_6px_var(--accent)]"
          style={{ left: `${Math.min(100, (transport.time / duration) * 100)}%` }}
        />
      </div>

      {syncOpen && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-bg-2/50 px-3.5 py-2 text-[13px]">
          <Select
            compact
            aria-label="要同步的谱行"
            value={editingId || cue.id}
            onChange={(e) => setEditingId(e.target.value)}
          >
            {cues.map((c, i) => (
              <option key={c.id} value={c.id}>
                第 {i + 1} 行
              </option>
            ))}
          </Select>
          <label className="inline-flex items-center gap-1.5 text-text-2">
            <span>开始秒数</span>
            <Input
              compact
              aria-label="编辑谱行开始秒数"
              type="number"
              min="0"
              max={project.meta.durationSec}
              step="0.1"
              className="w-24 font-mono"
              value={(cues.find((c) => c.id === editingId) ?? cue).start}
              onChange={(e) => {
                const start = e.target.valueAsNumber;
                if (
                  Number.isFinite(start) &&
                  start >= 0 &&
                  start < project.meta.durationSec
                )
                  edit((p) => {
                    p.videoSettings.scoreCues.find(
                      (c) => c.id === (editingId || cue.id),
                    )!.start = start;
                    p.videoSettings.scoreCues.find(
                      (c) => c.id === (editingId || cue.id),
                    )!.timingSource = "manual";
                  });
              }}
            />
          </label>
          <Button
            variant="default"
            size="sm"
            onClick={() =>
              edit((p) => {
                p.videoSettings.scoreCues.find(
                  (c) => c.id === (editingId || cue.id),
                )!.timingSource = "manual";
                p.videoSettings.scoreCues.find(
                  (c) => c.id === (editingId || cue.id),
                )!.start = Math.min(
                  transport.time,
                  project.meta.durationSec - 0.001,
                );
              })
            }
          >
            此行从播放位置开始
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              onSeek((cues.find((c) => c.id === editingId) ?? cue).start)
            }
          >
            定位此行
          </Button>
        </div>
      )}

      {/* Uniform-scale, brace-aligned Score Preview (compactVertical eliminates symmetric dead space while locking brace X/Y across all rows!) */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#FCF9F4] px-1 py-0.5 dark:bg-[#1E1A17]">
        <ScoreRow
          compactVertical
          settings={project.videoSettings}
          cue={cue}
          data-editor-score-cue={cue.id}
          className="score-sheet-svg h-full w-full"
        />
      </div>
    </section>
  );
});

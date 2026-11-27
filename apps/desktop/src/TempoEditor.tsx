import React, { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { barAtTime, gridBpmAt, setBarTempo, type Project } from "@harmony/core";
import { useStore } from "./store";
import { transport } from "./audio";
import { Button, Input } from "./components/ui";

export function TempoReadout({
  project,
  getTime,
}: {
  project: Project;
  getTime: () => number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    let lastText = "";
    const tick = () => {
      const next = gridBpmAt(project, getTime()).toFixed(1);
      if (ref.current && next !== lastText) {
        lastText = next;
        ref.current.textContent = next;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [project, getTime]);
  return <span ref={ref} aria-label="当前位置网格 BPM" />;
}

export function TempoEditor() {
  const { project: p, edit } = useStore();
  const [first, setFirst] = useState(1),
    [last, setLast] = useState(1),
    [bpm, setBpm] = useState(120),
    [error, setError] = useState("");
  if (!p) return null;
  return (
    <details className="key-editor tempo-editor group rounded-lg border border-border bg-bg-0/50">
      <summary className="flex cursor-pointer list-none items-center justify-between px-2.5 py-2 text-[11.5px] font-medium text-text-2 transition hover:text-text-1">
        <span className="flex items-center gap-1.5">
          <ChevronRight className="h-3.5 w-3.5 text-text-3 transition-transform group-open:rotate-90" />
          区间速度
        </span>
        <strong className="rounded bg-bg-2 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text-1">
          BPM
        </strong>
      </summary>
      <div className="space-y-2.5 border-t border-border/70 p-2.5">
        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>开始小节</span>
            <Input
              compact
              aria-label="速度开始小节"
              type="number"
              min="1"
              value={first}
              onChange={(e) => setFirst(e.target.valueAsNumber)}
              className="font-mono"
            />
          </label>
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>结束小节</span>
            <Input
              compact
              aria-label="速度结束小节"
              type="number"
              min={first}
              value={last}
              onChange={(e) => setLast(e.target.valueAsNumber)}
              className="font-mono"
            />
          </label>
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>BPM</span>
            <Input
              compact
              aria-label="区间 BPM"
              type="number"
              min="20"
              max="300"
              step="0.1"
              value={bpm}
              onChange={(e) => setBpm(e.target.valueAsNumber)}
              className="font-mono"
            />
          </label>
        </div>

        <div className="key-actions grid grid-cols-2 gap-1.5">
          <Button
            variant="default"
            size="xs"
            onClick={() => {
              const bar = barAtTime(p, transport.time);
              setFirst(bar);
              setLast(bar);
              setBpm(Number(gridBpmAt(p, transport.time).toFixed(1)));
            }}
          >
            取当前小节
          </Button>
          <Button
            variant="primary"
            size="xs"
            onClick={() => {
              if (
                !Number.isInteger(first) ||
                !Number.isInteger(last) ||
                first < 1 ||
                last < first ||
                last > p.grid.downbeats.length ||
                !Number.isFinite(bpm) ||
                bpm < 20 ||
                bpm > 300
              ) {
                setError("请输入有效的小节范围和 20–300 BPM");
                return;
              }
              edit((q) => setBarTempo(q, first, last, bpm));
              setError("");
            }}
          >
            应用区间速度
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-[11px] text-red-400">
            {error}
          </p>
        )}
        <p className="text-[10.5px] leading-relaxed text-text-3">
          包含结束小节。固定首拍，区间内均匀排拍，后续拍点整体平移；音频速度不变。
        </p>
      </div>
    </details>
  );
}

import React, { useEffect, useState } from "react";
import { ChevronRight, Trash2 } from "lucide-react";
import { keyAt, setKeyRegion, type KeyRegion } from "@harmony/core";
import { useStore } from "./store";
import { transport, timecode } from "./audio";
import { Button, Input, Select } from "./components/ui";

const tonics = [
  "C",
  "C#",
  "Db",
  "D",
  "D#",
  "Eb",
  "E",
  "F",
  "F#",
  "Gb",
  "G",
  "G#",
  "Ab",
  "A",
  "A#",
  "Bb",
  "B",
  "Cb",
];

export function KeyEditor({
  time,
  onSeek,
}: {
  time: number;
  onSeek: (t: number) => void;
}) {
  const { project, edit } = useStore();
  const key = project ? keyAt(project, time) : null;
  const [start, setStart] = useState(0);
  const [tonic, setTonic] = useState("C");
  const [mode, setMode] = useState<KeyRegion["mode"]>("major");
  const [error, setError] = useState("");
  useEffect(() => {
    if (key) {
      setStart(key.start);
      setTonic(key.tonic);
      setMode(key.mode);
      setError("");
    }
  }, [key?.id, key?.start, key?.tonic, key?.mode]);
  if (!project || !key) return null;
  return (
    <details className="key-editor tonality-editor group rounded-lg border border-border bg-bg-0/50">
      <summary className="flex cursor-pointer list-none items-center justify-between px-2.5 py-2 text-[11.5px] font-medium text-text-2 transition hover:text-text-1">
        <span className="flex items-center gap-1.5">
          <ChevronRight className="h-3.5 w-3.5 text-text-3 transition-transform group-open:rotate-90" />
          调性与转调
        </span>
        <strong className="rounded bg-bg-2 px-1.5 py-0.5 text-[11px] font-semibold text-text-1">
          {key.tonic} {key.mode === "minor" ? "小调" : "大调"}
        </strong>
      </summary>
      <div className="space-y-2.5 border-t border-border/70 p-2.5">
        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>从第几秒</span>
            <Input
              compact
              aria-label="转调开始秒数"
              type="number"
              min="0"
              max={project.meta.durationSec}
              step="0.01"
              value={start}
              onChange={(e) => setStart(e.target.valueAsNumber)}
              className="font-mono"
            />
          </label>
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>主音</span>
            <Select
              compact
              aria-label="Key tonic"
              value={tonic}
              onChange={(e) => setTonic(e.target.value)}
              wrapperClassName="w-full"
            >
              {tonics.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </label>
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>调式</span>
            <Select
              compact
              aria-label="Key mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as KeyRegion["mode"])}
              wrapperClassName="w-full"
            >
              <option value="major">大调</option>
              <option value="minor">小调</option>
            </Select>
          </label>
        </div>

        <div className="key-actions grid grid-cols-2 gap-1.5">
          <Button
            variant="default"
            size="xs"
            onClick={() => setStart(Number(transport.time.toFixed(3)))}
          >
            取播放位置
          </Button>
          <Button
            variant="primary"
            size="xs"
            onClick={() => {
              if (
                !Number.isFinite(start) ||
                start < 0 ||
                start >= project.meta.durationSec
              ) {
                setError("请输入音频范围内的时间");
                return;
              }
              edit((q) => setKeyRegion(q, start, tonic, mode));
              setError("");
            }}
          >
            应用调性
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-[11px] text-red-400">
            {error}
          </p>
        )}
        <p className="text-[10.5px] leading-relaxed text-text-3">
          生效至下一处转调；同步等音拼写、级数与功能。
        </p>

        <div className="space-y-1">
          {project.keyRegions.map((k) => (
            <div key={k.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setStart(k.start);
                  setTonic(k.tonic);
                  setMode(k.mode);
                  onSeek(k.start);
                }}
                className="flex-1 rounded bg-bg-1 px-2 py-1 text-left font-mono text-[11px] text-text-2 transition hover:bg-bg-2 hover:text-text-1"
              >
                {timecode(k.start)} · {k.tonic}{" "}
                {k.mode === "minor" ? "小调" : "大调"}
              </button>
              {k.start > 0 && (
                <button
                  type="button"
                  aria-label={`删除 ${timecode(k.start)} 转调`}
                  onClick={() =>
                    edit((q) => {
                      const previous = keyAt(q, k.start - 0.000001);
                      setKeyRegion(q, k.start, previous.tonic, previous.mode);
                      q.keyRegions = q.keyRegions.filter(
                        (region) => region.id !== k.id,
                      );
                    })
                  }
                  className="flex h-6 w-6 items-center justify-center rounded text-text-3 hover:bg-red-500/15 hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

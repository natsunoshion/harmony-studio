import React, { useState } from "react";
import { ChevronRight, Trash2 } from "lucide-react";
import {
  barAtTime,
  meterAt,
  meterRegions,
  rebuildMeterGrid,
  setMeter,
  syncAutomaticScoreCues,
} from "@harmony/core";
import { useStore } from "./store";
import { transport } from "./audio";
import { Button, Input, Select } from "./components/ui";

export function MeterEditor({
  time,
  onSeek,
}: {
  time: number;
  onSeek: (t: number) => void;
}) {
  const { project: p, edit } = useStore();
  const [bar, setBar] = useState(1),
    [numerator, setNumerator] = useState(4),
    [error, setError] = useState("");
  if (!p) return null;
  const meter = meterAt(p, time);
  return (
    <details className="key-editor meter-editor group rounded-lg border border-border bg-bg-0/50">
      <summary className="flex cursor-pointer list-none items-center justify-between px-2.5 py-2 text-[11.5px] font-medium text-text-2 transition hover:text-text-1">
        <span className="flex items-center gap-1.5">
          <ChevronRight className="h-3.5 w-3.5 text-text-3 transition-transform group-open:rotate-90" />
          拍号与变拍
        </span>
        <strong className="rounded bg-bg-2 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text-1">
          {meter.numerator}/{meter.denominator}
        </strong>
      </summary>
      <div className="space-y-2.5 border-t border-border/70 p-2.5">
        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>从第几小节</span>
            <Input
              compact
              aria-label="变拍开始小节"
              type="number"
              min="1"
              max={p.grid.downbeats.length}
              value={bar}
              onChange={(e) => setBar(e.target.valueAsNumber)}
              className="font-mono"
            />
          </label>
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>每小节拍数</span>
            <Input
              compact
              aria-label="每小节拍数"
              type="number"
              min="1"
              max="16"
              value={numerator}
              onChange={(e) => setNumerator(e.target.valueAsNumber)}
              className="font-mono"
            />
          </label>
          <label className="space-y-1 text-[10.5px] text-text-3">
            <span>单位</span>
            <Select
              compact
              aria-label="拍号分母"
              value="4"
              onChange={() => {}}
              wrapperClassName="w-full"
            >
              <option value="4">四分音符</option>
            </Select>
          </label>
        </div>

        <div className="key-actions grid grid-cols-2 gap-1.5">
          <Button
            variant="default"
            size="xs"
            onClick={() => {
              setBar(barAtTime(p, transport.time));
              setNumerator(meterAt(p, transport.time).numerator);
            }}
          >
            取当前小节
          </Button>
          <Button
            variant="primary"
            size="xs"
            onClick={() => {
              if (
                !Number.isInteger(bar) ||
                bar < 1 ||
                bar > p.grid.downbeats.length ||
                !Number.isInteger(numerator) ||
                numerator < 1 ||
                numerator > 16
              ) {
                setError("请输入有效的小节和拍数");
                return;
              }
              edit((q) => setMeter(q, bar, numerator));
              setError("");
            }}
          >
            应用拍号
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-[11px] text-red-400">
            {error}
          </p>
        )}
        <p className="text-[10.5px] leading-relaxed text-text-3">
          更新小节网格与自动翻行，保留手动同步。
        </p>

        <div className="space-y-1">
          {meterRegions(p).map((m) => (
            <div key={m.bar} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setBar(m.bar);
                  setNumerator(m.numerator);
                  onSeek(p.grid.downbeats[m.bar - 1] ?? 0);
                }}
                className="flex-1 rounded bg-bg-1 px-2 py-1 text-left font-mono text-[11px] text-text-2 transition hover:bg-bg-2 hover:text-text-1"
              >
                第 {m.bar} 小节 · {m.numerator}/{m.denominator}
              </button>
              {m.bar > 1 && (
                <button
                  type="button"
                  aria-label={`删除第${m.bar}小节变拍`}
                  onClick={() =>
                    edit((q) => {
                      q.grid.meterRegions = meterRegions(q).filter(
                        (r) => r.bar !== m.bar,
                      );
                      rebuildMeterGrid(q);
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

        {!!p.gridHistory?.length && (
          <details className="rounded border border-border/60 bg-bg-1/50 px-2 py-1.5 text-[11px]">
            <summary className="cursor-pointer text-text-3 hover:text-text-1">
              节拍历史（{p.gridHistory.length}）
            </summary>
            <div className="mt-1.5 space-y-1">
              {[...p.gridHistory].reverse().map((item, i) => (
                <button
                  key={item.savedAt + String(i)}
                  type="button"
                  onClick={() =>
                    edit((q) => {
                      q.grid = structuredClone(item.grid);
                      syncAutomaticScoreCues(q);
                    })
                  }
                  className="block w-full rounded px-2 py-1 text-left text-[10.5px] text-text-2 hover:bg-bg-2 hover:text-text-1"
                >
                  恢复 {new Date(item.savedAt).toLocaleTimeString()} ·{" "}
                  {item.grid.beats.length} 拍
                </button>
              ))}
            </div>
          </details>
        )}
      </div>
    </details>
  );
}

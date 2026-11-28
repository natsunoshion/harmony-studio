import React, { useState, useEffect, useRef } from "react";
import { Switch, Tab, Tabs } from "@heroui/react";
import {
  Download,
  FileMusic,
  Image as ImageIcon,
  Plus,
  Trash2,
  Crosshair,
  Upload,
} from "lucide-react";
import { barBeatLabel, type Project } from "@harmony/core";
import { useStore } from "./store";
import { API } from "./api";
import { Button, Input, Select } from "./components/ui";
import { cn } from "./lib/cn";

async function imageData(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error("请选择 PNG、JPEG 或 WebP 图片");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 2600 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return {
    image: canvas.toDataURL("image/png"),
    aspect: canvas.width / canvas.height,
  };
}

function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function StandardSettings({
  project,
  onSeek,
  getTime,
  currentCueId,
}: {
  project: Project;
  onSeek: (time: number) => void;
  getTime: () => number;
  currentCueId: string;
}) {
  const edit = useStore((s) => s.edit),
    settings = project.videoSettings;
  const [panel, setPanel] = useState<"score" | "assets">("score");
  const [focusedCue, setFocusedCue] = useState("");
  const tableWrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = tableWrap.current;
    if (panel !== "score" || !wrap) return;
    if (
      wrap.contains(document.activeElement) &&
      document.activeElement?.tagName === "INPUT"
    )
      return;
    const row = wrap.querySelector<HTMLTableRowElement>(
      `tr[data-cue-id="${currentCueId}"]`,
    );
    if (!row) return;
    const box = wrap.getBoundingClientRect(),
      r = row.getBoundingClientRect();
    if (r.top < box.top + 38) wrap.scrollTop -= box.top + 38 - r.top;
    else if (r.bottom > box.bottom) wrap.scrollTop += r.bottom - box.bottom;
  }, [currentCueId, panel]);

  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  async function cover(file?: File) {
    if (!file) return;
    try {
      const data = await imageData(file);
      edit((p) => {
        p.videoSettings.coverImage = data.image;
      });
    } catch (e) {
      setError(String(e));
    }
  }

  async function score(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      if (file.name.toLowerCase().endsWith(".pdf")) {
        const form = new FormData();
        form.append("file", file);
        const response = await fetch(`${API}/projects/${project.id}/score`, {
          method: "POST",
          body: form,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail);
        let bar = 0;
        const beats = project.grid.downbeats;
        const cues = result.segments.map(
          (
            segment: {
              sheetId: string;
              top: number;
              bottom: number;
              bars: number;
              anchorX?: number;
              anchorY?: number;
              left: number;
              right: number;
            },
            i: number,
          ) => {
            const start =
              i === 0
                ? 0
                : (beats[bar] ??
                  (bar * project.grid.beatsPerBar * 60) / project.grid.bpm);
            const startBar = bar + 1;
            bar += segment.bars;
            return {
              id: crypto.randomUUID(),
              startBar,
              timingSource: "auto" as const,
              sheetId: segment.sheetId,
              start,
              anchorX: segment.anchorX,
              anchorY: segment.anchorY,
              left: segment.left,
              right: segment.right,
              top: segment.top,
              bottom: segment.bottom,
            };
          },
        );
        edit((p) => {
          const oldSheets = p.videoSettings.scoreSheets;
          const oldCues = [...p.videoSettings.scoreCues].sort(
            (a, b) => a.start - b.start,
          );
          p.videoSettings.scoreSheets = result.sheets;
          // If replacing a PDF with identical page & system count, preserve all hand-tuned cue start times!
          if (
            oldSheets.length === result.sheets.length &&
            oldCues.length === cues.length &&
            oldCues.length > 0
          ) {
            p.videoSettings.scoreCues = cues.map((nextCue: typeof cues[number], i: number) => ({
              ...nextCue,
              id: oldCues[i].id,
              start: oldCues[i].start,
              timingSource: oldCues[i].timingSource,
              startBar: oldCues[i].startBar,
            }));
          } else {
            p.videoSettings.scoreCues = cues;
          }
        });
      } else {
        const data = await imageData(file),
          id = crypto.randomUUID();
        edit((p) => {
          p.videoSettings.scoreSheets.push({ id, ...data });
          p.videoSettings.scoreCues.push({
            id: crypto.randomUUID(),
            sheetId: id,
            start: settings.scoreCues.length
              ? Math.min(
                  project.meta.durationSec - 0.1,
                  (settings.scoreCues.at(-1)?.start ?? 0) + 8,
                )
              : 0,
            left: 0,
            right: 100,
            top: 0,
            bottom: 100,
          });
        });
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function locate(start: number) {
    onSeek(
      Math.min(
        project.meta.durationSec - 1 / settings.fps,
        Math.max(0, start + 1 / settings.fps),
      ),
    );
  }

  function addCue() {
    const rawTime = Math.min(
      project.meta.durationSec - 0.1,
      Math.max(0, getTime()),
    );
    const time = Math.round(rawTime * 100) / 100;
    const previous =
      [...settings.scoreCues]
        .sort((a, b) => a.start - b.start)
        .reverse()
        .find((c) => c.start <= time) ?? settings.scoreCues[0];
    const sheet = settings.scoreSheets[0];
    if (!sheet) return;
    const id = crypto.randomUUID();
    edit((p) => {
      p.videoSettings.scoreCues.push(
        previous
          ? {
              ...previous,
              id,
              start: time,
              timingSource: "manual",
              startBar: undefined,
            }
          : {
              id,
              start: time,
              timingSource: "manual",
              sheetId: sheet.id,
              left: 0,
              right: 100,
              top: 0,
              bottom: 100,
            },
      );
    });
    setFocusedCue(id);
    locate(time);
  }

  const tabs = [
    ["score", "乐谱翻行", FileMusic],
    ["assets", "封面与出处", ImageIcon],
  ] as const;

  return (
    <section className="standard-settings flex h-full min-h-0 flex-col bg-bg-1 text-text-1">
      {/* Dock Tab Bar (HeroUI Animated Tabs) */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-bg-1 px-3">
        <Tabs
          size="sm"
          radius="md"
          color="primary"
          variant="light"
          aria-label="内容编辑"
          selectedKey={panel}
          onSelectionChange={(k) => {
            setPanel(k as "score" | "assets");
          }}
          classNames={{
            tabList: "gap-1 p-0",
            tab: "h-7 px-2.5 text-[11.5px]",
          }}
        >
          {tabs.map(([value, label, Icon]) => (
            <Tab
              key={value}
              title={
                <span className="inline-flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </span>
              }
            />
          ))}
        </Tabs>

        {panel === "score" && (
          <div className="flex items-center gap-2.5">
            <span className="hidden text-[11px] text-text-3 sm:inline">
              翻行时间请在「Edit · 谱行轨道」拖动对齐，此处拖动滑块实时微调裁切
            </span>
            <Button
              variant="subtle"
              size="xs"
              disabled={!settings.scoreSheets.length}
              onClick={addCue}
            >
              ＋ 在播放位置新增
            </Button>
          </div>
        )}
      </div>

      {/* Assets Tab */}
      {panel === "assets" && (
        <div className="flex-1 overflow-y-auto p-3.5">
          <div className="grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] font-medium text-text-2">
                曲目出处
              </span>
              <Input
                aria-label="曲目出处"
                value={settings.sourceLabel}
                maxLength={160}
                placeholder="游戏名 — OST"
                onChange={(e) =>
                  edit((p) => {
                    p.videoSettings.sourceLabel = e.target.value;
                  })
                }
              />
            </label>

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-text-2">
                封面图片
              </span>
              <div className="flex items-center gap-2">
                <label className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-border-strong bg-bg-0/60 px-2.5 text-[11.5px] text-text-2 transition hover:border-accent hover:text-text-1">
                  <Upload className="h-3.5 w-3.5" />
                  <span>选择封面图片</span>
                  <input
                    aria-label="导入封面"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void cover(e.target.files?.[0])}
                  />
                </label>
                {settings.coverImage && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      title="下载当前封面原图"
                      onClick={() => {
                        const ext = settings.coverImage!.startsWith(
                          "data:image/jpeg",
                        )
                          ? "jpg"
                          : settings.coverImage!.startsWith("data:image/webp")
                            ? "webp"
                            : "png";
                        downloadDataUrl(
                          settings.coverImage!,
                          `${project.meta.title || "cover"}-cover.${ext}`,
                        );
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      下载
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        edit((p) => {
                          delete p.videoSettings.coverImage;
                        })
                      }
                    >
                      改用唱片
                    </Button>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-text-2">
                导入乐谱
              </span>
              <div className="flex items-center gap-2">
                <label className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-border-strong bg-bg-0/60 px-2.5 text-[11.5px] text-text-2 transition hover:border-accent hover:text-text-1">
                  <Upload className="h-3.5 w-3.5" />
                  <span>选择 PDF 或图片</span>
                  <input
                    aria-label="导入乐谱"
                    type="file"
                    accept=".pdf,image/png,image/jpeg,image/webp"
                    disabled={busy}
                    className="hidden"
                    onChange={(e) => {
                      void score(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {settings.scoreSheets.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    title={`下载已导入的 ${settings.scoreSheets.length} 页乐谱`}
                    onClick={() => {
                      settings.scoreSheets.forEach((sheet, idx) => {
                        const ext = sheet.image.startsWith("data:image/svg")
                          ? "svg"
                          : sheet.image.startsWith("data:image/jpeg")
                            ? "jpg"
                            : "png";
                        downloadDataUrl(
                          sheet.image,
                          `${project.meta.title || "score"}-p${idx + 1}.${ext}`,
                        );
                      });
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载谱页
                  </Button>
                )}
              </div>
              {busy && (
                <p role="status" className="text-[11px] text-accent">
                  正在提取谱面与分段…
                </p>
              )}
            </div>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-text-2">
                谱面颜色
              </span>
              <Select
                aria-label="谱面颜色"
                value={settings.scoreInk}
                onChange={(e) =>
                  edit((p) => {
                    p.videoSettings.scoreInk = e.target.value as
                      | "light"
                      | "original";
                  })
                }
                wrapperClassName="w-full"
              >
                <option value="light">浅色 · 透明纸张</option>
                <option value="original">原色</option>
              </Select>
            </label>

            <div className="flex items-center justify-between self-end rounded-lg border border-border bg-bg-0/50 px-3 py-1.5 text-[12px] text-text-1">
              <span>小琴键</span>
              <Switch
                size="sm"
                aria-label="小琴键"
                isSelected={settings.compactPiano}
                onValueChange={(v) =>
                  edit((p) => {
                    p.videoSettings.compactPiano = v;
                  })
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Score Cues Table Tab */}
      {panel === "score" && (
        <div className="cue-table-wrap flex-1 overflow-y-auto" ref={tableWrap}>
          {settings.scoreCues.length ? (
            <table className="cue-table w-full border-collapse text-[12px]">
              <thead className="sticky top-0 z-10 bg-bg-1 text-[11.5px] font-medium text-text-3 shadow-[0_1px_0_var(--border)]">
                <tr className="border-b border-border">
                  <th className="px-3 py-1.5 text-left font-medium">谱段</th>
                  <th className="px-2 py-1.5 text-left font-medium">
                    小节.拍
                  </th>
                  <th className="px-2 py-1.5 text-left font-medium">谱页</th>
                  <th className="px-2 py-1.5 text-left font-medium">
                    上边界裁切
                  </th>
                  <th className="px-2 py-1.5 text-left font-medium">
                    下边界裁切
                  </th>
                  <th className="px-3 py-1.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {[...settings.scoreCues]
                  .sort((a, b) => a.start - b.start)
                  .map((cue, i) => {
                    const isSelected =
                      currentCueId === cue.id ||
                      (!currentCueId && focusedCue === cue.id);
                    return (
                      <tr
                        key={cue.id}
                        data-cue-id={cue.id}
                        data-selected={isSelected}
                        className={cn(
                          "transition-colors",
                          isSelected
                            ? "bg-accent-soft/80"
                            : "hover:bg-bg-2/60",
                        )}
                      >
                        <td className="px-3 py-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setFocusedCue(cue.id);
                              locate(cue.start);
                            }}
                            className={cn(
                              "font-medium transition hover:text-accent",
                              isSelected ? "text-accent" : "text-text-1",
                            )}
                          >
                            第 {i + 1} 行
                          </button>
                        </td>
                        <td className="px-2 py-1">
                          <button
                            type="button"
                            title="点击定位到此谱行（调整时间请到 Edit 模式谱行轨道拖动）"
                            onClick={() => {
                              setFocusedCue(cue.id);
                              locate(cue.start);
                            }}
                            className="rounded border border-border/70 bg-bg-0/70 px-2 py-0.5 font-mono text-[11.5px] text-text-2 transition hover:border-accent hover:text-accent"
                          >
                            {barBeatLabel(project, cue.start)}
                          </button>
                        </td>
                        <td className="px-2 py-1">
                          <Select
                            compact
                            aria-label={`谱段${i + 1}谱页`}
                            value={cue.sheetId}
                            onChange={(e) => {
                              edit((p) => {
                                p.videoSettings.scoreCues.find(
                                  (c) => c.id === cue.id,
                                )!.sheetId = e.target.value;
                              });
                              locate(cue.start);
                            }}
                          >
                            {settings.scoreSheets.map((sheet, j) => (
                              <option key={sheet.id} value={sheet.id}>
                                第 {j + 1} 页
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="px-2 py-1">
                          <div className="flex items-center gap-2">
                            <input
                              aria-label={`谱段${i + 1}上边界`}
                              type="range"
                              min={0}
                              max={Math.max(0, Number((cue.bottom - 1).toFixed(1)))}
                              step={0.2}
                              value={Number(cue.top.toFixed(1))}
                              className="crop-slider w-28"
                              onPointerDown={() => {
                                setFocusedCue(cue.id);
                                locate(cue.start);
                              }}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                edit((p) => {
                                  p.videoSettings.scoreCues.find(
                                    (c) => c.id === cue.id,
                                  )!.top = v;
                                });
                                locate(cue.start);
                              }}
                            />
                            <span className="w-10 font-mono text-[11px] tabular-nums text-text-2">
                              {cue.top.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-1">
                          <div className="flex items-center gap-2">
                            <input
                              aria-label={`谱段${i + 1}下边界`}
                              type="range"
                              min={Math.min(100, Number((cue.top + 1).toFixed(1)))}
                              max={100}
                              step={0.2}
                              value={Number(cue.bottom.toFixed(1))}
                              className="crop-slider w-28"
                              onPointerDown={() => {
                                setFocusedCue(cue.id);
                                locate(cue.start);
                              }}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                edit((p) => {
                                  p.videoSettings.scoreCues.find(
                                    (c) => c.id === cue.id,
                                  )!.bottom = v;
                                });
                                locate(cue.start);
                              }}
                            />
                            <span className="w-10 font-mono text-[11px] tabular-nums text-text-2">
                              {cue.bottom.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="cue-actions px-3 py-1 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => {
                                setFocusedCue(cue.id);
                                locate(cue.start);
                              }}
                            >
                              <Crosshair className="h-3 w-3" />
                              定位
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              aria-label={`移除谱段${i + 1}`}
                              className="hover:text-red-400"
                              onClick={() =>
                                edit((p) => {
                                  p.videoSettings.scoreCues =
                                    p.videoSettings.scoreCues.filter(
                                      (c) => c.id !== cue.id,
                                    );
                                })
                              }
                            >
                              <Trash2 className="h-3 w-3" />
                              移除
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 p-6 text-center text-text-3">
              <p className="text-[12px]">导入乐谱后，在这里调整翻行时间。</p>
              <Button
                variant="default"
                size="sm"
                onClick={() => setPanel("assets")}
              >
                <Plus className="h-3.5 w-3.5" />
                导入乐谱
              </Button>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="border-t border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[11.5px] text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}

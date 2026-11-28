import React, { useMemo, useRef, useState } from "react";
import { Thumbnail } from "@remotion/player";
import { Group, Panel, Separator } from "react-resizable-panels";
import { Button as HeroButton, Card, CardBody, Chip, Switch } from "@heroui/react";
import { Download, Image as ImageIcon, Scissors, Trash2, Upload } from "lucide-react";
import {
  CoverStill,
  COVER_SAFE_BOTTOM,
  coverSize,
  headlineIdeas,
  type CoverProps,
} from "@harmony/video";
import { projectSchema, type Project } from "@harmony/core";
import { useStore, flushSave } from "./store";
import { Button, Input, Select } from "./components/ui";

const RENDERER = "http://127.0.0.1:8766";

async function rendererPost(path: string, body: unknown) {
  const response = await fetch(RENDERER + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "导出服务不可用");
  return result;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

export function CoverDesigner({
  project,
  showSettings,
  onSwitchToVideo,
}: {
  project: Project;
  showSettings: boolean;
  onSwitchToVideo: () => void;
}) {
  const edit = useStore((s) => s.edit);
  const cover = project.videoSettings.cover;
  const [safeGuide, setSafeGuide] = useState(true);
  const [crop43, setCrop43] = useState(false);
  const [lifting, setLifting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const dims = coverSize(cover.size);
  const inputProps = useMemo<CoverProps>(() => ({ project }), [project]);
  const ideas = useMemo(() => headlineIdeas(project), [project]);

  function setCover<K extends keyof Project["videoSettings"]["cover"]>(
    key: K,
    value: Project["videoSettings"]["cover"][K],
  ) {
    edit((p) => {
      p.videoSettings.cover[key] = value;
    });
  }

  async function runCutout() {
    if (!project.videoSettings.coverImage) {
      setError("请先在视频设置中上传封面图");
      return;
    }
    setError("");
    setStatus("正在识别并抠出主体…");
    setLifting(true);
    try {
      const res = (await rendererPost("/cover/cutout", {
        image: project.videoSettings.coverImage,
      })) as { subject: string };
      setCover("subject", res.subject);
      setStatus("主体已抠出");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("");
    } finally {
      setLifting(false);
    }
  }

  async function uploadSubject(file?: File) {
    if (!file) return;
    if (file.type !== "image/png") {
      setError("请上传透明背景的 PNG 图片");
      return;
    }
    setError("");
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setCover("subject", dataUrl);
      setStatus("已替换为主体 PNG");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function exportCover() {
    setError("");
    setStatus("");
    setExporting(true);
    try {
      await flushSave();
      const snapshot = projectSchema.parse(useStore.getState().project);
      const defaultName = `${project.meta.title || "harmony"}-cover-${cover.size}.png`;
      const picked = (await rendererPost("/pick-save-path", {
        defaultName,
        ext: ".png",
        prompt: "选择封面导出位置",
      })) as { path: string | null };
      if (!picked.path) return;
      setStatus("正在渲染封面 PNG…");
      const res = (await rendererPost("/cover/render", {
        project: snapshot,
        outputPath: picked.path,
      })) as { output: string };
      setStatus(`已导出：${res.output}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("");
    } finally {
      setExporting(false);
    }
  }

  const aspectRatio = `${dims.width} / ${dims.height}`;

  return (
    <div className="video-workspace flex min-h-0 flex-1 overflow-hidden bg-bg-0">
      <Group orientation="horizontal" className="h-full w-full">
        <Panel defaultSize={showSettings ? "74%" : "100%"} minSize="55%">
          <div className="flex h-full min-h-0 flex-col bg-bg-0">
            <div className="flex h-8 shrink-0 items-center justify-between border-b border-border/60 bg-bg-1/70 px-3.5 text-[11px] text-text-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-text-1">
                  <ImageIcon className="h-3.5 w-3.5 text-accent" />
                  封面预览
                </span>
                <Button variant="ghost" size="xs" onClick={onSwitchToVideo}>
                  返回视频
                </Button>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <Switch size="sm" isSelected={safeGuide} onValueChange={setSafeGuide} aria-label="B站底部遮挡区" />
                  <span>底部遮挡区</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <Switch size="sm" isSelected={crop43} onValueChange={setCrop43} aria-label="4:3裁切框" />
                  <span>4:3 裁切框</span>
                </label>
                <span className="font-mono text-[10.5px] text-text-3">
                  {dims.width} × {dims.height}
                </span>
              </div>
            </div>

            <div
              className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4"
              style={{
                background:
                  "radial-gradient(ellipse at 50% 45%, color-mix(in srgb, var(--accent) 12%, var(--bg-0)) 0%, var(--bg-0) 75%)",
              }}
            >
              <div
                className="relative max-h-full max-w-full overflow-hidden rounded-lg shadow-[0_14px_40px_rgba(0,0,0,0.38),0_0_0_1px_rgba(255,255,255,0.12)]"
                style={{ aspectRatio, height: "100%" }}
              >
                <Thumbnail
                  component={CoverStill}
                  inputProps={inputProps}
                  compositionWidth={dims.width}
                  compositionHeight={dims.height}
                  frameToDisplay={0}
                  durationInFrames={1}
                  fps={30}
                  style={{ width: "100%", height: "100%" }}
                />
                {safeGuide && (
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-dashed border-amber-400/80 bg-black/35 px-3 text-[11px] font-medium text-amber-200"
                    style={{ height: `${COVER_SAFE_BOTTOM * 100}%` }}
                  >
                    <span>B 站底部遮挡区（播放量 / 点赞 / 时长）</span>
                    <span>避开此区域</span>
                  </div>
                )}
                {crop43 && (
                  <div
                    className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-x-2 border-dashed border-sky-400/85"
                    style={{ aspectRatio: "4 / 3", height: "100%" }}
                  />
                )}
              </div>
            </div>

            <div className="flex h-8 shrink-0 items-center justify-between border-t border-border bg-bg-1/80 px-3.5 text-[11px] text-text-2">
              <span className={error ? "text-red-400" : "text-text-2"}>
                {error || status || "所见即所得 · 与导出 PNG 使用同一套渲染"}
              </span>
            </div>
          </div>
        </Panel>

        {showSettings && (
          <>
            <Separator className="w-[3px] bg-border" />
            <Panel defaultSize="26%" minSize="20%" maxSize="36%">
              <aside className="video-settings flex h-full w-full flex-col overflow-hidden bg-bg-1 text-text-1">
                <div className="flex h-9 shrink-0 items-center justify-between border-b border-border px-3">
                  <span className="text-[11.5px] font-semibold tracking-tight text-text-1">
                    封面设计
                  </span>
                  <Chip size="sm" variant="flat" color="primary" className="h-5 font-mono text-[10px]">
                    PNG
                  </Chip>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-3">
                  <Card shadow="none" className="border border-border bg-bg-0/40">
                    <CardBody className="gap-2 p-2.5">
                      <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                        版式与配色
                      </h3>
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-text-2">模板</span>
                        <Select
                          compact
                          aria-label="封面模板"
                          value={cover.template}
                          onChange={(e) =>
                            setCover("template", e.target.value as "showcase" | "cutout" | "blur")
                          }
                          wrapperClassName="w-36"
                        >
                          <option value="cutout">主体出框</option>
                          <option value="showcase">唱片陈列</option>
                          <option value="blur">模糊底</option>
                        </Select>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-text-2">配色</span>
                        <div className="flex gap-1.5">
                          <Select
                            compact
                            aria-label="封面配色"
                            value={cover.palette}
                            onChange={(e) =>
                              setCover("palette", e.target.value as "cover" | "claude" | "slate")
                            }
                            wrapperClassName="w-[88px]"
                          >
                            <option value="cover">封面取色</option>
                            <option value="claude">Claude</option>
                            <option value="slate">冷灰</option>
                          </Select>
                          <Select
                            compact
                            aria-label="封面明暗"
                            value={cover.tone}
                            onChange={(e) => setCover("tone", e.target.value as "light" | "dark")}
                            wrapperClassName="w-[60px]"
                          >
                            <option value="light">浅色</option>
                            <option value="dark">深色</option>
                          </Select>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-text-2">文字位置</span>
                        <Select
                          compact
                          aria-label="文字位置"
                          value={cover.textSide}
                          onChange={(e) => setCover("textSide", e.target.value as "left" | "right")}
                          wrapperClassName="w-36"
                        >
                          <option value="left">左侧</option>
                          <option value="right">右侧</option>
                        </Select>
                      </div>
                    </CardBody>
                  </Card>

                  {cover.template === "cutout" && (
                    <Card shadow="none" className="border border-border bg-bg-0/40">
                      <CardBody className="gap-2 p-2.5">
                        <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                          主体抠图
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="xs"
                            variant="primary"
                            disabled={lifting}
                            onClick={() => void runCutout()}
                          >
                            <Scissors className="h-3 w-3" />
                            {lifting ? "抠图中…" : "抠出主体"}
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => fileRef.current?.click()}>
                            <Upload className="h-3 w-3" />
                            上传 PNG
                          </Button>
                          {cover.subject && (
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => setCover("subject", undefined)}
                            >
                              <Trash2 className="h-3 w-3" />
                              清除
                            </Button>
                          )}
                          <input
                            ref={fileRef}
                            type="file"
                            accept="image/png"
                            className="hidden"
                            onChange={(e) => {
                              void uploadSubject(e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </div>
                        <div className="space-y-1.5 pt-1 text-[11px] text-text-2">
                          <label className="flex items-center justify-between gap-2">
                            <span>缩放</span>
                            <input
                              type="range"
                              min={0.5}
                              max={1.8}
                              step={0.05}
                              value={cover.subjectScale}
                              onChange={(e) => setCover("subjectScale", Number(e.target.value))}
                              className="w-32"
                            />
                            <span className="w-9 text-right font-mono">{Math.round(cover.subjectScale * 100)}%</span>
                          </label>
                          <label className="flex items-center justify-between gap-2">
                            <span>水平</span>
                            <input
                              type="range"
                              min={-0.4}
                              max={0.4}
                              step={0.02}
                              value={cover.subjectX}
                              onChange={(e) => setCover("subjectX", Number(e.target.value))}
                              className="w-32"
                            />
                            <span className="w-9 text-right font-mono">{Math.round(cover.subjectX * 100)}</span>
                          </label>
                          <label className="flex items-center justify-between gap-2">
                            <span>垂直</span>
                            <input
                              type="range"
                              min={-0.4}
                              max={0.4}
                              step={0.02}
                              value={cover.subjectY}
                              onChange={(e) => setCover("subjectY", Number(e.target.value))}
                              className="w-32"
                            />
                            <span className="w-9 text-right font-mono">{Math.round(cover.subjectY * 100)}</span>
                          </label>
                        </div>
                      </CardBody>
                    </Card>
                  )}

                  <Card shadow="none" className="border border-border bg-bg-0/40">
                    <CardBody className="gap-2 p-2.5">
                      <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                        文案与装饰
                      </h3>
                      <div className="space-y-1">
                        <span className="text-[11px] text-text-2">大标语</span>
                        <Input
                          value={cover.headline}
                          placeholder="如：超级惊艳的转调设计！"
                          onChange={(e) => setCover("headline", e.target.value)}
                        />
                        {ideas.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {ideas.map((idea) => (
                              <button
                                key={idea}
                                type="button"
                                onClick={() => setCover("headline", idea)}
                                className="rounded-full border border-border bg-bg-1 px-2 py-0.5 text-[10.5px] text-text-2 hover:border-accent hover:text-text-1"
                              >
                                {idea}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-text-2">标签</span>
                        <Input
                          className="w-36"
                          value={cover.tag}
                          onChange={(e) => setCover("tag", e.target.value)}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-text-2">副标题</span>
                        <Input
                          className="w-36"
                          value={cover.subtitle ?? project.videoSettings.sourceLabel}
                          placeholder="专辑 / 出处"
                          onChange={(e) => setCover("subtitle", e.target.value)}
                        />
                      </div>
                      {cover.template === "cutout" && (
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="text-text-2">底部装饰</span>
                          <Select
                            compact
                            aria-label="底部装饰"
                            value={cover.motif}
                            onChange={(e) =>
                              setCover("motif", e.target.value as "progression" | "keys" | "none")
                            }
                            wrapperClassName="w-36"
                          >
                            <option value="progression">级数进行</option>
                            <option value="keys">转调路线</option>
                            <option value="none">关闭</option>
                          </Select>
                        </div>
                      )}
                    </CardBody>
                  </Card>

                  <Card shadow="none" className="border border-border bg-bg-0/40">
                    <CardBody className="gap-2 p-2.5">
                      <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
                        导出
                      </h3>
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-text-2">尺寸</span>
                        <Select
                          compact
                          aria-label="导出尺寸"
                          value={cover.size}
                          onChange={(e) =>
                            setCover("size", e.target.value as "1080p" | "4K" | "bilibili")
                          }
                          wrapperClassName="w-36"
                        >
                          <option value="1080p">1920 × 1080</option>
                          <option value="4K">3840 × 2160 (4K)</option>
                          <option value="bilibili">1146 × 717 (B站)</option>
                        </Select>
                      </div>
                      <HeroButton
                        color="primary"
                        className="export-button h-9 w-full font-medium"
                        isDisabled={exporting}
                        startContent={<Download className="h-4 w-4" />}
                        onPress={() => void exportCover()}
                      >
                        {exporting ? "正在导出…" : "导出 PNG"}
                      </HeroButton>
                    </CardBody>
                  </Card>
                </div>
              </aside>
            </Panel>
          </>
        )}
      </Group>
    </div>
  );
}
